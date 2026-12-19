"""Storage abstraction, in-memory demo store, and provider factory for CareGuard AI."""

from .base import CareGuardStore
from .in_memory import (
    DEFAULT_SEED_CSV_PATHS,
    InMemoryStore,
    create_seeded_in_memory_store,
    load_seed_patients_into_store,
)
from .provider import DEFAULT_STORAGE_BACKEND, create_store, get_store

__all__ = [
    "CareGuardStore",
    "DEFAULT_SEED_CSV_PATHS",
    "DEFAULT_STORAGE_BACKEND",
    "InMemoryStore",
    "create_seeded_in_memory_store",
    "create_store",
    "get_store",
    "load_seed_patients_into_store",
]
