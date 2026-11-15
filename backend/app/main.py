import logging
import time
from contextlib import asynccontextmanager
from collections.abc import AsyncGenerator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import init_db
from app.middleware import StructuredLoggingMiddleware
from app.routes import health, reservations, rooms

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(message)s",
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    app.state.startup_time = time.time()
    await init_db()
    yield


app = FastAPI(
    title="BookMyStay API",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)
app.state.startup_time = time.time()

# CORS — allow all origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Structured JSON request logging
app.add_middleware(StructuredLoggingMiddleware)

# Routers
app.include_router(rooms.router, prefix="/api")
app.include_router(reservations.router, prefix="/api")
app.include_router(health.router)
