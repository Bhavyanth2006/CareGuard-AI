"""Deterministic rule-based demonstration triage engine for CareGuard AI.

Evaluates each vital-sign reading independently against configurable,
illustrative demonstration thresholds. Missing readings are always marked as
UNKNOWN and are never treated as normal. No external AI model is used here.
"""

from __future__ import annotations

from datetime import datetime, timezone

from .rules import (
    CONTEXT_FIELD_LABELS,
    DEFAULT_RULES,
    VITAL_PARAMETER_LABELS,
    NumericThresholdRule,
    TriageRuleConfig,
)
from .schemas import (
    ACVPULevel,
    ParameterStatus,
    PatientTriageInput,
    PriorityIndicator,
    TriageEvaluationResponse,
    WarningIndicator,
    WarningSeverity,
)


def _format_value_with_unit(value: float, unit: str) -> str:
    if unit == "%":
        return f"{value}%"
    if unit == "C":
        return f"{value} C"
    return f"{value} {unit}"


def evaluate_numeric_vital(
    value: float | None,
    rule: NumericThresholdRule,
) -> tuple[ParameterStatus, WarningIndicator | None]:
    """Evaluate a single numeric vital sign against its configured threshold rule."""
    if value is None:
        return ParameterStatus.UNKNOWN, None

    formatted_val = _format_value_with_unit(value, rule.unit)

    if rule.low_high_risk is not None and value < rule.low_high_risk:
        limit = _format_value_with_unit(rule.low_high_risk, rule.unit)
        return (
            ParameterStatus.WARNING,
            WarningIndicator(
                parameter=rule.parameter,
                label=rule.label,
                value=value,
                severity=WarningSeverity.HIGH,
                threshold_rule=f"< {limit}",
                reason=f"{rule.label} ({formatted_val}) is below the high-risk demo threshold ({limit}).",
            ),
        )

    if rule.low_moderate_risk is not None and value < rule.low_moderate_risk:
        limit = _format_value_with_unit(rule.low_moderate_risk, rule.unit)
        return (
            ParameterStatus.WARNING,
            WarningIndicator(
                parameter=rule.parameter,
                label=rule.label,
                value=value,
                severity=WarningSeverity.MODERATE,
                threshold_rule=f"< {limit}",
                reason=f"{rule.label} ({formatted_val}) is below the moderate-risk demo threshold ({limit}).",
            ),
        )

    if rule.high_high_risk is not None and value > rule.high_high_risk:
        limit = _format_value_with_unit(rule.high_high_risk, rule.unit)
        return (
            ParameterStatus.WARNING,
            WarningIndicator(
                parameter=rule.parameter,
                label=rule.label,
                value=value,
                severity=WarningSeverity.HIGH,
                threshold_rule=f"> {limit}",
                reason=f"{rule.label} ({formatted_val}) is above the high-risk demo threshold ({limit}).",
            ),
        )

    if rule.high_moderate_risk is not None and value > rule.high_moderate_risk:
        limit = _format_value_with_unit(rule.high_moderate_risk, rule.unit)
        return (
            ParameterStatus.WARNING,
            WarningIndicator(
                parameter=rule.parameter,
                label=rule.label,
                value=value,
                severity=WarningSeverity.MODERATE,
                threshold_rule=f"> {limit}",
                reason=f"{rule.label} ({formatted_val}) is above the moderate-risk demo threshold ({limit}).",
            ),
        )

    return ParameterStatus.NORMAL_RANGE, None


def evaluate_acvpu(
    value: ACVPULevel | None,
    config: TriageRuleConfig = DEFAULT_RULES,
) -> tuple[ParameterStatus, WarningIndicator | None]:
    """Evaluate ACVPU consciousness level against the configured demo rules."""
    if value is None:
        return ParameterStatus.UNKNOWN, None

    warning_spec = config.acvpu_warnings.get(value)
    if warning_spec is not None:
        severity, detail = warning_spec
        return (
            ParameterStatus.WARNING,
            WarningIndicator(
                parameter="acvpu",
                label="ACVPU",
                value=value.value,
                severity=severity,
                threshold_rule="!= A",
                reason=f"ACVPU is {value.value}: {detail} (demo rule flags any non-Alert level).",
            ),
        )

    return ParameterStatus.NORMAL_RANGE, None


def _determine_priority(
    warnings: list[WarningIndicator],
    missing_vital_names: list[str],
    config: TriageRuleConfig,
) -> PriorityIndicator:
    high_count = sum(1 for w in warnings if w.severity == WarningSeverity.HIGH)
    moderate_count = sum(1 for w in warnings if w.severity == WarningSeverity.MODERATE)

    if high_count > 0:
        return PriorityIndicator.HIGH
    if moderate_count >= config.moderate_warnings_for_high_priority:
        return PriorityIndicator.HIGH
    if moderate_count >= 1:
        return PriorityIndicator.MEDIUM
    if missing_vital_names:
        return PriorityIndicator.INSUFFICIENT_DATA
    return PriorityIndicator.LOW


