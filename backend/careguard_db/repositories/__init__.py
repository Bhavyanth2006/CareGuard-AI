"""Repository exports for easy FastAPI backend import."""
from .patients_repo import (
    insert_patient,
    upsert_patient_if_missing,
    get_all_patients,
    get_patient_by_id,
    update_patient,
)
from .vital_readings_repo import (
    insert_vital_reading,
    get_vital_reading_history,
)
from .monitoring_repo import (
    store_monitoring_evaluation,
    get_monitoring_history,
)

__all__ = [
    "insert_patient",
    "upsert_patient_if_missing",
    "get_all_patients",
    "get_patient_by_id",
    "update_patient",
    "insert_vital_reading",
    "get_vital_reading_history",
    "store_monitoring_evaluation",
    "get_monitoring_history",
]
