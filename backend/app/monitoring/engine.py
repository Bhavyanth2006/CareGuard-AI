"""Dynamic patient monitoring engine for CareGuard AI.

Evaluates each vital-reading snapshot strictly on its own supplied readings
using the existing deterministic `evaluate_patient()` function, and compares
warning states against an optional previous evaluation without carrying forward
old readings or inferring clinical deterioration/improvement trends.
"""

from __future__ import annotations

from ..triage import (
    DEFAULT_RULES,
    ParameterStatus,
    PatientTriageInput,
    TriageEvaluationResponse,
    TriageRuleConfig,
    WarningIndicator,
    evaluate_patient,
)
from ..triage.rules import VITAL_PARAMETER_LABELS
from .schemas import (
    MonitoringChangeSummary,
    MonitoringEvaluationResponse,
    PatientContext,
    VitalReadingSnapshot,
)


def _format_warning_item(warning: WarningIndicator) -> str:
    return f"{warning.label} ({warning.severity.value}: {warning.threshold_rule})"


def _build_missing_note(latest: TriageEvaluationResponse) -> str | None:
    missing_vitals = [
        VITAL_PARAMETER_LABELS[param]
        for param, status in latest.parameter_statuses.items()
        if status == ParameterStatus.UNKNOWN
    ]
    if not missing_vitals:
        return None
    joined = ", ".join(missing_vitals)
    return (
        f"Missing readings marked UNKNOWN (not carried forward or assumed normal): {joined}."
    )


def _build_change_summary(
    latest: TriageEvaluationResponse,
    previous: TriageEvaluationResponse | None,
) -> MonitoringChangeSummary:
    missing_note = _build_missing_note(latest)

    if previous is None:
        parts = [
            "Initial monitoring evaluation recorded (no previous evaluation provided for comparison).",
            f"Current demonstration priority is {latest.priority_indicator.value} with "
            f"{len(latest.triggered_warnings)} warning indicator(s) triggered.",
        ]
        if missing_note is not None:
            parts.append(missing_note)
        return MonitoringChangeSummary(
            has_previous_evaluation=False,
            previous_priority=None,
            current_priority=latest.priority_indicator,
            priority_changed=False,
            newly_triggered_warnings=[],
            warnings_no_longer_triggered=[],
            remaining_active_warnings=[],
            summary=" ".join(parts),
        )

    prev_by_param = {w.parameter: w for w in previous.triggered_warnings}
    curr_by_param = {w.parameter: w for w in latest.triggered_warnings}

    newly_triggered = [
        w for w in latest.triggered_warnings if w.parameter not in prev_by_param
    ]
    no_longer_triggered = [
        w for w in previous.triggered_warnings if w.parameter not in curr_by_param
    ]
    remaining_active = [
        w for w in latest.triggered_warnings if w.parameter in prev_by_param
    ]

    priority_changed = previous.priority_indicator != latest.priority_indicator

    parts = []
    if priority_changed:
        parts.append(
            f"Demonstration priority changed from {previous.priority_indicator.value} "
            f"to {latest.priority_indicator.value}."
        )
    else:
        parts.append(
            f"Demonstration priority unchanged at {latest.priority_indicator.value}."
        )

    if newly_triggered:
        items = "; ".join(_format_warning_item(w) for w in newly_triggered)
        parts.append(f"New warning detected: {items}.")

    if remaining_active:
        active_items: list[str] = []
        for w in remaining_active:
            prev_w = prev_by_param[w.parameter]
            if prev_w.severity != w.severity:
                active_items.append(
                    f"{w.label} (rule severity changed from {prev_w.severity.value} to {w.severity.value}: {w.threshold_rule})"
                )
            else:
                active_items.append(_format_warning_item(w))
        parts.append(f"Warning remains active: {'; '.join(active_items)}.")

    if no_longer_triggered:
        cleared_items: list[str] = []
        for w in no_longer_triggered:
            if latest.parameter_statuses.get(w.parameter) == ParameterStatus.UNKNOWN:
                cleared_items.append(
                    f"{w.label} (current reading is UNKNOWN, not assumed normal)"
                )
            else:
                cleared_items.append(w.label)
        parts.append(f"Warning no longer detected: {'; '.join(cleared_items)}.")

    if not newly_triggered and not remaining_active and not no_longer_triggered:
        parts.append("No warning indicators active in either evaluation.")

    if missing_note is not None:
        parts.append(missing_note)

    return MonitoringChangeSummary(
        has_previous_evaluation=True,
        previous_priority=previous.priority_indicator,
        current_priority=latest.priority_indicator,
        priority_changed=priority_changed,
        newly_triggered_warnings=newly_triggered,
        warnings_no_longer_triggered=no_longer_triggered,
        remaining_active_warnings=remaining_active,
        summary=" ".join(parts),
    )


def evaluate_monitoring_snapshot(
    patient_context: PatientContext,
    snapshot: VitalReadingSnapshot,
    previous_evaluation: TriageEvaluationResponse | None = None,
    config: TriageRuleConfig = DEFAULT_RULES,
) -> MonitoringEvaluationResponse:
    """Evaluate a new vital-reading snapshot and compare it to an optional prior evaluation.

    Only readings supplied in `snapshot` are passed to `evaluate_patient()`;
    missing readings remain UNKNOWN and are never carried forward from earlier data.
    """
    triage_input = PatientTriageInput(
        age=patient_context.age,
        chief_complaint=patient_context.chief_complaint,
        medical_history=patient_context.medical_history,
        respiratory_rate=snapshot.respiratory_rate,
        spo2=snapshot.spo2,
        systolic_bp=snapshot.systolic_bp,
        pulse=snapshot.pulse,
        acvpu=snapshot.acvpu,
        temperature=snapshot.temperature,
    )
    latest_evaluation = evaluate_patient(triage_input, config=config)
    change_summary = _build_change_summary(latest_evaluation, previous_evaluation)

    return MonitoringEvaluationResponse(
        snapshot_recorded_at=snapshot.recorded_at,
        latest_evaluation=latest_evaluation,
        change_summary=change_summary,
        disclaimer=latest_evaluation.disclaimer,
    )
