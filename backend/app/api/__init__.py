"""API routers for the CareGuard AI backend."""

from .monitoring import router as monitoring_router
from .patients import router as patients_router
from .triage import router as triage_router

__all__ = ["monitoring_router", "patients_router", "triage_router"]
