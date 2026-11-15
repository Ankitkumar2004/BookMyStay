"""
Complete pytest-asyncio test suite for the Hotel Booking API.
Uses an in-memory SQLite async engine — no external DB needed.
"""
import re
from collections.abc import AsyncGenerator
from datetime import date, timedelta

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.database import get_db
from app.main import app
from app.models import Base

# ---------------------------------------------------------------------------
# In-memory SQLite engine for fast isolated tests
# ---------------------------------------------------------------------------
TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest_asyncio.fixture(scope="session")
async def engine():
    eng = create_async_engine(
        TEST_DATABASE_URL,
        connect_args={"check_same_thread": False},
        echo=False,
    )
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield eng
    await eng.dispose()


@pytest_asyncio.fixture(scope="session")
async def session_factory(engine):
    return async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autocommit=False,
        autoflush=False,
    )


@pytest_asyncio.fixture(scope="session")
async def seeded_session_factory(session_factory):
    """Return the factory after seeding rooms."""
    async with session_factory() as session:
        from app.seed import seed_data
        await seed_data(session)
    return session_factory


@pytest_asyncio.fixture(scope="session")
async def client(seeded_session_factory) -> AsyncGenerator[AsyncClient, None]:
    """HTTP test client with DB overridden to in-memory SQLite."""

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with seeded_session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as ac:
        yield ac
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Helper dates
# ---------------------------------------------------------------------------
def future_date(offset: int = 1) -> str:
    return (date.today() + timedelta(days=offset)).isoformat()


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_health_endpoint(client: AsyncClient):
    resp = await client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert "version" in data
    assert "uptime_seconds" in data


@pytest.mark.asyncio
async def test_ready_endpoint(client: AsyncClient):
    resp = await client.get("/ready")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["database"] == "ok"


@pytest.mark.asyncio
async def test_ready_endpoint_db_failure(client: AsyncClient):
    """When DB session fails, /ready must return 503 Service Unavailable."""
    original_override = app.dependency_overrides.get(get_db)

    class MockBrokenSession:
        async def execute(self, *args, **kwargs):
            raise RuntimeError("Database connection timed out")

    async def broken_get_db():
        yield MockBrokenSession()

    app.dependency_overrides[get_db] = broken_get_db
    try:
        resp = await client.get("/ready")
        assert resp.status_code == 503
        data = resp.json()
        assert data["status"] == "error"
        assert data["database"] == "error"
    finally:
        if original_override is not None:
            app.dependency_overrides[get_db] = original_override
        else:
            del app.dependency_overrides[get_db]


@pytest.mark.asyncio
async def test_get_available_rooms(client: AsyncClient):
    params = {"check_in": future_date(1), "check_out": future_date(5)}
    resp = await client.get("/api/rooms/availability", params=params)
    assert resp.status_code == 200
    rooms = resp.json()
    assert isinstance(rooms, list)
    assert len(rooms) > 0
    # Verify shape
    room = rooms[0]
    assert "room_number" in room
    assert "nightly_rate" in room
    assert isinstance(room["amenities"], list)


@pytest.mark.asyncio
async def test_create_reservation(client: AsyncClient):
    # First get an available room ID
    params = {"check_in": future_date(10), "check_out": future_date(13)}
    rooms_resp = await client.get("/api/rooms/availability", params=params)
    room_id = rooms_resp.json()[0]["id"]

    payload = {
        "guest_name": "Alice Smith",
        "guest_email": "alice@example.com",
        "room_id": room_id,
        "check_in": future_date(10),
        "check_out": future_date(13),
    }
    resp = await client.post("/api/reservations", json=payload)
    assert resp.status_code == 201
    data = resp.json()
    assert re.match(r"BK-\d{4}-\d{4}", data["reference_id"])
    assert data["status"] == "confirmed"
    assert data["total_price"] > 0


@pytest.mark.asyncio
async def test_get_reservation(client: AsyncClient):
    # Create one first
    params = {"check_in": future_date(20), "check_out": future_date(22)}
    rooms_resp = await client.get("/api/rooms/availability", params=params)
    room_id = rooms_resp.json()[0]["id"]

    payload = {
        "guest_name": "Bob Jones",
        "guest_email": "bob@example.com",
        "room_id": room_id,
        "check_in": future_date(20),
        "check_out": future_date(22),
    }
    create_resp = await client.post("/api/reservations", json=payload)
    ref = create_resp.json()["reference_id"]

    resp = await client.get(f"/api/reservations/{ref}")
    assert resp.status_code == 200
    assert resp.json()["reference_id"] == ref


@pytest.mark.asyncio
async def test_cancel_reservation(client: AsyncClient):
    # Create one
    params = {"check_in": future_date(30), "check_out": future_date(33)}
    rooms_resp = await client.get("/api/rooms/availability", params=params)
    room_id = rooms_resp.json()[0]["id"]

    payload = {
        "guest_name": "Carol White",
        "guest_email": "carol@example.com",
        "room_id": room_id,
        "check_in": future_date(30),
        "check_out": future_date(33),
    }
    create_resp = await client.post("/api/reservations", json=payload)
    ref = create_resp.json()["reference_id"]

    resp = await client.delete(f"/api/reservations/{ref}")
    assert resp.status_code == 200
    assert resp.json()["message"] == "cancelled"

    # Verify cancelled
    get_resp = await client.get(f"/api/reservations/{ref}")
    assert get_resp.json()["status"] == "cancelled"


@pytest.mark.asyncio
async def test_double_booking_conflict(client: AsyncClient):
    """Two bookings for the same room on overlapping dates — one 201, one 409."""
    params = {"check_in": future_date(40), "check_out": future_date(44)}
    rooms_resp = await client.get("/api/rooms/availability", params=params)
    room_id = rooms_resp.json()[0]["id"]

    payload = {
        "guest_name": "Dave Black",
        "guest_email": "dave@example.com",
        "room_id": room_id,
        "check_in": future_date(40),
        "check_out": future_date(44),
    }

    # First booking succeeds
    resp1 = await client.post("/api/reservations", json=payload)
    assert resp1.status_code == 201

    # Second booking for same dates/room conflicts
    payload2 = dict(payload, guest_name="Eve Green", guest_email="eve@example.com")
    resp2 = await client.post("/api/reservations", json=payload2)
    assert resp2.status_code == 409


@pytest.mark.asyncio
async def test_invalid_dates(client: AsyncClient):
    """check_in in the past should return 422."""
    past = (date.today() - timedelta(days=1)).isoformat()
    params = {"check_in": past, "check_out": future_date(5)}
    resp = await client.get("/api/rooms/availability", params=params)
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_create_reservation_invalid_dates_past(client: AsyncClient):
    """POST /api/reservations with past check_in date should return 422."""
    past = (date.today() - timedelta(days=2)).isoformat()
    payload = {
        "guest_name": "Past Date Guest",
        "guest_email": "past@example.com",
        "room_id": 1,
        "check_in": past,
        "check_out": future_date(2),
    }
    resp = await client.post("/api/reservations", json=payload)
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_create_reservation_checkout_before_checkin(client: AsyncClient):
    """POST /api/reservations with check_out <= check_in should return 422."""
    payload = {
        "guest_name": "Inverted Date Guest",
        "guest_email": "inverted@example.com",
        "room_id": 1,
        "check_in": future_date(10),
        "check_out": future_date(5),
    }
    resp = await client.post("/api/reservations", json=payload)
    assert resp.status_code == 422
