"""Offline unit tests for the MongoDB `careguard_db` adapter layer.

Uses in-memory fake collections and reads the supplied synthetic CSV files in
read-only mode. Never connects to MongoDB Atlas and never modifies CSV files.
"""

from __future__ import annotations

import csv
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from unittest.mock import patch

from app.db_adapter import (
    format_utc_iso,
    map_acvpu_to_enum,
    monitoring_response_to_storage_kwargs,
    normalize_utc_timestamp,
    patient_doc_to_context,
    patient_doc_to_monitoring_inputs,
    patient_doc_to_triage_input,
    vital_doc_to_snapshot,
)
from app.monitoring import evaluate_monitoring_snapshot
from app.triage import ACVPULevel, ParameterStatus, PriorityIndicator, evaluate_patient
from careguard_db.config import MongoConfig
from careguard_db.repositories.monitoring_repo import store_monitoring_evaluation
from careguard_db.scripts.seed_patients import parse_csv_row

DATA_DIR = Path(__file__).resolve().parent.parent / "careguard_db" / "data"
SEED_CSV = DATA_DIR / "synthetic_patients_seed.csv"
EXTRA_CSV = DATA_DIR / "synthetic_patients_extra_5.csv"


class _FakeCollection:
    def __init__(self) -> None:
        self.docs: list[dict[str, Any]] = []

    def insert_one(self, doc: dict[str, Any]) -> None:
        stored = dict(doc)
        stored["_id"] = f"fake-{len(self.docs) + 1}"
        self.docs.append(stored)
        doc["_id"] = stored["_id"]


class _FakeDatabase:
    def __init__(self) -> None:
        self.collections: dict[str, _FakeCollection] = {}

    def __getitem__(self, name: str) -> _FakeCollection:
        return self.collections.setdefault(name, _FakeCollection())


