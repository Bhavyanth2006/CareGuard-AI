"""Reusable MongoDB Atlas connection manager & index bootstrapper."""
from typing import Optional
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database
from .config import MongoConfig, get_mongo_config

_client: Optional[MongoClient] = None
_db: Optional[Database] = None


def get_client(config: Optional[MongoConfig] = None) -> MongoClient:
    """Create or reuse a singleton PyMongo client connected to MongoDB Atlas."""
    global _client
    if _client is None:
        cfg = config or get_mongo_config()
        _client = MongoClient(
            cfg.uri,
            serverSelectionTimeoutMS=cfg.server_selection_timeout_ms,
            tz_aware=True,
        )
    return _client


def get_database(config: Optional[MongoConfig] = None) -> Database:
    """Return the configured MongoDB database handle and cache it."""
    global _db
    if _db is None:
        cfg = config or get_mongo_config()
        _db = get_client(cfg)[cfg.db_name]
    return _db


def ping_database(db: Optional[Database] = None) -> bool:
    """Verify live connectivity to MongoDB Atlas."""
    target = db if db is not None else get_database()
    result = target.command("ping")
    return result.get("ok") == 1


def ensure_indexes(db: Optional[Database] = None, config: Optional[MongoConfig] = None) -> None:
    """Create required unique and query-performance indexes (idempotent)."""
    cfg = config or get_mongo_config()
    target = db if db is not None else get_database(cfg)

    # patients: unique patient_id prevents duplicates
    target[cfg.patients_collection].create_index(
        [("patient_id", ASCENDING)], unique=True, name="uniq_patient_id"
    )
    target[cfg.patients_collection].create_index(
        [("arrival_time", ASCENDING)], name="idx_patients_arrival_time"
    )

    # vital_readings: fast historical lookup per patient (newest first)
    target[cfg.vital_readings_collection].create_index(
        [("patient_id", ASCENDING), ("recorded_at", DESCENDING)],
        name="idx_vital_readings_patient_time",
    )

    # monitoring_evaluations: fast evaluation history lookup per patient (newest first)
    target[cfg.monitoring_evaluations_collection].create_index(
        [("patient_id", ASCENDING), ("evaluated_at", DESCENDING)],
        name="idx_monitoring_eval_patient_time",
    )


def close_client() -> None:
    """Close the MongoDB client cleanly (e.g. FastAPI shutdown hook)."""
    global _client, _db
    if _client is not None:
        _client.close()
    _client = None
    _db = None
