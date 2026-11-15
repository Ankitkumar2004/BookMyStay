from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.crud import cancel_reservation, create_reservation, get_reservation
from app.database import get_db
from app.schemas import ReservationCreate, ReservationResponse

router = APIRouter(prefix="/reservations", tags=["Reservations"])


@router.post("", response_model=ReservationResponse, status_code=status.HTTP_201_CREATED)
async def create(
    data: ReservationCreate,
    db: AsyncSession = Depends(get_db),
) -> ReservationResponse:
    reservation = await create_reservation(db, data)
    return ReservationResponse.model_validate(reservation)


@router.get("/{reference_id}", response_model=ReservationResponse)
async def read(
    reference_id: str,
    db: AsyncSession = Depends(get_db),
) -> ReservationResponse:
    reservation = await get_reservation(db, reference_id)
    return ReservationResponse.model_validate(reservation)


@router.delete("/{reference_id}")
async def cancel(
    reference_id: str,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    await cancel_reservation(db, reference_id)
    return {"message": "cancelled"}
