import time

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.schemas import HealthResponse, ReadyResponse

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
async def health(request: Request) -> HealthResponse:
    startup_time: float = getattr(request.app.state, "startup_time", time.time())
    uptime = time.time() - startup_time
    return HealthResponse(
        status="ok",
        version=settings.APP_VERSION,
        uptime_seconds=round(uptime, 2),
    )


@router.get(
    "/ready",
    response_model=ReadyResponse,
    responses={
        200: {"description": "Service is ready to handle traffic"},
        503: {"description": "Database connection unavailable"},
    },
)
async def ready(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> ReadyResponse:
    db_status = "error"
    try:
        await db.execute(text("SELECT 1"))
        db_status = "ok"
    except Exception:
        db_status = "error"

    if db_status != "ok":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return ReadyResponse(
            status="error",
            database="error",
        )

    return ReadyResponse(
        status="ok",
        database="ok",
    )
