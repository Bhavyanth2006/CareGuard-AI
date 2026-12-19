"""Unit tests for the storage abstraction, in-memory store, CSV seeding, and provider."""

from __future__ import annotations

from datetime import datetime, timedelta
import socket
import threading
import time
import unittest
import urllib.request

import uvicorn

from app.db_adapter import (
    monitoring_response_to_storage_kwargs,
    patient_doc_to_monitoring_inputs,
)
from app.errors import DatabaseUnavailableError, DuplicatePatientError, InvalidDomainInputError, PatientNotFoundError
from app.main import app
from app.monitoring import evaluate_monitoring_snapshot
from app.storage import (
    DEFAULT_SEED_CSV_PATHS,
    InMemoryStore,
    create_seeded_in_memory_store,
    create_store,
    load_seed_patients_into_store,
)


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class InMemoryStorageTests(unittest.TestCase):
    """Verify CSV seeding, CRUD, append-only history, ordering, and isolation."""

    def test_seed_loads_40_unique_patients_and_is_idempotent(self) -> None:
        store = InMemoryStore()
        summary = load_seed_patients_into_store(store, csv_paths=DEFAULT_SEED_CSV_PATHS)
        self.assertEqual(summary["inserted_patients"], 40)
        self.assertEqual(summary["skipped_existing"], 0)
        self.assertEqual(summary["initial_vitals_inserted"], 40)
        self.assertEqual(summary["total_patients_in_store"], 40)

        patients = store.get_all_patients(limit=200)
        self.assertEqual(len(patients), 40)
        ids = [p["patient_id"] for p in patients]
        self.assertEqual(len(set(ids)), 40)

        # Verify on_oxygen metadata is preserved on P001 (1 -> True) and P003 (0 -> False).
        p001 = store.get_patient_by_id("P001")
        p003 = store.get_patient_by_id("P003")
        self.assertTrue(p001["source_metadata"]["on_oxygen"])
        self.assertFalse(p003["source_metadata"]["on_oxygen"])
        self.assertTrue(p001["arrival_time"].endswith("+00:00"))

        # Re-seeding must not duplicate patients or initial vitals.
        second = load_seed_patients_into_store(store, csv_paths=DEFAULT_SEED_CSV_PATHS)
        self.assertEqual(second["inserted_patients"], 0)
        self.assertEqual(second["skipped_existing"], 40)
        self.assertEqual(second["initial_vitals_inserted"], 0)
        self.assertEqual(len(store.get_vital_reading_history("P001")), 1)

    def test_missing_vital_values_remain_none(self) -> None:
        store = create_seeded_in_memory_store()
        incomplete_expected = {
            "P007": {"systolic_bp", "temperature"},
            "P008": {"respiratory_rate", "temperature"},
            "P009": {"spo2"},
            "P010": {"respiratory_rate", "systolic_bp"},
            "S005": {"systolic_bp", "temperature"},
            "S011": {"temperature"},
            "P023": {"spo2", "temperature"},
        }
        vital_keys = (
            "respiratory_rate",
            "spo2",
            "systolic_bp",
            "pulse",
            "acvpu",
            "temperature",
        )
        for pid, expected_missing in incomplete_expected.items():
            with self.subTest(patient_id=pid):
                patient = store.get_patient_by_id(pid)
                self.assertIsNotNone(patient)
                actual_missing = {
                    k for k in vital_keys if patient["initial_vitals"][k] is None
                }
                self.assertEqual(actual_missing, expected_missing)

                history = store.get_vital_reading_history(pid)
                self.assertEqual(len(history), 1)
                for field in expected_missing:
                    self.assertIsNone(history[0][field])

    def test_patient_create_get_list_update_and_duplicate_rejection(self) -> None:
        store = InMemoryStore()
        created = store.insert_patient(
            {
                "patient_id": "T001",
                "age": 42,
                "sex": "F",
                "chief_complaint": "Dizziness",
                "history": "None",
                "arrival_time": "2026-12-19T05:00:00Z",
                "initial_vitals": {"spo2": 97},
                "source_metadata": {"source_file": "manual"},
            }
        )
        self.assertEqual(created["patient_id"], "T001")
        self.assertIn("created_at", created)
        self.assertIn("updated_at", created)

        # Duplicate ID must raise DuplicatePatientError.
        with self.assertRaises(DuplicatePatientError):
            store.insert_patient({"patient_id": "T001", "age": 50})

        # Missing patient_id raises InvalidDomainInputError.
        with self.assertRaises(InvalidDomainInputError):
            store.insert_patient({"patient_id": "   "})

        # Add earlier arrival patient and verify chronological sorting.
        store.insert_patient(
            {
                "patient_id": "T000",
                "age": 30,
                "arrival_time": "2026-12-19T04:00:00Z",
            }
        )
        listed = store.get_all_patients()
        self.assertEqual([p["patient_id"] for p in listed], ["T000", "T001"])

        # Update allowed fields; blocked fields must remain immutable.
        updated = store.update_patient(
            "T001",
            {
                "patient_id": "HACKED",
                "source_metadata": {"source_file": "overwritten"},
                "created_at": "1999-01-01T00:00:00+00:00",
                "history": "Asthma",
            },
        )
        self.assertEqual(updated["patient_id"], "T001")
        self.assertEqual(updated["source_metadata"], {"source_file": "manual"})
        self.assertEqual(updated["created_at"], created["created_at"])
        self.assertEqual(updated["history"], "Asthma")

        # Mutating returned dict must not affect stored record.
        updated["history"] = "MUTATED"
        self.assertEqual(store.get_patient_by_id("T001")["history"], "Asthma")

    def test_missing_patient_behavior(self) -> None:
        store = InMemoryStore()
        self.assertIsNone(store.get_patient_by_id("UNKNOWN"))
        self.assertIsNone(store.update_patient("UNKNOWN", {"history": "None"}))
        self.assertEqual(store.get_vital_reading_history("UNKNOWN"), [])
        self.assertEqual(store.get_monitoring_history("UNKNOWN"), [])

        with self.assertRaises(PatientNotFoundError):
            store.insert_vital_reading("UNKNOWN", spo2=98)

        with self.assertRaises(PatientNotFoundError):
            store.store_monitoring_evaluation("UNKNOWN", suggested_priority="LOW")

    def test_append_only_vital_readings_and_chronological_order(self) -> None:
        store = InMemoryStore()
        store.insert_patient({"patient_id": "T002", "arrival_time": "2026-12-19T05:00:00Z"})

        # Insert out of chronological order and with mixed timezone offset.
        store.insert_vital_reading(
            "T002",
            spo2=93,
            recorded_at="2026-12-19T05:30:00Z",
        )
        store.insert_vital_reading(
            "T002",
            spo2=98,
            recorded_at="2026-12-19T10:40:00+05:30",  # 05:10:00Z
        )
        store.insert_vital_reading(
            "T002",
            spo2=None,  # Missing value must stay None
            recorded_at="2026-12-19T05:30:00+00:00",  # Same timestamp, later seq
        )

        newest = store.get_vital_reading_history("T002", newest_first=True)
        self.assertEqual(len(newest), 3)
        self.assertEqual([r["spo2"] for r in newest], [None, 93, 98])

        oldest = store.get_vital_reading_history("T002", newest_first=False)
        self.assertEqual([r["spo2"] for r in oldest], [98, 93, None])

    def test_monitoring_evaluation_persistence_with_adapter(self) -> None:
        store = create_seeded_in_memory_store()
        patient = store.get_patient_by_id("P002")
        ctx, snap = patient_doc_to_monitoring_inputs(patient)
        mon_resp = evaluate_monitoring_snapshot(ctx, snap)
        kwargs = monitoring_response_to_storage_kwargs("P002", mon_resp, vital_snapshot=snap)

        saved1 = store.store_monitoring_evaluation(**kwargs)
        self.assertEqual(saved1["patient_id"], "P002")
        self.assertEqual(saved1["suggested_priority"], "HIGH")

        follow_up_at = (
            datetime.fromisoformat(saved1["evaluated_at"].replace("Z", "+00:00"))
            + timedelta(minutes=15)
        ).isoformat()
        store.store_monitoring_evaluation(
            patient_id="P002",
            suggested_priority="MEDIUM",
            warning_indicators=["spo2"],
            evaluation_reasons=["Follow-up synthetic check"],
            evaluated_at=follow_up_at,
        )
        history_newest = store.get_monitoring_history("P002", newest_first=True)
        self.assertEqual(len(history_newest), 2)
        self.assertEqual(history_newest[0]["suggested_priority"], "MEDIUM")
        self.assertEqual(history_newest[1]["suggested_priority"], "HIGH")

    def test_independent_stores_do_not_share_state(self) -> None:
        store_a = create_seeded_in_memory_store()
        store_b = create_seeded_in_memory_store()

        store_a.insert_patient({"patient_id": "ONLY_A", "arrival_time": "2026-12-19T05:00:00Z"})
        self.assertIsNotNone(store_a.get_patient_by_id("ONLY_A"))
        self.assertIsNone(store_b.get_patient_by_id("ONLY_A"))
        self.assertEqual(len(store_a.get_all_patients()), 41)
        self.assertEqual(len(store_b.get_all_patients()), 40)

    def test_storage_provider_factory(self) -> None:
        default_store = create_store()
        self.assertIsInstance(default_store, InMemoryStore)
        self.assertEqual(len(default_store.get_all_patients()), 40)

        empty_store = create_store("in_memory", seed=False)
        self.assertEqual(len(empty_store.get_all_patients()), 0)

        with self.assertRaises(DatabaseUnavailableError):
            create_store("mongodb")

        with self.assertRaises(InvalidDomainInputError):
            create_store("sqlite")

    def test_fastapi_lifespan_initializes_seeded_store_once(self) -> None:
        port = _find_free_port()
        config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
        server = uvicorn.Server(config)
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        try:
            for _ in range(40):
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=1) as r:
                        if r.status == 200:
                            break
                except Exception:
                    time.sleep(0.1)
            self.assertIsInstance(app.state.store, InMemoryStore)
            self.assertEqual(len(app.state.store.get_all_patients()), 40)
        finally:
            server.should_exit = True
            thread.join(timeout=5)


if __name__ == "__main__":
    unittest.main(verbosity=2)
