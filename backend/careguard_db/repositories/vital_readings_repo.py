"""Repository functions for the append-only `vital_readings` collection."""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from pymongo import DESCENDING
from pymongo.database import Database
from ..config import get_mongo_config
from ..connection import get_database


def _col(db: Optional[Database] = None):
    cfg = get_mongo_config()
    target = db if db is not None else get_database(cfg)
    return target[cfg.vital_readings_collection]


def insert_vital_reading(
    patient_id: str,
    respiratory_rate: Optional[int] = None,
    spo2: Optional[int] = None,
    systolic_bp: Optional[int] = None,
    pulse: Optional[int] = None,
    acvpu: Optional[str] = None,
    temperature: Optional[float] = None,
    recorded_at: Optional[str] = None,
    extra: Optional[Dict[str, Any]] = None,
    db: Optional[Database] = None,
) -> Dict[str, Any]:
    """Append a new historical vital reading document.

    Missing values MUST remain None (stored as null in MongoDB), never 0 or 'normal'.
    """
    if not patient_id:
        raise ValueError("patient_id is required")

    doc: Dict[str, Any] = {
        "patient_id": patient_id,
        "respiratory_rate": respiratory_rate,
        "spo2": spo2,
        "systolic_bp": systolic_bp,
        "pulse": pulse,
        "acvpu": acvpu,
        "temperature": temperature,
        "recorded_at": recorded_at or datetime.now(timezone.utc).isoformat(),
    }
    if extra:
        doc.update(extra)

    _col(db).insert_one(doc)
    doc.pop("_id", None)
    return doc


def get_vital_reading_history(
    patient_id: str,
    db: Optional[Database] = None,
    newest_first: bool = True,
    limit: int = 100,
) -> List[Dict[str, Any]]:
    """Retrieve a patient's historical vital readings (never overwrites prior entries)."""
    direction = DESCENDING if newest_first else 1
    cursor = (
        _col(db)
        .find({"patient_id": patient_id}, {"_id": 0})
        .sort("recorded_at", direction)
        .limit(limit)
    )
    return list(cursor)
