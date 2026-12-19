"""Storage provider factory and FastAPI dependency injection helper."""

from __future__ import annotations

import os

from fastapi import Request

from ..errors import DatabaseUnavailableError, InvalidDomainInputError
from .base import CareGuardStore
from .in_memory import InMemoryStore, create_seeded_in_memory_store

DEFAULT_STORAGE_BACKEND = "in_memory"


def create_store(
    backend: str | None = None,
    *,
    seed: bool = True,
) -> CareGuardStore:
    """Instantiate the configured storage backend without touching `.env` secrets.

    Defaults to `in_memory` for local hackathon development. The `mongodb` option
    is reserved for future Atlas integration and raises `DatabaseUnavailableError`
    until MongoDB wiring is explicitly enabled.
    """
    selected = (
        backend
        if backend is not None
        else os.getenv("CAREGUARD_STORAGE_BACKEND", DEFAULT_STORAGE_BACKEND)
    ).strip().lower()

    if selected == "in_memory":
        return create_seeded_in_memory_store() if seed else InMemoryStore()

    if selected == "mongodb":
        raise DatabaseUnavailableError(
            "MongoDB Atlas storage is not enabled yet. "
            "Use CAREGUARD_STORAGE_BACKEND=in_memory for local development."
        )

    raise InvalidDomainInputError(
        f"Unsupported storage backend: {selected!r}. Expected 'in_memory' or 'mongodb'."
    )


def get_store(request: Request) -> CareGuardStore:
    """FastAPI dependency returning the app-level initialized storage instance."""
    store = getattr(request.app.state, "store", None)
    if store is None:
        raise DatabaseUnavailableError("Storage backend is not initialized.")
    return store
