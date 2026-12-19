"""CareGuard AI MongoDB Integration Package.

Quick FastAPI import example:
    from careguard_db import (
        get_database,
        ping_database,
        ensure_indexes,
        insert_patient,
        get_all_patients,
        get_patient_by_id,
        update_patient,
        insert_vital_reading,
        get_vital_reading_history,
        store_monitoring_evaluation,
        get_monitoring_history,
    )
"""
from .config import MongoConfig, get_mongo_config
from .connection import close_client, ensure_indexes, get_client, get_database, ping_database
from .repositories import (
    get_all_patients,
    get_monitoring_history,
    get_patient_by_id,
    get_vital_reading_history,
    insert_patient,
    insert_vital_reading,
    store_monitoring_evaluation,
    update_patient,
    upsert_patient_if_missing,
)
from .scripts.seed_patients import import_patients_from_csv

__all__ = [
    "MongoConfig",
    "get_mongo_config",
    "get_client",
    "get_database",
    "ping_database",
    "ensure_indexes",
    "close_client",
    "insert_patient",
    "upsert_patient_if_missing",
    "import_patients_from_csv",
    "get_all_patients",
    "get_patient_by_id",
    "update_patient",
    "insert_vital_reading",
    "get_vital_reading_history",
    "store_monitoring_evaluation",
    "get_monitoring_history",
]
