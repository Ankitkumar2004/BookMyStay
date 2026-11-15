from datetime import date, datetime

from pydantic import BaseModel, field_validator, model_validator


class RoomAvailabilityResponse(BaseModel):
    model_config = {"from_attributes": True}

    id: int
    room_number: str
    room_type: str
    floor: int
    nightly_rate: float
    capacity: int
    amenities: list[str]
    is_active: bool

    @field_validator("amenities", mode="before")
    @classmethod
    def parse_amenities(cls, v: object) -> list[str]:
        if isinstance(v, str):
            import json
            return json.loads(v)
        return v  # type: ignore[return-value]


class ReservationCreate(BaseModel):
    guest_name: str
    guest_email: str
    room_id: int
    check_in: date
    check_out: date

    @model_validator(mode="after")
    def validate_dates(self) -> "ReservationCreate":
        today = date.today()
        if self.check_in < today:
            raise ValueError("check_in cannot be in the past.")
        if self.check_in >= self.check_out:
            raise ValueError("check_in must be before check_out.")
        return self


class ReservationResponse(BaseModel):
    model_config = {"from_attributes": True}

    id: int
    reference_id: str
    room_id: int
    guest_name: str
    guest_email: str
    check_in: date
    check_out: date
    total_price: float
    status: str
    created_at: datetime
    updated_at: datetime


class HealthResponse(BaseModel):
    status: str
    version: str
    uptime_seconds: float


class ReadyResponse(BaseModel):
    status: str
    database: str
