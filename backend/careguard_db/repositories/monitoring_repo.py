"""Repository functions for the `monitoring_evaluations` collection.

Stores backend/triage-engine calculated evaluations separately from original patient data.
"""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from pymongo import DESCENDING
from pymongo.database import Database
from ..config import get_mongo_config
from ..connection import get_database


def _col(db: Optional[Database] = None):
    cfg = get_mongo_config()
    target = db if db is not None else get_database(cfg)
    return target[cfg.monitoring_evaluations_collection]


def store_monitoring_evaluation(
    patient_id: str,
    suggested_priority: str,
    warning_indicators: Optional[List[str]] = None,
    evaluation_reasons: Optional[List[str]] = None,
    vital_snapshot: Optional[Dict[str, Any]] = None,
    monitoring_changes: Optional[Dict[str, Any]] = None,
    evaluated_at: Optional[str] = None,
    db: Optional[Database] = None,
) -> Dict[str, Any]:
    """Store a calculated monitoring evaluation record separate from `patients`."""
    if not patient_id:
        raise ValueError("patient_id is required")

    doc: Dict[str, Any] = {
        "patient_id": patient_id,
        "evaluated_at": evaluated_at or datetime.now(timezone.utc).isoformat(),
        "suggested_priority": suggested_priority,
        "warning_indicators": list(warning_indicators or []),
        "evaluation_reasons": list(evaluation_reasons or []),
        "vital_snapshot": dict(vital_snapshot or {}),
        "monitoring_changes": monitoring_changes,
    }
    _col(db).insert_one(doc)
    doc.pop("_id", None)
    return doc


def get_monitoring_history(
    patient_id: str,
    db: Optional[Database] = None,
    newest_first: bool = True,
    limit: int = 100,
) -> List[Dict[str, Any]]:
    """Retrieve a patient's historical monitoring evaluations."""
    direction = DESCENDING if newest_first else 1
    cursor = (
        _col(db)
        .find({"patient_id": patient_id}, {"_id": 0})
        .sort("evaluated_at", direction)
        .limit(limit)
    )
    return list(cursor)
