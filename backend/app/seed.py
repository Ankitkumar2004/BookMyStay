import json

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models import Room


async def seed_data(db: AsyncSession) -> None:
    """Seed the database with initial room data if the rooms table is empty."""
    result = await db.execute(select(Room).limit(1))
    if result.scalar_one_or_none() is not None:
        return  # Already seeded

    standard_amenities = json.dumps(["WiFi", "TV", "Air conditioning"])
    deluxe_amenities = json.dumps(["WiFi", "TV", "Mini bar", "City view", "King bed"])
    suite_amenities = json.dumps(["WiFi", "TV", "Mini bar", "Panoramic view", "Jacuzzi", "Butler service", "King bed"])

    rooms: list[Room] = []

    # 5 Standard rooms: 101-105
    for i in range(1, 6):
        rooms.append(Room(
            room_number=f"10{i}",
            room_type="Standard",
            floor=1,
            nightly_rate=120.0,
            capacity=2,
            amenities=standard_amenities,
            is_active=True,
        ))

    # 4 Deluxe rooms: 201-204
    for i in range(1, 5):
        capacity = 2 if i <= 2 else 3
        rooms.append(Room(
            room_number=f"20{i}",
            room_type="Deluxe",
            floor=2,
            nightly_rate=220.0,
            capacity=capacity,
            amenities=deluxe_amenities,
            is_active=True,
        ))

    # 3 Suite rooms: 301-303
    for i in range(1, 4):
        rooms.append(Room(
            room_number=f"30{i}",
            room_type="Suite",
            floor=3,
            nightly_rate=450.0,
            capacity=4,
            amenities=suite_amenities,
            is_active=True,
        ))

    db.add_all(rooms)
    await db.commit()
