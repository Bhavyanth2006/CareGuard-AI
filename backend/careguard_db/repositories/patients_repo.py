"""Repository functions for the `patients` collection."""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from pymongo.database import Database
from ..config import get_mongo_config
from ..connection import get_database


def _col(db: Optional[Database] = None):
    cfg = get_mongo_config()
    target = db if db is not None else get_database(cfg)
    return target[cfg.patients_collection]


def _serialize(doc: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if doc is None:
        return None
    out = dict(doc)
    out.pop("_id", None)
    return out


def insert_patient(patient_doc: Dict[str, Any], db: Optional[Database] = None) -> Dict[str, Any]:
    """Insert a new patient record (enforces unique `patient_id` via DB index)."""
    if not patient_doc.get("patient_id"):
        raise ValueError("patient_id is required")

    doc = dict(patient_doc)
    doc.setdefault("created_at", datetime.now(timezone.utc).isoformat())
    doc.setdefault("updated_at", doc["created_at"])

    _col(db).insert_one(doc)
    return _serialize(doc)  # type: ignore[return-value]


def upsert_patient_if_missing(patient_doc: Dict[str, Any], db: Optional[Database] = None) -> bool:
    """Insert patient only if `patient_id` does not already exist (idempotent seed).

    Returns True if newly inserted, False if already present (preserves existing data).
    """
    if not patient_doc.get("patient_id"):
        raise ValueError("patient_id is required")

    doc = dict(patient_doc)
    now = datetime.now(timezone.utc).isoformat()
    doc.setdefault("created_at", now)
    doc.setdefault("updated_at", now)

    res = _col(db).update_one(
        {"patient_id": doc["patient_id"]},
        {"$setOnInsert": doc},
        upsert=True,
    )
    return res.upserted_id is not None


def get_all_patients(db: Optional[Database] = None, limit: int = 200) -> List[Dict[str, Any]]:
    """Retrieve all patients sorted by arrival_time."""
    cursor = _col(db).find({}, {"_id": 0}).sort("arrival_time", 1).limit(limit)
    return list(cursor)


def get_patient_by_id(patient_id: str, db: Optional[Database] = None) -> Optional[Dict[str, Any]]:
    """Retrieve a single patient document by unique `patient_id`."""
    doc = _col(db).find_one({"patient_id": patient_id}, {"_id": 0})
    return doc


def update_patient(
    patient_id: str, updates: Dict[str, Any], db: Optional[Database] = None
) -> Optional[Dict[str, Any]]:
    """Update allowed patient fields (never modifies `patient_id` or `source_metadata`)."""
    blocked = {"_id", "patient_id", "source_metadata", "created_at"}
    safe_updates = {k: v for k, v in updates.items() if k not in blocked}
    if not safe_updates:
        return get_patient_by_id(patient_id, db)

    safe_updates["updated_at"] = datetime.now(timezone.utc).isoformat()
    res = _col(db).update_one({"patient_id": patient_id}, {"$set": safe_updates})
    if res.matched_count == 0:
        return None
    return get_patient_by_id(patient_id, db)