def _build_explanation(
    priority: PriorityIndicator,
    warnings: list[WarningIndicator],
    missing_vital_names: list[str],
    config: TriageRuleConfig,
) -> str:
    high_count = sum(1 for w in warnings if w.severity == WarningSeverity.HIGH)
    moderate_count = sum(1 for w in warnings if w.severity == WarningSeverity.MODERATE)

    parts: list[str] = []
    if priority == PriorityIndicator.HIGH:
        if high_count > 0:
            parts.append(
                f"Assigned HIGH demonstration priority because {high_count} high-severity "
                f"warning indicator(s) and {moderate_count} moderate-severity warning indicator(s) "
                "were triggered."
            )
        else:
            parts.append(
                f"Assigned HIGH demonstration priority because {moderate_count} moderate-severity "
                f"warning indicators were triggered (threshold: {config.moderate_warnings_for_high_priority})."
            )
    elif priority == PriorityIndicator.MEDIUM:
        parts.append(
            f"Assigned MEDIUM demonstration priority because {moderate_count} moderate-severity "
            "warning indicator was triggered."
        )
    elif priority == PriorityIndicator.INSUFFICIENT_DATA:
        parts.append(
            "Assigned INSUFFICIENT_DATA demonstration priority because no warnings were triggered "
            "on observed readings, but one or more vital readings are UNKNOWN."
        )
    else:
        parts.append(
            "Assigned LOW demonstration priority because all 6 vital readings were provided and "
            "fell within illustrative demonstration ranges."
        )

    if warnings:
        summary = "; ".join(f"{w.label} ({w.severity.value}: {w.threshold_rule})" for w in warnings)
        parts.append(f"Triggered warnings: {summary}.")

    if missing_vital_names:
        missing_labels = ", ".join(VITAL_PARAMETER_LABELS[name] for name in missing_vital_names)
        parts.append(
            f"Missing vital readings marked UNKNOWN (not assumed normal): {missing_labels}."
        )

    return " ".join(parts)


def evaluate_patient(
    patient: PatientTriageInput,
    config: TriageRuleConfig = DEFAULT_RULES,
) -> TriageEvaluationResponse:
    """Evaluate a patient input payload deterministically against demo rules."""
    ordered_checks: list[tuple[str, float | None, NumericThresholdRule]] = [
        ("respiratory_rate", patient.respiratory_rate, config.respiratory_rate),
        ("spo2", patient.spo2, config.spo2),
        ("systolic_bp", patient.systolic_bp, config.systolic_bp),
        ("pulse", patient.pulse, config.pulse),
    ]

    parameter_statuses: dict[str, ParameterStatus] = {}
    triggered_warnings: list[WarningIndicator] = []
    missing_vital_names: list[str] = []
    missing_information: list[str] = []

    def _record_numeric(param_name: str, value: float | None, rule: NumericThresholdRule) -> None:
        status, warning = evaluate_numeric_vital(value, rule)
        parameter_statuses[param_name] = status
        if warning is not None:
            triggered_warnings.append(warning)
        if status == ParameterStatus.UNKNOWN:
            missing_vital_names.append(param_name)
            missing_information.append(f"{rule.label} ({param_name}): UNKNOWN")

    for param_name, value, rule in ordered_checks:
        _record_numeric(param_name, value, rule)

    acvpu_status, acvpu_warning = evaluate_acvpu(patient.acvpu, config=config)
    parameter_statuses["acvpu"] = acvpu_status
    if acvpu_warning is not None:
        triggered_warnings.append(acvpu_warning)
    if acvpu_status == ParameterStatus.UNKNOWN:
        missing_vital_names.append("acvpu")
        missing_information.append("ACVPU (acvpu): UNKNOWN")

    _record_numeric("temperature", patient.temperature, config.temperature)

    for field_name, label in CONTEXT_FIELD_LABELS.items():
        if getattr(patient, field_name) is None:
            missing_information.append(f"{label} ({field_name}): UNKNOWN")

    priority = _determine_priority(triggered_warnings, missing_vital_names, config)
    explanation = _build_explanation(priority, triggered_warnings, missing_vital_names, config)

    return TriageEvaluationResponse(
        priority_indicator=priority,
        triggered_warnings=triggered_warnings,
        parameter_statuses=parameter_statuses,
        explanation=explanation,
        missing_information=missing_information,
        evaluation_timestamp=datetime.now(timezone.utc),
        disclaimer=config.disclaimer,
    )
