"""Adapter layer translating between `careguard_db` MongoDB documents and backend schemas.

Keeps database document conventions (`history`, full-word ACVPU labels, ISO strings,
and `store_monitoring_evaluation()` arguments) strictly decoupled from the existing
triage and monitoring engines. Never guesses unknown ACVPU values and never fills
in missing vital readings with defaults or zero.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime, timezone
from typing import Any

from .monitoring import MonitoringEvaluationResponse, PatientContext, VitalReadingSnapshot
from .triage import (
    DEMO_DISCLAIMER,
    ACVPULevel,
    ParameterStatus,
    PatientTriageInput,
    PriorityIndicator,
    TriageEvaluationResponse,
    evaluate_patient,
)
from .triage.rules import VITAL_PARAMETER_LABELS

ACVPU_WORD_TO_ENUM: dict[str, ACVPULevel] = {
    "ALERT": ACVPULevel.A,
    "CONFUSION": ACVPULevel.C,
    "VOICE": ACVPULevel.V,
    "PAIN": ACVPULevel.P,
    "UNRESPONSIVE": ACVPULevel.U,
}

_ACVPU_LOOKUP: dict[str, ACVPULevel] = {
    **ACVPU_WORD_TO_ENUM,
    **{level.value: level for level in ACVPULevel},
}


def map_acvpu_to_enum(value: str | ACVPULevel | None) -> ACVPULevel | None:
    """Convert a database ACVPU label or code into `ACVPULevel`.

    Missing values (`None` or blank string) remain `None`.
    Unknown non-empty values raise `ValueError` explicitly.
    """
    if value is None:
        return None
    if isinstance(value, ACVPULevel):
        return value
    if not isinstance(value, str):
        raise ValueError(f"Unknown ACVPU value: {value!r}")

    normalized = value.strip().upper()
    if not normalized:
        return None

    mapped = _ACVPU_LOOKUP.get(normalized)
    if mapped is None:
        raise ValueError(
            f"Unknown ACVPU value: {value!r}. Expected one of "
            "Alert/A, Confusion/C, Voice/V, Pain/P, or Unresponsive/U."
        )
    return mapped


def normalize_utc_timestamp(value: datetime | str | None) -> datetime | None:
    """Normalize a datetime or ISO-8601 string into a timezone-aware UTC datetime.

    Naive datetimes and naive ISO strings (such as CSV `arrival_time` values) are
    explicitly interpreted as UTC.
    """
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return None
        parsed = datetime.fromisoformat(stripped.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            return parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    raise TypeError(f"Unsupported timestamp value: {value!r}")


def format_utc_iso(value: datetime | str | None) -> str | None:
    """Return a normalized UTC ISO-8601 string (or None when missing)."""
    dt = normalize_utc_timestamp(value)
    return dt.isoformat() if dt is not None else None


def patient_doc_to_context(patient_doc: Mapping[str, Any]) -> PatientContext:
    """Convert a MongoDB `patients` document into a backend `PatientContext`."""
    history = (
        patient_doc.get("history")
        if "history" in patient_doc
        else patient_doc.get("medical_history")
    )
    return PatientContext(
        age=patient_doc.get("age"),
        chief_complaint=patient_doc.get("chief_complaint"),
        medical_history=history,
    )


def vital_doc_to_snapshot(
    vital_doc: Mapping[str, Any],
    *,
    recorded_at_override: datetime | str | None = None,
) -> VitalReadingSnapshot:
    """Convert a vital-readings dict or document into a `VitalReadingSnapshot`.

    Missing vital readings are preserved strictly as `None`.
    """
    raw_recorded_at = (
        recorded_at_override
        if recorded_at_override is not None
        else vital_doc.get("recorded_at")
    )
    normalized_ts = normalize_utc_timestamp(raw_recorded_at)

    kwargs: dict[str, Any] = {
        "respiratory_rate": vital_doc.get("respiratory_rate"),
        "spo2": vital_doc.get("spo2"),
        "systolic_bp": vital_doc.get("systolic_bp"),
        "pulse": vital_doc.get("pulse"),
        "acvpu": map_acvpu_to_enum(vital_doc.get("acvpu")),
        "temperature": vital_doc.get("temperature"),
    }
    if normalized_ts is not None:
        kwargs["recorded_at"] = normalized_ts
    return VitalReadingSnapshot(**kwargs)


def patient_doc_to_monitoring_inputs(
    patient_doc: Mapping[str, Any],
) -> tuple[PatientContext, VitalReadingSnapshot]:
    """Extract `(PatientContext, VitalReadingSnapshot)` from a `patients` document."""
    context = patient_doc_to_context(patient_doc)
    initial_vitals = patient_doc.get("initial_vitals") or {}
    snapshot = vital_doc_to_snapshot(
        initial_vitals,
        recorded_at_override=patient_doc.get("arrival_time"),
    )
    return context, snapshot


def patient_doc_to_triage_input(
    patient_doc: Mapping[str, Any],
    vital_doc: Mapping[str, Any] | None = None,
) -> PatientTriageInput:
    """Build a `PatientTriageInput` from a `patients` document and optional vital doc."""
    context = patient_doc_to_context(patient_doc)
    vitals = vital_doc if vital_doc is not None else (patient_doc.get("initial_vitals") or {})
    return PatientTriageInput(
        age=context.age,
        chief_complaint=context.chief_complaint,
        medical_history=context.medical_history,
        respiratory_rate=vitals.get("respiratory_rate"),
        spo2=vitals.get("spo2"),
        systolic_bp=vitals.get("systolic_bp"),
        pulse=vitals.get("pulse"),
        acvpu=map_acvpu_to_enum(vitals.get("acvpu")),
        temperature=vitals.get("temperature"),
    )


def monitoring_response_to_storage_kwargs(
    patient_id: str,
    response: MonitoringEvaluationResponse,
    vital_snapshot: Mapping[str, Any] | VitalReadingSnapshot | None = None,
) -> dict[str, Any]:
    """Map a `MonitoringEvaluationResponse` into kwargs for `store_monitoring_evaluation()`."""
    if not patient_id or not patient_id.strip():
        raise ValueError("patient_id is required")

    latest = response.latest_evaluation
    if isinstance(vital_snapshot, VitalReadingSnapshot):
        snapshot_dict = vital_snapshot.model_dump(mode="json")
    elif vital_snapshot is not None:
        snapshot_dict = dict(vital_snapshot)
    else:
        snapshot_dict = {}

    evaluation_reasons = [latest.explanation] + [
        warning.reason for warning in latest.triggered_warnings
    ]

    return {
        "patient_id": patient_id.strip(),
        "suggested_priority": latest.priority_indicator.value,
        "warning_indicators": [warning.parameter for warning in latest.triggered_warnings],
        "evaluation_reasons": evaluation_reasons,
        "vital_snapshot": snapshot_dict,
        "monitoring_changes": response.change_summary.model_dump(mode="json"),
        "evaluated_at": format_utc_iso(latest.evaluation_timestamp),
    }


def storage_eval_to_triage_response(
    patient_doc: Mapping[str, Any],
    eval_doc: Mapping[str, Any],
) -> TriageEvaluationResponse:
    """Reconstruct a `TriageEvaluationResponse` from a stored evaluation document.

    When `vital_snapshot` is present, deterministically re-evaluates it using the
    existing triage engine so warning details match the exact stored snapshot while
    preserving the original `evaluated_at` timestamp.
    """
    evaluated_dt = normalize_utc_timestamp(eval_doc.get("evaluated_at")) or datetime.now(
        timezone.utc
    )
    vital_snapshot = eval_doc.get("vital_snapshot")
    if isinstance(vital_snapshot, Mapping) and vital_snapshot:
        triage_input = patient_doc_to_triage_input(patient_doc, vital_snapshot)
        reconstructed = evaluate_patient(triage_input)
        return reconstructed.model_copy(update={"evaluation_timestamp": evaluated_dt})

    raw_priority = str(eval_doc.get("suggested_priority") or "").strip().upper()
    priority = (
        PriorityIndicator(raw_priority)
        if raw_priority in PriorityIndicator._value2member_map_
        else PriorityIndicator.INSUFFICIENT_DATA
    )
    reasons = eval_doc.get("evaluation_reasons") or []
    explanation = str(reasons[0]) if reasons else ""
    return TriageEvaluationResponse(
        priority_indicator=priority,
        triggered_warnings=[],
        parameter_statuses={
            param: ParameterStatus.UNKNOWN for param in VITAL_PARAMETER_LABELS
        },
        explanation=explanation,
        missing_information=[],
        evaluation_timestamp=evaluated_dt,
        disclaimer=DEMO_DISCLAIMER,
    )
