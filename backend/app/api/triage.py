"""REST API routes exposing the deterministic demonstration triage engine."""

from fastapi import APIRouter

from ..triage import PatientTriageInput, TriageEvaluationResponse, evaluate_patient

router = APIRouter(prefix="/api/triage", tags=["Triage"])


@router.post(
    "/evaluate",
    response_model=TriageEvaluationResponse,
    summary="Evaluate patient triage priority (demo rules)",
    description=(
        "Evaluates synthetic/demo patient input using the transparent, deterministic "
        "demonstration triage rules. Missing vital readings are flagged as UNKNOWN and "
        "never assumed normal. This endpoint uses illustrative hackathon-demo logic only "
        "and is NOT clinically validated."
    ),
)
def evaluate_triage(patient: PatientTriageInput) -> TriageEvaluationResponse:
    """Delegate triage evaluation directly to the existing triage engine."""
    return evaluate_patient(patient)
