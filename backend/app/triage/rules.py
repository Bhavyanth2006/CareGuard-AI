"""Configurable illustrative demonstration rules for CareGuard AI.

IMPORTANT DISCLAIMER:
These thresholds are simplified hackathon demonstration logic created purely to
illustrate transparent, deterministic triage alerting. They are NOT clinically
validated, are NOT an approved medical protocol (such as full NEWS2 or ESI), and
must NOT be used for real patient care or as a replacement for professional
clinical triage.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .schemas import ACVPULevel, WarningSeverity

DEMO_DISCLAIMER = (
    "ILLUSTRATIVE HACKATHON DEMO ONLY: These rule thresholds are simplified "
    "demonstration logic and are NOT clinically validated or a replacement for "
    "professional medical triage or approved clinical protocols."
)


@dataclass(frozen=True)
class NumericThresholdRule:
    """Inclusive/exclusive boundary thresholds for a numeric vital sign.

    Evaluation order for an observed value:
    - If `low_high_risk` is set and value < `low_high_risk` -> HIGH warning.
    - Else if `low_moderate_risk` is set and value < `low_moderate_risk` -> MODERATE warning.
    - Else if `high_high_risk` is set and value > `high_high_risk` -> HIGH warning.
    - Else if `high_moderate_risk` is set and value > `high_moderate_risk` -> MODERATE warning.
    - Otherwise -> NORMAL_RANGE (within illustrative demo range).
    """

    parameter: str
    label: str
    unit: str
    low_high_risk: float | None = None
    low_moderate_risk: float | None = None
    high_moderate_risk: float | None = None
    high_high_risk: float | None = None


@dataclass(frozen=True)
class TriageRuleConfig:
    """Complete immutable rule configuration used by the demo triage engine."""

    respiratory_rate: NumericThresholdRule = field(
        default_factory=lambda: NumericThresholdRule(
            parameter="respiratory_rate",
            label="Respiratory rate",
            unit="breaths/min",
            low_high_risk=8.0,
            low_moderate_risk=12.0,
            high_moderate_risk=20.0,
            high_high_risk=25.0,
        )
    )
    spo2: NumericThresholdRule = field(
        default_factory=lambda: NumericThresholdRule(
            parameter="spo2",
            label="SpO2",
            unit="%",
            low_high_risk=92.0,
            low_moderate_risk=95.0,
            high_moderate_risk=None,
            high_high_risk=None,
        )
    )
    systolic_bp: NumericThresholdRule = field(
        default_factory=lambda: NumericThresholdRule(
            parameter="systolic_bp",
            label="Systolic BP",
            unit="mmHg",
            low_high_risk=90.0,
            low_moderate_risk=100.0,
            high_moderate_risk=160.0,
            high_high_risk=220.0,
        )
    )
    pulse: NumericThresholdRule = field(
        default_factory=lambda: NumericThresholdRule(
            parameter="pulse",
            label="Pulse",
            unit="bpm",
            low_high_risk=40.0,
            low_moderate_risk=50.0,
            high_moderate_risk=100.0,
            high_high_risk=130.0,
        )
    )
    temperature: NumericThresholdRule = field(
        default_factory=lambda: NumericThresholdRule(
            parameter="temperature",
            label="Temperature",
            unit="C",
            low_high_risk=35.0,
            low_moderate_risk=36.0,
            high_moderate_risk=38.0,
            high_high_risk=39.5,
        )
    )
    acvpu_warnings: dict[ACVPULevel, tuple[WarningSeverity, str]] = field(
        default_factory=lambda: {
            ACVPULevel.C: (WarningSeverity.HIGH, "New confusion reported"),
            ACVPULevel.V: (WarningSeverity.HIGH, "Responds only to voice"),
            ACVPULevel.P: (WarningSeverity.HIGH, "Responds only to pain"),
            ACVPULevel.U: (WarningSeverity.HIGH, "Unresponsive"),
        }
    )
    moderate_warnings_for_high_priority: int = 2
    disclaimer: str = DEMO_DISCLAIMER


DEFAULT_RULES = TriageRuleConfig()

VITAL_PARAMETER_LABELS: dict[str, str] = {
    "respiratory_rate": "Respiratory rate",
    "spo2": "SpO2",
    "systolic_bp": "Systolic BP",
    "pulse": "Pulse",
    "acvpu": "ACVPU",
    "temperature": "Temperature",
}

CONTEXT_FIELD_LABELS: dict[str, str] = {
    "age": "Age",
    "chief_complaint": "Chief complaint",
    "medical_history": "Medical history",
}
