"""CareGuard AI transparent, deterministic demonstration triage engine."""

from .engine import evaluate_acvpu, evaluate_numeric_vital, evaluate_patient
from .rules import DEFAULT_RULES, DEMO_DISCLAIMER, NumericThresholdRule, TriageRuleConfig
from .schemas import (
    ACVPULevel,
    ParameterStatus,
    PatientTriageInput,
    PriorityIndicator,
    TriageEvaluationResponse,
    WarningIndicator,
    WarningSeverity,
)

__all__ = [
    "ACVPULevel",
    "DEFAULT_RULES",
    "DEMO_DISCLAIMER",
    "NumericThresholdRule",
    "ParameterStatus",
    "PatientTriageInput",
    "PriorityIndicator",
    "TriageEvaluationResponse",
    "TriageRuleConfig",
    "WarningIndicator",
    "WarningSeverity",
    "evaluate_acvpu",
    "evaluate_numeric_vital",
    "evaluate_patient",
]
