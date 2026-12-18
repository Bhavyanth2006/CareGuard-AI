"""Automated tests for the transparent CareGuard AI demonstration triage engine.

Uses synthetic test data only. Does not depend on MongoDB, SQLite, or Gemini.
"""

from __future__ import annotations

import math
import unittest

from pydantic import ValidationError

from app.triage import (
    ACVPULevel,
    DEFAULT_RULES,
    DEMO_DISCLAIMER,
    ParameterStatus,
    PatientTriageInput,
    PriorityIndicator,
    TriageRuleConfig,
    WarningSeverity,
    evaluate_patient,
)


def _baseline_normal_patient(**overrides: object) -> PatientTriageInput:
    """Return a complete synthetic patient within illustrative demo normal ranges."""
    data: dict[str, object] = {
        "age": 34,
        "chief_complaint": "Minor ankle sprain",
        "medical_history": "None reported",
        "respiratory_rate": 16.0,
        "spo2": 98.0,
        "systolic_bp": 120.0,
        "pulse": 76.0,
        "acvpu": "A",
        "temperature": 36.8,
    }
    data.update(overrides)
    return PatientTriageInput(**data)


class TriageEngineTests(unittest.TestCase):
    """Test suite verifying deterministic rules, boundaries, unknowns, and validation."""

    def test_complete_normal_patient_no_warnings(self) -> None:
        result = evaluate_patient(_baseline_normal_patient())

        self.assertEqual(result.priority_indicator, PriorityIndicator.LOW)
        self.assertEqual(result.triggered_warnings, [])
        self.assertEqual(result.missing_information, [])
        self.assertTrue(
            all(status == ParameterStatus.NORMAL_RANGE for status in result.parameter_statuses.values())
        )
        self.assertEqual(result.disclaimer, DEMO_DISCLAIMER)
        self.assertIsNotNone(result.evaluation_timestamp.tzinfo)
        self.assertIn("LOW", result.explanation)

    def test_complete_high_risk_patient(self) -> None:
        patient = _baseline_normal_patient(
            age=72,
            chief_complaint="Severe shortness of breath",
            medical_history="COPD",
            respiratory_rate=28.0,
            spo2=88.0,
            systolic_bp=84.0,
            pulse=138.0,
            acvpu="V",
            temperature=39.8,
        )
        result = evaluate_patient(patient)

        self.assertEqual(result.priority_indicator, PriorityIndicator.HIGH)
        self.assertEqual(len(result.triggered_warnings), 6)
        self.assertTrue(
            all(status == ParameterStatus.WARNING for status in result.parameter_statuses.values())
        )
        self.assertTrue(
            all(w.severity == WarningSeverity.HIGH for w in result.triggered_warnings)
        )
        self.assertEqual(result.missing_information, [])

    def test_missing_all_vitals_marked_unknown_and_insufficient_data(self) -> None:
        result = evaluate_patient(PatientTriageInput())

        self.assertEqual(result.priority_indicator, PriorityIndicator.INSUFFICIENT_DATA)
        self.assertEqual(result.triggered_warnings, [])
        self.assertTrue(
            all(status == ParameterStatus.UNKNOWN for status in result.parameter_statuses.values())
        )
        self.assertEqual(len(result.missing_information), 9)
        self.assertIn("UNKNOWN", result.explanation)
        self.assertIn("not assumed normal", result.explanation)

    def test_partial_missing_vitals_with_normal_observed_is_insufficient_data(self) -> None:
        patient = _baseline_normal_patient(spo2=None, temperature=None)
        result = evaluate_patient(patient)

        self.assertEqual(result.priority_indicator, PriorityIndicator.INSUFFICIENT_DATA)
        self.assertEqual(result.parameter_statuses["spo2"], ParameterStatus.UNKNOWN)
        self.assertEqual(result.parameter_statuses["temperature"], ParameterStatus.UNKNOWN)
        self.assertEqual(result.parameter_statuses["pulse"], ParameterStatus.NORMAL_RANGE)
        self.assertEqual(
            result.missing_information,
            ["SpO2 (spo2): UNKNOWN", "Temperature (temperature): UNKNOWN"],
        )

    def test_missing_vitals_do_not_mask_triggered_warning(self) -> None:
        patient = PatientTriageInput(spo2=89.0)
        result = evaluate_patient(patient)

        self.assertEqual(result.priority_indicator, PriorityIndicator.HIGH)
        self.assertEqual(len(result.triggered_warnings), 1)
        self.assertEqual(result.triggered_warnings[0].parameter, "spo2")
        self.assertEqual(result.parameter_statuses["spo2"], ParameterStatus.WARNING)
        self.assertEqual(result.parameter_statuses["respiratory_rate"], ParameterStatus.UNKNOWN)
        self.assertEqual(result.parameter_statuses["acvpu"], ParameterStatus.UNKNOWN)
        self.assertIn("not assumed normal", result.explanation)

    def test_missing_context_fields_alone_do_not_prevent_low_priority(self) -> None:
        patient = _baseline_normal_patient(age=None, chief_complaint="   ", medical_history="")
        result = evaluate_patient(patient)

        self.assertEqual(result.priority_indicator, PriorityIndicator.LOW)
        self.assertEqual(
            result.missing_information,
            [
                "Age (age): UNKNOWN",
                "Chief complaint (chief_complaint): UNKNOWN",
                "Medical history (medical_history): UNKNOWN",
            ],
        )

    def test_multiple_moderate_warnings_escalate_to_high(self) -> None:
        patient = _baseline_normal_patient(respiratory_rate=22.0, pulse=105.0)
        result = evaluate_patient(patient)

        self.assertEqual(result.priority_indicator, PriorityIndicator.HIGH)
        self.assertEqual(len(result.triggered_warnings), 2)
        self.assertTrue(
            all(w.severity == WarningSeverity.MODERATE for w in result.triggered_warnings)
        )
        self.assertIn("2 moderate-severity warning indicators", result.explanation)

    def test_single_moderate_warning_returns_medium(self) -> None:
        patient = _baseline_normal_patient(temperature=38.5)
        result = evaluate_patient(patient)

        self.assertEqual(result.priority_indicator, PriorityIndicator.MEDIUM)
        self.assertEqual(len(result.triggered_warnings), 1)
        self.assertEqual(result.triggered_warnings[0].parameter, "temperature")
        self.assertEqual(result.triggered_warnings[0].severity, WarningSeverity.MODERATE)
        self.assertEqual(result.triggered_warnings[0].threshold_rule, "> 38.0 C")

    def test_boundary_values_for_all_vitals(self) -> None:
        # Exact normal-range edges should trigger NO warnings.
        lower_normal = _baseline_normal_patient(
            respiratory_rate=12.0,
            spo2=95.0,
            systolic_bp=100.0,
            pulse=50.0,
            acvpu="A",
            temperature=36.0,
        )
        upper_normal = _baseline_normal_patient(
            respiratory_rate=20.0,
            spo2=100.0,
            systolic_bp=160.0,
            pulse=100.0,
            acvpu="A",
            temperature=38.0,
        )
        self.assertEqual(evaluate_patient(lower_normal).priority_indicator, PriorityIndicator.LOW)
        self.assertEqual(evaluate_patient(upper_normal).priority_indicator, PriorityIndicator.LOW)

        # Exact moderate/high cutoffs and just past each cutoff.
        cases = [
            ({"respiratory_rate": 11.9}, WarningSeverity.MODERATE, "< 12.0 breaths/min"),
            ({"respiratory_rate": 8.0}, WarningSeverity.MODERATE, "< 12.0 breaths/min"),
            ({"respiratory_rate": 7.9}, WarningSeverity.HIGH, "< 8.0 breaths/min"),
            ({"respiratory_rate": 20.1}, WarningSeverity.MODERATE, "> 20.0 breaths/min"),
            ({"respiratory_rate": 25.0}, WarningSeverity.MODERATE, "> 20.0 breaths/min"),
            ({"respiratory_rate": 25.1}, WarningSeverity.HIGH, "> 25.0 breaths/min"),
            ({"spo2": 94.9}, WarningSeverity.MODERATE, "< 95.0%"),
            ({"spo2": 92.0}, WarningSeverity.MODERATE, "< 95.0%"),
            ({"spo2": 91.9}, WarningSeverity.HIGH, "< 92.0%"),
            ({"systolic_bp": 99.9}, WarningSeverity.MODERATE, "< 100.0 mmHg"),
            ({"systolic_bp": 90.0}, WarningSeverity.MODERATE, "< 100.0 mmHg"),
            ({"systolic_bp": 89.9}, WarningSeverity.HIGH, "< 90.0 mmHg"),
            ({"systolic_bp": 160.1}, WarningSeverity.MODERATE, "> 160.0 mmHg"),
            ({"systolic_bp": 220.0}, WarningSeverity.MODERATE, "> 160.0 mmHg"),
            ({"systolic_bp": 220.1}, WarningSeverity.HIGH, "> 220.0 mmHg"),
            ({"pulse": 49.9}, WarningSeverity.MODERATE, "< 50.0 bpm"),
            ({"pulse": 40.0}, WarningSeverity.MODERATE, "< 50.0 bpm"),
            ({"pulse": 39.9}, WarningSeverity.HIGH, "< 40.0 bpm"),
            ({"pulse": 100.1}, WarningSeverity.MODERATE, "> 100.0 bpm"),
            ({"pulse": 130.0}, WarningSeverity.MODERATE, "> 100.0 bpm"),
            ({"pulse": 130.1}, WarningSeverity.HIGH, "> 130.0 bpm"),
            ({"temperature": 35.9}, WarningSeverity.MODERATE, "< 36.0 C"),
            ({"temperature": 35.0}, WarningSeverity.MODERATE, "< 36.0 C"),
            ({"temperature": 34.9}, WarningSeverity.HIGH, "< 35.0 C"),
            ({"temperature": 38.1}, WarningSeverity.MODERATE, "> 38.0 C"),
            ({"temperature": 39.5}, WarningSeverity.MODERATE, "> 38.0 C"),
            ({"temperature": 39.6}, WarningSeverity.HIGH, "> 39.5 C"),
        ]
        for overrides, expected_severity, expected_rule in cases:
            with self.subTest(overrides=overrides):
                res = evaluate_patient(_baseline_normal_patient(**overrides))
                self.assertEqual(len(res.triggered_warnings), 1)
                self.assertEqual(res.triggered_warnings[0].severity, expected_severity)
                self.assertEqual(res.triggered_warnings[0].threshold_rule, expected_rule)

        # ACVPU non-A levels trigger HIGH warning; lowercase input normalizes cleanly.
        for level in ("c", "V", "p", "u"):
            with self.subTest(acvpu=level):
                res = evaluate_patient(_baseline_normal_patient(acvpu=level))
                self.assertEqual(res.priority_indicator, PriorityIndicator.HIGH)
                self.assertEqual(res.triggered_warnings[0].parameter, "acvpu")
                self.assertEqual(res.triggered_warnings[0].value, level.upper())
                self.assertEqual(res.triggered_warnings[0].severity, WarningSeverity.HIGH)

    def test_invalid_inputs_raise_validation_error(self) -> None:
        invalid_payloads = [
            {"age": -1},
            {"age": 150},
            {"respiratory_rate": -5},
            {"respiratory_rate": 120},
            {"spo2": 101},
            {"spo2": -1},
            {"systolic_bp": 10},
            {"pulse": 350},
            {"temperature": 50.0},
            {"temperature": math.nan},
            {"spo2": math.inf},
            {"acvpu": "X"},
            {"unexpected_field": 123},
        ]
        for payload in invalid_payloads:
            with self.subTest(payload=payload):
                with self.assertRaises(ValidationError):
                    PatientTriageInput(**payload)

    def test_determinism_identical_inputs_identical_outputs(self) -> None:
        patient = _baseline_normal_patient(
            respiratory_rate=23.0,
            spo2=93.0,
            temperature=None,
            acvpu=ACVPULevel.A,
        )
        first = evaluate_patient(patient).model_dump(exclude={"evaluation_timestamp"})
        second = evaluate_patient(patient).model_dump(exclude={"evaluation_timestamp"})
        self.assertEqual(first, second)

    def test_custom_configurable_rule_thresholds(self) -> None:
        custom = TriageRuleConfig(moderate_warnings_for_high_priority=3)
        patient = _baseline_normal_patient(respiratory_rate=22.0, pulse=105.0)

        # Default config escalates 2 moderate warnings to HIGH.
        self.assertEqual(
            evaluate_patient(patient, config=DEFAULT_RULES).priority_indicator,
            PriorityIndicator.HIGH,
        )
        # Custom config requiring 3 moderate warnings keeps this at MEDIUM.
        self.assertEqual(
            evaluate_patient(patient, config=custom).priority_indicator,
            PriorityIndicator.MEDIUM,
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
