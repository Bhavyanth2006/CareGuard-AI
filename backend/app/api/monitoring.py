"""REST API routes exposing the dynamic patient monitoring engine."""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from ..monitoring import (
    MonitoringEvaluationResponse,
    PatientContext,
    VitalReadingSnapshot,
    evaluate_monitoring_snapshot,
)
from ..triage import TriageEvaluationResponse

router = APIRouter(prefix="/api/monitoring", tags=["Monitoring"])


class MonitoringEvaluateRequest(BaseModel):
    """Request payload for dynamic patient monitoring snapshot evaluation."""

    model_config = ConfigDict(extra="forbid")

    patient_context: PatientContext = Field(
        ...,
        description="Patient context preserved across monitoring snapshots.",
    )
    current_snapshot: VitalReadingSnapshot = Field(
        ...,
        description="Current vital-sign reading snapshot (missing values remain UNKNOWN).",
    )
    previous_evaluation: TriageEvaluationResponse | None = Field(
        default=None,
        description="Optional previous triage evaluation for comparison.",
    )


@router.post(
    "/evaluate",
    response_model=MonitoringEvaluationResponse,
    summary="Evaluate a dynamic patient monitoring snapshot (demo rules)",
    description=(
        "Evaluates a synthetic/demo patient vital-reading snapshot strictly on its own "
        "supplied readings using the existing monitoring engine, optionally comparing "
        "against a previous triage evaluation. Missing readings remain UNKNOWN and are "
        "never silently carried forward or assumed normal. Illustrative hackathon-demo "
        "logic only — NOT clinically validated."
    ),
)
def evaluate_monitoring(
    payload: MonitoringEvaluateRequest,
) -> MonitoringEvaluationResponse:
    """Delegate monitoring evaluation directly to the existing monitoring engine."""
    return evaluate_monitoring_snapshot(
        patient_context=payload.patient_context,
        snapshot=payload.current_snapshot,
        previous_evaluation=payload.previous_evaluation,
    )
