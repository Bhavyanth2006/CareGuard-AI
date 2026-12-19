import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api import monitoring_router, patients_router, triage_router
from .errors import register_exception_handlers
from .storage import create_store

DEFAULT_ALLOWED_ORIGINS: list[str] = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://care-guard-5l7t8gctr-bhavyanth2006s-projects.vercel.app",
]

ALLOWED_METHODS: list[str] = [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
]

ALLOWED_HEADERS: list[str] = [
    "Content-Type",
    "Authorization",
    "Accept",
    "X-Requested-With",
]


def get_allowed_origins() -> list[str]:
    """Return explicit allowed CORS origins, extended via CAREGUARD_CORS_ORIGINS if set.

    Wildcard origins ('*') are filtered out so credentials are never paired with '*'.
    """
    origins = list(DEFAULT_ALLOWED_ORIGINS)
    extra_raw = os.getenv("CAREGUARD_CORS_ORIGINS", "")
    for item in extra_raw.split(","):
        origin = item.strip().rstrip("/")
        if origin and origin != "*" and origin not in origins:
            origins.append(origin)
    return origins


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Initialize the configured storage backend once on application startup."""
    if not hasattr(app.state, "store") or app.state.store is None:
        app.state.store = create_store()
    yield


app = FastAPI(
    title="CareGuard AI",
    description="Emergency Triage and Dynamic Patient Monitoring System",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_allowed_origins(),
    allow_credentials=True,
    allow_methods=ALLOWED_METHODS,
    allow_headers=ALLOWED_HEADERS,
)

register_exception_handlers(app)

app.include_router(triage_router)
app.include_router(monitoring_router)
app.include_router(patients_router)


@app.get("/", tags=["General"])
def root() -> dict[str, str]:
    """Return a welcome message and confirm the API is running."""
    return {
        "message": "Welcome to CareGuard AI API",
        "status": "running",
    }


@app.get("/health", tags=["Health"])
def health_check() -> dict[str, str]:
    """Return the backend health status and service name."""
    return {
        "status": "healthy",
        "service": "CareGuard AI Backend",
    }
