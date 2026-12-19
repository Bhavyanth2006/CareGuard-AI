"""Automated tests for the CareGuard AI dynamic patient monitoring engine.

Uses synthetic test data only. Does not depend on MongoDB, SQLite, or Gemini.
"""

from __future__ import annotations

import math
import unittest
from datetime import datetime, timezone

from pydantic import ValidationError

from app.monitoring import (
    PatientContext,
    VitalReadingSnapshot,
    evaluate_monitoring_snapshot,
)
from app.triage import (
    DEMO_DISCLAIMER,
    ParameterStatus,
    PriorityIndicator,
    WarningSeverity,
)


def _demo_context() -> PatientContext:
    return PatientContext(
        age=64,
        chief_complaint="Shortness of breath",
        medical_history="COPD",
    )


def _normal_snapshot(**overrides: object) -> VitalReadingSnapshot:
    data: dict[str, object] = {
        "respiratory_rate": 16.0,
        "spo2": 98.0,
        "systolic_bp": 120.0,
        "pulse": 78.0,
        "acvpu": "A",
        "temperature": 36.8,
        "recorded_at": datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc),
    }
    data.update(overrides)
    return VitalReadingSnapshot(**data)


class MonitoringEngineTests(unittest.TestCase):
    """Verify snapshot comparison, UNKNOWN handling, validation, and determinism."""

    def test_initial_evaluation_without_previous(self) -> None:
        context = _demo_context()
        snapshot = _normal_snapshot()
        result = evaluate_monitoring_snapshot(context, snapshot)

        self.assertEqual(result.snapshot_recorded_at, snapshot.recorded_at)
        self.assertEqual(result.latest_evaluation.priority_indicator, PriorityIndicator.LOW)
        self.assertEqual(result.disclaimer, DEMO_DISCLAIMER)
        self.assertFalse(result.change_summary.has_previous_evaluation)
        self.assertIsNone(result.change_summary.previous_priority)
        self.assertEqual(result.change_summary.current_priority, PriorityIndicator.LOW)
        self.assertFalse(result.change_summary.priority_changed)
        self.assertEqual(result.change_summary.newly_triggered_warnings, [])
        self.assertEqual(result.change_summary.warnings_no_longer_triggered, [])
        self.assertEqual(result.change_summary.remaining_active_warnings, [])
        self.assertIn("Initial monitoring evaluation", result.change_summary.summary)

    def test_default_recorded_at_is_timezone_aware_utc(self) -> None:
        snapshot = VitalReadingSnapshot(respiratory_rate=16.0)
        self.assertIsNotNone(snapshot.recorded_at.tzinfo)
        self.assertEqual(snapshot.recorded_at.tzinfo, timezone.utc)

    def test_new_warning_detected_and_priority_changed(self) -> None:
        context = _demo_context()
        first = evaluate_monitoring_snapshot(context, _normal_snapshot())
        second = evaluate_monitoring_snapshot(
            context,
            _normal_snapshot(
                respiratory_rate=23.0,
                spo2=91.0,
                recorded_at=datetime(2026, 12, 18, 12, 15, tzinfo=timezone.utc),
            ),
            previous_evaluation=first.latest_evaluation,
        )

        summary = second.change_summary
        self.assertTrue(summary.has_previous_evaluation)
        self.assertEqual(summary.previous_priority, PriorityIndicator.LOW)
        self.assertEqual(summary.current_priority, PriorityIndicator.HIGH)
        self.assertTrue(summary.priority_changed)
        self.assertEqual(
            [w.parameter for w in summary.newly_triggered_warnings],
            ["respiratory_rate", "spo2"],
        )
        self.assertEqual(summary.remaining_active_warnings, [])
        self.assertEqual(summary.warnings_no_longer_triggered, [])
        self.assertIn("Demonstration priority changed from LOW to HIGH", summary.summary)
        self.assertIn("New warning detected", summary.summary)
        self.assertNotIn("deteriorat", summary.summary.lower())
        self.assertNotIn("improv", summary.summary.lower())

    def test_existing_warning_remains_active_with_severity_change_note(self) -> None:
        context = _demo_context()
        first = evaluate_monitoring_snapshot(
            context,
            _normal_snapshot(spo2=93.0, pulse=108.0),
        )
        second = evaluate_monitoring_snapshot(
            context,
            _normal_snapshot(
                spo2=90.0,  # MODERATE -> HIGH
                pulse=108.0,  # remains MODERATE
                recorded_at=datetime(2026, 12, 18, 12, 15, tzinfo=timezone.utc),
            ),
            previous_evaluation=first.latest_evaluation,
        )

        summary = second.change_summary
        self.assertFalse(summary.priority_changed)  # HIGH (2 mod) -> HIGH (1 high + 1 mod)
        self.assertEqual(summary.newly_triggered_warnings, [])
        self.assertEqual(summary.warnings_no_longer_triggered, [])
        self.assertEqual(
            [w.parameter for w in summary.remaining_active_warnings],
            ["spo2", "pulse"],
        )
        spo2_warning = summary.remaining_active_warnings[0]
        self.assertEqual(spo2_warning.severity, WarningSeverity.HIGH)
        self.assertIn("Warning remains active", summary.summary)
        self.assertIn("rule severity changed from MODERATE to HIGH", summary.summary)
        self.assertNotIn("deteriorat", summary.summary.lower())
        self.assertNotIn("improv", summary.summary.lower())

    def test_warning_no_longer_detected_and_priority_drops(self) -> None:
        context = _demo_context()
        first = evaluate_monitoring_snapshot(
            context,
            _normal_snapshot(spo2=91.0, respiratory_rate=22.0),
        )
        second = evaluate_monitoring_snapshot(
            context,
            _normal_snapshot(
                spo2=97.0,
                respiratory_rate=16.0,
                recorded_at=datetime(2026, 12, 18, 12, 30, tzinfo=timezone.utc),
            ),
            previous_evaluation=first.latest_evaluation,
        )

        summary = second.change_summary
        self.assertTrue(summary.priority_changed)
        self.assertEqual(summary.previous_priority, PriorityIndicator.HIGH)
        self.assertEqual(summary.current_priority, PriorityIndicator.LOW)
        self.assertEqual(summary.newly_triggered_warnings, [])
        self.assertEqual(summary.remaining_active_warnings, [])
        self.assertEqual(
            [w.parameter for w in summary.warnings_no_longer_triggered],
            ["respiratory_rate", "spo2"],
        )
        self.assertIn("Warning no longer detected", summary.summary)
        self.assertIn("Demonstration priority changed from HIGH to LOW", summary.summary)
        self.assertNotIn("improv", summary.summary.lower())

    def test_missing_readings_remain_unknown_and_not_carried_forward(self) -> None:
        context = _demo_context()
        first = evaluate_monitoring_snapshot(
            context,
            _normal_snapshot(spo2=90.0, temperature=38.6),
        )
        # Omit spo2 and temperature in the new snapshot; must NOT inherit old values.
        second = evaluate_monitoring_snapshot(
            context,
            VitalReadingSnapshot(
                respiratory_rate=16.0,
                systolic_bp=120.0,
                pulse=78.0,
                acvpu="A",
                recorded_at=datetime(2026, 12, 18, 12, 20, tzinfo=timezone.utc),
            ),
            previous_evaluation=first.latest_evaluation,
        )

        latest = second.latest_evaluation
        self.assertEqual(latest.priority_indicator, PriorityIndicator.INSUFFICIENT_DATA)
        self.assertEqual(latest.parameter_statuses["spo2"], ParameterStatus.UNKNOWN)
        self.assertEqual(latest.parameter_statuses["temperature"], ParameterStatus.UNKNOWN)
        self.assertEqual(latest.triggered_warnings, [])
        self.assertEqual(
            [w.parameter for w in second.change_summary.warnings_no_longer_triggered],
            ["spo2", "temperature"],
        )
        self.assertIn("current reading is UNKNOWN, not assumed normal", second.change_summary.summary)
        self.assertIn("not carried forward or assumed normal", second.change_summary.summary)

    def test_invalid_readings_rejected(self) -> None:
        invalid_snapshots = [
            {"respiratory_rate": -1},
            {"spo2": 105},
            {"spo2": math.nan},
            {"systolic_bp": 5},
            {"pulse": 400},
            {"temperature": 50.0},
            {"temperature": math.inf},
            {"acvpu": "X"},
            {"unknown_field": 42},
        ]
        for payload in invalid_snapshots:
            with self.subTest(payload=payload):
                with self.assertRaises(ValidationError):
                    VitalReadingSnapshot(**payload)

    def test_determinism_identical_inputs_identical_outputs(self) -> None:
        context = _demo_context()
        first = evaluate_monitoring_snapshot(context, _normal_snapshot(pulse=105.0))
        second_snapshot = _normal_snapshot(spo2=91.0, pulse=105.0, temperature=None)

        run_a = evaluate_monitoring_snapshot(
            context,
            second_snapshot,
            previous_evaluation=first.latest_evaluation,
        ).model_dump()
        run_b = evaluate_monitoring_snapshot(
            context,
            second_snapshot,
            previous_evaluation=first.latest_evaluation,
        ).model_dump()

        # Only evaluation_timestamp should differ between identical runs.
        run_a["latest_evaluation"].pop("evaluation_timestamp")
        run_b["latest_evaluation"].pop("evaluation_timestamp")
        self.assertEqual(run_a, run_b)


if __name__ == "__main__":
    unittest.main(verbosity=2)
