"""End-to-end smoke test for CareGuard AI MongoDB repositories.

Tests: connect/ping, insert, retrieve all/by-id, update, vital readings history,
and monitoring evaluation history. Cleans up only its temporary TEST-SMOKE doc.
"""
import os
import sys

PKG_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARENT = os.path.dirname(PKG_ROOT)
if PARENT not in sys.path:
    sys.path.insert(0, PARENT)

from careguard_db.config import get_mongo_config
from careguard_db.connection import ensure_indexes, get_database, ping_database
from careguard_db.repositories import (
    get_all_patients,
    get_monitoring_history,
    get_patient_by_id,
    get_vital_reading_history,
    insert_patient,
    insert_vital_reading,
    store_monitoring_evaluation,
    update_patient,
)


def main():
    cfg = get_mongo_config()
    db = get_database(cfg)
    assert ping_database(db), "Ping failed!"
    ensure_indexes(db, cfg)
    print("[PASS] Connected & pinged MongoDB Atlas; indexes ensured.")

    test_id = "TEST-SMOKE-001"
    # Clean any leftover test record
    db[cfg.patients_collection].delete_many({"patient_id": test_id})
    db[cfg.vital_readings_collection].delete_many({"patient_id": test_id})
    db[cfg.monitoring_evaluations_collection].delete_many({"patient_id": test_id})

    # 1. Insert patient (missing temp preserved as None)
    insert_patient({
        "patient_id": test_id,
        "age": 45,
        "sex": "M",
        "chief_complaint": "Smoke test complaint",
        "history": None,
        "arrival_time": "2026-12-19T09:00:00Z",
        "initial_vitals": {
            "respiratory_rate": 18, "spo2": 96, "systolic_bp": 120,
            "pulse": 82, "acvpu": "Alert", "temperature": None,
        },
        "source_metadata": {"source_file": "smoke_test"},
    }, db=db)

    # 2. Retrieve by id & all
    p = get_patient_by_id(test_id, db=db)
    assert p is not None and p["initial_vitals"]["temperature"] is None
    assert len(get_all_patients(db=db)) >= 1
    print("[PASS] Insert & retrieve patient (missing values preserved as None).")

    # 3. Update patient
    updated = update_patient(test_id, {"history": "Hypertension"}, db=db)
    assert updated is not None and updated["history"] == "Hypertension"
    print("[PASS] Update patient.")

    # 4. Append 2 vital readings & verify history
    insert_vital_reading(test_id, respiratory_rate=18, spo2=96, systolic_bp=120, pulse=82, acvpu="Alert", temperature=None, recorded_at="2026-12-19T09:00:00Z", db=db)
    insert_vital_reading(test_id, respiratory_rate=25, spo2=90, systolic_bp=92, pulse=126, acvpu="Alert", temperature=38.5, recorded_at="2026-12-19T09:15:00Z", db=db)
    vh = get_vital_reading_history(test_id, db=db)
    assert len(vh) == 2 and vh[0]["spo2"] == 90
    print("[PASS] Append-only vital readings history.")

    # 5. Store & retrieve monitoring evaluation separately
    store_monitoring_evaluation(
        patient_id=test_id,
        suggested_priority="Red (Critical)",
        warning_indicators=["spo2_low", "rr_high"],
        evaluation_reasons=["Demo evaluation snapshot"],
        vital_snapshot=vh[0],
        monitoring_changes={"spo2_delta": -6},
        evaluated_at="2026-12-19T09:16:00Z",
        db=db,
    )
    mh = get_monitoring_history(test_id, db=db)
    assert len(mh) == 1 and mh[0]["suggested_priority"] == "Red (Critical)"
    print("[PASS] Store & retrieve monitoring evaluations.")

    # Clean up smoke test doc
    db[cfg.patients_collection].delete_many({"patient_id": test_id})
    db[cfg.vital_readings_collection].delete_many({"patient_id": test_id})
    db[cfg.monitoring_evaluations_collection].delete_many({"patient_id": test_id})
    print("[PASS] Smoke test cleanup complete. All repository checks passed!")


if __name__ == "__main__":
    main()
