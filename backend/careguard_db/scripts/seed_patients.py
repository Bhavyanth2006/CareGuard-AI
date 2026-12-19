"""Idempotent CSV import script for CareGuard AI (35 original + 5 extra = 40 patients).

Preserves:
- Original 35 records untouched in data/synthetic_patients_seed.csv
- Missing vitals as None/null (NEVER 0 or 'normal')
- Original urgency_tier & news2_score inside `source_metadata`
- Safe to run multiple times without creating duplicates
"""
import csv
import os
import sys
from typing import Any, Dict, List, Optional, Tuple
from pymongo.database import Database

# Allow running directly: python -m careguard_db.scripts.seed_patients
PKG_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARENT = os.path.dirname(PKG_ROOT)
if PARENT not in sys.path:
    sys.path.insert(0, PARENT)

from careguard_db.config import get_mongo_config
from careguard_db.connection import ensure_indexes, get_database, ping_database
from careguard_db.repositories.patients_repo import upsert_patient_if_missing
from careguard_db.repositories.vital_readings_repo import insert_vital_reading


def _to_int_or_none(val: Optional[str]) -> Optional[int]:
    if val is None or str(val).strip() == "":
        return None
    return int(float(val))


def _to_float_or_none(val: Optional[str]) -> Optional[float]:
    if val is None or str(val).strip() == "":
        return None
    return float(val)


def _to_str_or_none(val: Optional[str]) -> Optional[str]:
    if val is None or str(val).strip() == "":
        return None
    return str(val).strip()


def parse_csv_row(row: Dict[str, str], source_file: str) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Convert one CSV row into (patient_doc, initial_vital_reading)."""
    missing_raw = (row.get("missing_fields") or "").strip()
    missing_list = [m.strip() for m in missing_raw.split(",") if m.strip()]

    initial_vitals = {
        "respiratory_rate": _to_int_or_none(row.get("resp_rate")),
        "spo2": _to_int_or_none(row.get("spo2")),
        "systolic_bp": _to_int_or_none(row.get("systolic_bp")),
        "pulse": _to_int_or_none(row.get("pulse")),
        "acvpu": _to_str_or_none(row.get("acvpu")),
        "temperature": _to_float_or_none(row.get("temp_c")),
    }

    patient_doc = {
        "patient_id": row["patient_id"].strip(),
        "age": _to_int_or_none(row.get("age")),
        "sex": _to_str_or_none(row.get("sex")),
        "chief_complaint": (row.get("chief_complaint") or "").strip(),
        "history": _to_str_or_none(row.get("history")),
        "arrival_time": (row.get("arrival_time") or "").strip(),
        "initial_vitals": initial_vitals,
        "source_metadata": {
            "source_file": source_file,
            "batch": _to_str_or_none(row.get("batch")),
            "scenario": _to_str_or_none(row.get("scenario")),
            "full_name_synthetic": _to_str_or_none(row.get("full_name")),
            "status": _to_str_or_none(row.get("status")),
            "original_news2_score": _to_int_or_none(row.get("news2_score")),
            "original_urgency_tier": _to_str_or_none(row.get("urgency_tier")),
            "original_missing_fields": missing_list,
            "original_one_line_reason": _to_str_or_none(row.get("one_line_reason")),
        },
    }

    vital_doc = {
        "patient_id": patient_doc["patient_id"],
        **initial_vitals,
        "recorded_at": patient_doc["arrival_time"],
        "extra": {"source": "initial_csv_seed"},
    }
    return patient_doc, vital_doc


def import_patients_from_csv(
    csv_paths: List[str],
    db: Optional[Database] = None,
    seed_initial_vitals: bool = True,
) -> Dict[str, Any]:
    """Import synthetic patients from one or more CSV files safely (idempotent)."""
    cfg = get_mongo_config()
    target = db if db is not None else get_database(cfg)
    ensure_indexes(target, cfg)

    inserted = 0
    skipped = 0
    vitals_inserted = 0
    seen_ids = set()

    for path in csv_paths:
        source_name = os.path.basename(path)
        with open(path, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                patient_doc, vital_doc = parse_csv_row(row, source_name)
                pid = patient_doc["patient_id"]
                if pid in seen_ids:
                    skipped += 1
                    continue
                seen_ids.add(pid)

                was_inserted = upsert_patient_if_missing(patient_doc, db=target)
                if was_inserted:
                    inserted += 1
                    if seed_initial_vitals:
                        insert_vital_reading(**vital_doc, db=target)
                        vitals_inserted += 1
                else:
                    skipped += 1

    total = target[cfg.patients_collection].count_documents({})
    return {
        "inserted_patients": inserted,
        "skipped_existing": skipped,
        "initial_vitals_inserted": vitals_inserted,
        "total_patients_in_db": total,
    }


if __name__ == "__main__":
    data_dir = os.path.join(PKG_ROOT, "data")
    files = [
        os.path.join(data_dir, "synthetic_patients_seed.csv"),
        os.path.join(data_dir, "synthetic_patients_extra_5.csv"),
    ]
    db = get_database()
    assert ping_database(db), "MongoDB Atlas ping failed! Check MONGODB_URI in .env"
    summary = import_patients_from_csv(files, db=db)
    print("Import summary:", summary)
