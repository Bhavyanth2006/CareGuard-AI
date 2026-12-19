"""Environment-driven MongoDB configuration for CareGuard AI."""
from dataclasses import dataclass
import os
from dotenv import load_dotenv

# Loads .env if present (safe no-op if vars are already set by host/CI).
load_dotenv()


@dataclass(frozen=True)
class MongoConfig:
    uri: str
    db_name: str
    server_selection_timeout_ms: int = 5000

    # Canonical collection names
    patients_collection: str = "patients"
    vital_readings_collection: str = "vital_readings"
    monitoring_evaluations_collection: str = "monitoring_evaluations"


def get_mongo_config() -> MongoConfig:
    """Return validated MongoDB Atlas configuration from environment variables."""
    uri = os.getenv("MONGODB_URI", "").strip()
    if not uri:
        raise ValueError(
            "MONGODB_URI is not set. Copy .env.example to .env and add your MongoDB Atlas connection string."
        )
    db_name = os.getenv("MONGODB_DB_NAME", "careguard_ai").strip() or "careguard_ai"
    timeout_raw = os.getenv("MONGODB_SERVER_SELECTION_TIMEOUT_MS", "5000").strip()
    try:
        timeout_ms = int(timeout_raw)
    except ValueError:
        timeout_ms = 5000

    return MongoConfig(
        uri=uri,
        db_name=db_name,
        server_selection_timeout_ms=timeout_ms,
    )
