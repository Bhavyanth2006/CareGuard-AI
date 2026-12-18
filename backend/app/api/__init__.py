"""API routers for the CareGuard AI backend."""

from .triage import router as triage_router

__all__ = ["triage_router"]
