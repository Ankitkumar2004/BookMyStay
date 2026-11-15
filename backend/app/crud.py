from datetime import date, datetime, timezone

from fastapi import HTTPException
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Reservation, Room
from app.schemas import ReservationCreate


async def get_available_rooms(
    db: AsyncSession,
    check_in: date,
    check_out: date,
    room_type: str | None = None,
) -> list[Room]:
    """Return rooms with no overlapping confirmed reservations."""
    # Overlap condition: existing [ci, co) overlaps with [check_in, check_out)
    # i.e. existing.check_in < check_out AND existing.check_out > check_in
    overlapping_subq = (
        select(Reservation.room_id)
        .where(
            and_(
                Reservation.status == "confirmed",
                Reservation.check_in < check_out,
                Reservation.check_out > check_in,
            )
        )
        .scalar_subquery()
    )

    stmt = select(Room).where(
        and_(
            Room.is_active.is_(True),
            Room.id.not_in(overlapping_subq),
        )
    )

    if room_type:
        stmt = stmt.where(Room.room_type == room_type)

    result = await db.execute(stmt)
    return list(result.scalars().all())


async def create_reservation(db: AsyncSession, data: ReservationCreate) -> Reservation:
    """Create a reservation atomically, raising 409 on conflict."""
    if data.check_in >= data.check_out:
        raise HTTPException(status_code=422, detail="check_in must be before check_out.")
    if data.check_in < date.today():
        raise HTTPException(status_code=422, detail="check_in cannot be in the past.")

    # Lock the room row (FOR UPDATE SKIP LOCKED) — works on PostgreSQL.
    # On SQLite (tests) this falls back gracefully.
    stmt = (
        select(Room)
        .where(Room.id == data.room_id)
        .with_for_update(skip_locked=True)
    )
    result = await db.execute(stmt)
    room = result.scalar_one_or_none()

    if room is None:
        raise HTTPException(status_code=409, detail="Room is currently being booked by someone else or does not exist.")

    if not room.is_active:
        raise HTTPException(status_code=400, detail="Room is not available for booking.")

    # Double-check for overlapping confirmed reservations inside the lock
    overlap_stmt = select(Reservation).where(
        and_(
            Reservation.room_id == data.room_id,
            Reservation.status == "confirmed",
            Reservation.check_in < data.check_out,
            Reservation.check_out > data.check_in,
        )
    )
    overlap_result = await db.execute(overlap_stmt)
    if overlap_result.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="Room is already booked for the requested dates.")

    # Generate BK-YYYY-NNNN reference ID
    year = datetime.now(timezone.utc).year
    count_stmt = select(func.count(Reservation.id)).where(
        Reservation.reference_id.like(f"BK-{year}-%")
    )
    count_result = await db.execute(count_stmt)
    count = (count_result.scalar() or 0) + 1
    reference_id = f"BK-{year}-{count:04d}"

    # Calculate total price
    nights = (data.check_out - data.check_in).days
    total_price = nights * room.nightly_rate

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    reservation = Reservation(
        reference_id=reference_id,
        room_id=data.room_id,
        guest_name=data.guest_name,
        guest_email=data.guest_email,
        check_in=data.check_in,
        check_out=data.check_out,
        total_price=total_price,
        status="confirmed",
        created_at=now,
        updated_at=now,
    )

    db.add(reservation)
    await db.flush()
    await db.refresh(reservation)
    return reservation


async def get_reservation(db: AsyncSession, reference_id: str) -> Reservation:
    """Fetch a reservation by reference_id."""
    stmt = select(Reservation).where(Reservation.reference_id == reference_id)
    result = await db.execute(stmt)
    reservation = result.scalar_one_or_none()
    if reservation is None:
        raise HTTPException(status_code=404, detail=f"Reservation '{reference_id}' not found.")
    return reservation


async def cancel_reservation(db: AsyncSession, reference_id: str) -> Reservation:
    """Cancel a reservation by setting status to 'cancelled'."""
    reservation = await get_reservation(db, reference_id)
    if reservation.status == "cancelled":
        raise HTTPException(status_code=400, detail="Reservation is already cancelled.")
    reservation.status = "cancelled"
    reservation.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)
    await db.flush()
    await db.refresh(reservation)
    return reservation