class DBAdapterTests(unittest.TestCase):
    """Verify translation between `careguard_db` docs and backend schemas."""

    def test_all_five_acvpu_word_and_code_mappings(self) -> None:
        cases = [
            ("Alert", ACVPULevel.A),
            ("alert", ACVPULevel.A),
            ("  ALERT  ", ACVPULevel.A),
            ("a", ACVPULevel.A),
            ("Confusion", ACVPULevel.C),
            ("CONFUSION", ACVPULevel.C),
            ("c", ACVPULevel.C),
            ("Voice", ACVPULevel.V),
            ("voice", ACVPULevel.V),
            ("v", ACVPULevel.V),
            ("Pain", ACVPULevel.P),
            ("pain", ACVPULevel.P),
            ("p", ACVPULevel.P),
            ("Unresponsive", ACVPULevel.U),
            ("unresponsive", ACVPULevel.U),
            ("u", ACVPULevel.U),
            (ACVPULevel.V, ACVPULevel.V),
            (None, None),
            ("", None),
            ("   ", None),
        ]
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(map_acvpu_to_enum(raw), expected)

    def test_invalid_acvpu_values_rejected_explicitly(self) -> None:
        for bad_value in ("Drowsy", "Unknown", "X", "Normal", 123):
            with self.subTest(bad_value=bad_value):
                with self.assertRaises(ValueError):
                    map_acvpu_to_enum(bad_value)  # type: ignore[arg-type]

    def test_patient_history_maps_to_medical_history(self) -> None:
        patient_doc = {
            "patient_id": "P001",
            "age": 62,
            "chief_complaint": "  Chest pain  ",
            "history": "Hypertension, smoker",
            "arrival_time": "2026-12-18T18:02:00",
            "initial_vitals": {
                "respiratory_rate": 26,
                "spo2": 89,
                "systolic_bp": 88,
                "pulse": 136,
                "acvpu": "Alert",
                "temperature": 36.8,
            },
        }
        ctx = patient_doc_to_context(patient_doc)
        self.assertEqual(ctx.age, 62)
        self.assertEqual(ctx.chief_complaint, "Chest pain")
        self.assertEqual(ctx.medical_history, "Hypertension, smoker")

        triage_in = patient_doc_to_triage_input(patient_doc)
        self.assertEqual(triage_in.medical_history, "Hypertension, smoker")
        self.assertEqual(triage_in.acvpu, ACVPULevel.A)

    def test_missing_readings_preserved_as_none_and_unknown(self) -> None:
        patient_doc = {
            "patient_id": "P007",
            "age": 29,
            "chief_complaint": "",
            "history": None,
            "arrival_time": "2026-12-18T18:17:00",
            "initial_vitals": {
                "respiratory_rate": 24,
                "spo2": 91,
                "systolic_bp": None,
                "pulse": 122,
                "acvpu": "Alert",
                "temperature": None,
            },
        }
        context, snapshot = patient_doc_to_monitoring_inputs(patient_doc)
        self.assertIsNone(context.chief_complaint)
        self.assertIsNone(context.medical_history)
        self.assertIsNone(snapshot.systolic_bp)
        self.assertIsNone(snapshot.temperature)
        self.assertEqual(snapshot.acvpu, ACVPULevel.A)

        result = evaluate_monitoring_snapshot(context, snapshot)
        self.assertEqual(result.latest_evaluation.priority_indicator, PriorityIndicator.HIGH)
        self.assertEqual(
            result.latest_evaluation.parameter_statuses["systolic_bp"],
            ParameterStatus.UNKNOWN,
        )
        self.assertEqual(
            result.latest_evaluation.parameter_statuses["temperature"],
            ParameterStatus.UNKNOWN,
        )

    def test_utc_timestamp_normalization(self) -> None:
        naive_csv = normalize_utc_timestamp("2026-12-18T18:02:00")
        self.assertEqual(naive_csv, datetime(2026, 12, 18, 18, 2, tzinfo=timezone.utc))

        z_str = normalize_utc_timestamp("2026-12-18T18:02:00Z")
        self.assertEqual(z_str, datetime(2026, 12, 18, 18, 2, tzinfo=timezone.utc))

        ist_str = normalize_utc_timestamp("2026-12-18T23:32:00+05:30")
        self.assertEqual(ist_str, datetime(2026, 12, 18, 18, 2, tzinfo=timezone.utc))

        naive_dt = normalize_utc_timestamp(datetime(2026, 12, 18, 18, 2))
        self.assertEqual(naive_dt.tzinfo, timezone.utc)

        aware_dt = normalize_utc_timestamp(
            datetime(2026, 12, 18, 23, 32, tzinfo=timezone(timedelta(hours=5, minutes=30)))
        )
        self.assertEqual(aware_dt, datetime(2026, 12, 18, 18, 2, tzinfo=timezone.utc))

        self.assertEqual(format_utc_iso("2026-12-18T18:02:00"), "2026-12-18T18:02:00+00:00")
        self.assertIsNone(normalize_utc_timestamp(None))
        self.assertIsNone(normalize_utc_timestamp("  "))

    def test_monitoring_response_mapping_works_with_fake_repo(self) -> None:
        patient_doc = {
            "patient_id": "P002",
            "age": 71,
            "chief_complaint": "Sudden confusion and breathlessness",
            "history": "COPD, diabetes",
            "arrival_time": "2026-12-18T18:05:00",
            "initial_vitals": {
                "respiratory_rate": 28,
                "spo2": 86,
                "systolic_bp": 94,
                "pulse": 124,
                "acvpu": "Confusion",
                "temperature": 38.6,
            },
        }
        context, snapshot = patient_doc_to_monitoring_inputs(patient_doc)
        response = evaluate_monitoring_snapshot(context, snapshot)
        kwargs = monitoring_response_to_storage_kwargs("P002", response, vital_snapshot=snapshot)

        expected_keys = {
            "patient_id",
            "suggested_priority",
            "warning_indicators",
            "evaluation_reasons",
            "vital_snapshot",
            "monitoring_changes",
            "evaluated_at",
        }
        self.assertEqual(set(kwargs.keys()), expected_keys)
        self.assertEqual(kwargs["patient_id"], "P002")
        self.assertEqual(kwargs["suggested_priority"], "HIGH")
        self.assertIn("acvpu", kwargs["warning_indicators"])
        self.assertIn("spo2", kwargs["warning_indicators"])
        self.assertTrue(len(kwargs["evaluation_reasons"]) >= 2)
        self.assertEqual(kwargs["vital_snapshot"]["acvpu"], "C")
        self.assertIn("has_previous_evaluation", kwargs["monitoring_changes"])
        self.assertTrue(kwargs["evaluated_at"].endswith("+00:00"))

        fake_db = _FakeDatabase()
        fake_cfg = MongoConfig(uri="mongodb://offline-test", db_name="test_db")
        with patch(
            "careguard_db.repositories.monitoring_repo.get_mongo_config",
            return_value=fake_cfg,
        ):
            stored = store_monitoring_evaluation(**kwargs, db=fake_db)

        self.assertEqual(stored["patient_id"], "P002")
        self.assertEqual(stored["suggested_priority"], "HIGH")
        self.assertEqual(len(fake_db["monitoring_evaluations"].docs), 1)
        self.assertNotIn("_id", stored)

    def test_csv_parsing_40_unique_patients_and_7_incomplete_records(self) -> None:
        parsed_patients: list[dict[str, Any]] = []
        for csv_path, expected_count in ((SEED_CSV, 35), (EXTRA_CSV, 5)):
            with csv_path.open("r", encoding="utf-8") as fh:
                rows = list(csv.DictReader(fh))
            self.assertEqual(len(rows), expected_count)
            for row in rows:
                patient_doc, vital_doc = parse_csv_row(row, csv_path.name)
                parsed_patients.append(patient_doc)

                # Every parsed row must adapt cleanly to backend schemas.
                context, snapshot = patient_doc_to_monitoring_inputs(patient_doc)
                triage_input = patient_doc_to_triage_input(patient_doc, vital_doc)
                eval_result = evaluate_patient(triage_input)
                mon_result = evaluate_monitoring_snapshot(context, snapshot)
                self.assertEqual(
                    eval_result.priority_indicator,
                    mon_result.latest_evaluation.priority_indicator,
                )

                # Verify recorded_at normalizes to UTC.
                snap_from_vital = vital_doc_to_snapshot(vital_doc)
                self.assertEqual(snap_from_vital.recorded_at.tzinfo, timezone.utc)

        patient_ids = [p["patient_id"] for p in parsed_patients]
        self.assertEqual(len(patient_ids), 40)
        self.assertEqual(len(set(patient_ids)), 40)

        incomplete_expected = {
            "P007": {"systolic_bp", "temperature"},
            "P008": {"respiratory_rate", "temperature"},
            "P009": {"spo2"},
            "P010": {"respiratory_rate", "systolic_bp"},
            "S005": {"systolic_bp", "temperature"},
            "S011": {"temperature"},
            "P023": {"spo2", "temperature"},
        }
        incomplete_found: dict[str, set[str]] = {}
        vital_keys = (
            "respiratory_rate",
            "spo2",
            "systolic_bp",
            "pulse",
            "acvpu",
            "temperature",
        )
        for p in parsed_patients:
            missing = {k for k in vital_keys if p["initial_vitals"][k] is None}
            if missing:
                incomplete_found[p["patient_id"]] = missing

        self.assertEqual(len(incomplete_found), 7)
        self.assertEqual(incomplete_found, incomplete_expected)


if __name__ == "__main__":
    unittest.main(verbosity=2)
