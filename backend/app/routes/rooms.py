from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.crud import get_available_rooms
from app.database import get_db
from app.schemas import RoomAvailabilityResponse

router = APIRouter(prefix="/rooms", tags=["Rooms"])


@router.get("/availability", response_model=list[RoomAvailabilityResponse])
async def availability(
    check_in: date = Query(..., description="Check-in date (YYYY-MM-DD)"),
    check_out: date = Query(..., description="Check-out date (YYYY-MM-DD)"),
    room_type: str | None = Query(None, description="Filter by room type: Standard, Deluxe, Suite"),
    db: AsyncSession = Depends(get_db),
) -> list[RoomAvailabilityResponse]:
    today = date.today()

    if check_in < today:
        raise HTTPException(status_code=422, detail="check_in cannot be in the past.")

    if check_in >= check_out:
        raise HTTPException(status_code=422, detail="check_in must be before check_out.")

    rooms = await get_available_rooms(db, check_in, check_out, room_type)
    return [RoomAvailabilityResponse.model_validate(r) for r in rooms]
