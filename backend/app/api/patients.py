"""Patient management REST API routes for CareGuard AI.

Uses the storage dependency (`app.storage.get_store`) so routes stay decoupled
from the underlying store (in-memory demo store now, MongoDB Atlas later).
Reuses `evaluate_monitoring_snapshot()` / `evaluate_patient()` and `db_adapter`
without duplicating triage rules.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..db_adapter import (
    format_utc_iso,
    map_acvpu_to_enum,
    monitoring_response_to_storage_kwargs,
    normalize_utc_timestamp,
    patient_doc_to_context,
    patient_doc_to_monitoring_inputs,
    storage_eval_to_triage_response,
)
from ..errors import EvaluationNotAvailableError, PatientNotFoundError
from ..monitoring import (
    MonitoringChangeSummary,
    VitalReadingSnapshot,
    evaluate_monitoring_snapshot,
)
from ..services import (
    ExplanationResult,
    PatientQuestionResponse,
    answer_patient_question,
    generate_ai_explanation,
)
from ..storage import CareGuardStore, get_store
from ..triage import ACVPULevel, DEMO_DISCLAIMER, TriageEvaluationResponse

router = APIRouter(prefix="/api/patients", tags=["Patients"])

_PRIORITY_RANK: dict[str | None, int] = {
    "HIGH": 0,
    "MEDIUM": 1,
    "INSUFFICIENT_DATA": 2,
    "LOW": 3,
    None: 4,
}


def _generate_patient_id(store: CareGuardStore) -> str:
    """Generate a unique synthetic patient identifier (e.g. `P-1A2B3C4D`)."""
    for _ in range(10):
        candidate = f"P-{uuid.uuid4().hex[:8].upper()}"
        if store.get_patient_by_id(candidate) is None:
            return candidate
    return f"P-{uuid.uuid4().hex.upper()}"


class PatientVitalsInput(BaseModel):
    """Optional initial vital-sign snapshot supplied during patient registration."""

    model_config = ConfigDict(extra="forbid")

    respiratory_rate: float | None = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    spo2: float | None = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    systolic_bp: float | None = Field(default=None, ge=20, le=350, allow_inf_nan=False)
    pulse: float | None = Field(default=None, ge=0, le=300, allow_inf_nan=False)
    acvpu: ACVPULevel | None = Field(default=None)
    temperature: float | None = Field(default=None, ge=20.0, le=46.0, allow_inf_nan=False)

    @field_validator("acvpu", mode="before")
    @classmethod
    def _normalize_acvpu(cls, value: object) -> object:
        if isinstance(value, (str, ACVPULevel)) or value is None:
            return map_acvpu_to_enum(value)
        return value


class PatientCreateRequest(BaseModel):
    """Request payload for registering a new synthetic/demo patient."""

    model_config = ConfigDict(extra="forbid")

    patient_id: str | None = Field(default=None, min_length=1, max_length=64)
    age: int | None = Field(default=None, ge=0, le=130)
    sex: str | None = Field(default=None, max_length=32)
    chief_complaint: str | None = Field(default=None, max_length=500)
    medical_history: str | None = Field(default=None, max_length=1000)
    arrival_time: datetime | None = Field(default=None)
    initial_vitals: PatientVitalsInput | None = Field(default=None)
    on_oxygen: bool | None = Field(default=None)
    source_metadata: dict[str, Any] = Field(default_factory=dict)

    @field_validator("patient_id", "sex", "chief_complaint", "medical_history", mode="before")
    @classmethod
    def _strip_optional_text(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value


class PatientUpdateRequest(BaseModel):
    """Permitted mutable patient fields.

    Protected fields (`patient_id`, `_id`, `source_metadata`, `created_at`) are
    rejected with HTTP 422 because `extra="forbid"` is enforced.
    """

    model_config = ConfigDict(extra="forbid")

    age: int | None = Field(default=None, ge=0, le=130)
    sex: str | None = Field(default=None, max_length=32)
    chief_complaint: str | None = Field(default=None, max_length=500)
    medical_history: str | None = Field(default=None, max_length=1000)
    arrival_time: datetime | None = Field(default=None)

    @field_validator("sex", "chief_complaint", "medical_history", mode="before")
    @classmethod
    def _strip_optional_text(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value


class PatientResponse(BaseModel):
    """Frontend-friendly patient representation with optional latest evaluation."""

    patient_id: str
    age: int | None = None
    sex: str | None = None
    chief_complaint: str | None = None
    medical_history: str | None = None
    arrival_time: str | None = None
    initial_vitals: dict[str, Any] = Field(default_factory=dict)
    source_metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: str | None = None
    updated_at: str | None = None
    latest_evaluation: dict[str, Any] | None = None
    suggested_priority: str | None = None
    disclaimer: str = DEMO_DISCLAIMER


class PatientListResponse(BaseModel):
    """Paginated patient listing response."""

    items: list[PatientResponse]
    total: int
    count: int
    limit: int
    offset: int
    disclaimer: str = DEMO_DISCLAIMER


class PatientReadingSubmissionResponse(BaseModel):
    """Response returned after appending a vital reading and evaluating it."""

    patient_id: str
    recorded_at: datetime
    latest_evaluation: TriageEvaluationResponse
    change_summary: MonitoringChangeSummary
    disclaimer: str = DEMO_DISCLAIMER


class VitalReadingHistoryResponse(BaseModel):
    """Paginated chronological vital reading history for a patient."""

    patient_id: str
    items: list[dict[str, Any]]
    total: int
    count: int
    limit: int
    offset: int
    disclaimer: str = DEMO_DISCLAIMER


class EvaluationHistoryResponse(BaseModel):
    """Paginated chronological monitoring evaluation history for a patient."""

    patient_id: str
    items: list[dict[str, Any]]
    total: int
    count: int
    limit: int
    offset: int
    disclaimer: str = DEMO_DISCLAIMER


class PatientExplanationResponse(BaseModel):
    """Response pairing a plain-language explanation with the immutable evaluation."""

    patient_id: str
    suggested_priority: str
    warning_indicators: list[str]
    evaluation: TriageEvaluationResponse
    monitoring_changes: dict[str, Any] | None = None
    explanation: ExplanationResult
    disclaimer: str = DEMO_DISCLAIMER


class PatientQuestionRequest(BaseModel):
    """Validated staff question payload for grounded patient-specific Q&A."""

    model_config = ConfigDict(extra="forbid")

    question: str = Field(..., max_length=1000)

    @field_validator("question", mode="before")
    @classmethod
    def _strip_and_require_question(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                raise ValueError("question must not be empty")
            return stripped
        return value


def _serialize_patient(
    patient_doc: dict[str, Any],
    latest_evaluation: dict[str, Any] | None,
) -> PatientResponse:
    history = (
        patient_doc.get("history")
        if "history" in patient_doc
        else patient_doc.get("medical_history")
    )
    suggested_priority = (
        latest_evaluation.get("suggested_priority")
        if latest_evaluation is not None
        else None
    )
    return PatientResponse(
        patient_id=patient_doc["patient_id"],
        age=patient_doc.get("age"),
        sex=patient_doc.get("sex"),
        chief_complaint=patient_doc.get("chief_complaint") or None,
        medical_history=history,
        arrival_time=format_utc_iso(patient_doc.get("arrival_time")),
        initial_vitals=dict(patient_doc.get("initial_vitals") or {}),
        source_metadata=dict(patient_doc.get("source_metadata") or {}),
        created_at=format_utc_iso(patient_doc.get("created_at")),
        updated_at=format_utc_iso(patient_doc.get("updated_at")),
        latest_evaluation=latest_evaluation,
        suggested_priority=suggested_priority,
    )


def _get_latest_evaluation(store: CareGuardStore, patient_id: str) -> dict[str, Any] | None:
    history = store.get_monitoring_history(patient_id, newest_first=True, limit=1)
    return history[0] if history else None


@router.post(
    "",
    response_model=PatientResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new patient",
)
def create_patient(
    payload: PatientCreateRequest,
    store: CareGuardStore = Depends(get_store),
) -> PatientResponse:
    """Register a new synthetic/demo patient and optionally evaluate initial vitals."""
    patient_id = payload.patient_id or _generate_patient_id(store)
    arrival_iso = format_utc_iso(payload.arrival_time or datetime.now(timezone.utc))

    source_metadata = dict(payload.source_metadata)
    source_metadata.setdefault("source_file", "api_registration")
    if payload.on_oxygen is not None:
        source_metadata["on_oxygen"] = payload.on_oxygen

    initial_vitals_dict: dict[str, Any] = {
        "respiratory_rate": None,
        "spo2": None,
        "systolic_bp": None,
        "pulse": None,
        "acvpu": None,
        "temperature": None,
    }
    if payload.initial_vitals is not None:
        initial_vitals_dict = payload.initial_vitals.model_dump(mode="json")

    patient_doc: dict[str, Any] = {
        "patient_id": patient_id,
        "age": payload.age,
        "sex": payload.sex,
        "chief_complaint": payload.chief_complaint or "",
        "history": payload.medical_history,
        "arrival_time": arrival_iso,
        "initial_vitals": initial_vitals_dict,
        "source_metadata": source_metadata,
    }

    created = store.insert_patient(patient_doc)

    latest_eval: dict[str, Any] | None = None
    if payload.initial_vitals is not None:
        extra = {"source": "api_registration"}
        if payload.on_oxygen is not None:
            extra["on_oxygen"] = payload.on_oxygen
        store.insert_vital_reading(
            patient_id=patient_id,
            respiratory_rate=initial_vitals_dict["respiratory_rate"],
            spo2=initial_vitals_dict["spo2"],
            systolic_bp=initial_vitals_dict["systolic_bp"],
            pulse=initial_vitals_dict["pulse"],
            acvpu=initial_vitals_dict["acvpu"],
            temperature=initial_vitals_dict["temperature"],
            recorded_at=arrival_iso,
            extra=extra,
        )
        context, snapshot = patient_doc_to_monitoring_inputs(created)
        mon_response = evaluate_monitoring_snapshot(context, snapshot)
        storage_kwargs = monitoring_response_to_storage_kwargs(
            patient_id=patient_id,
            response=mon_response,
            vital_snapshot=snapshot,
        )
        latest_eval = store.store_monitoring_evaluation(**storage_kwargs)

    return _serialize_patient(created, latest_eval)


@router.get(
    "",
    response_model=PatientListResponse,
    summary="List patients with optional filtering, sorting, and pagination",
)
def list_patients(
    priority: str | None = Query(
        default=None,
        description="Optional filter: HIGH, MEDIUM, LOW, INSUFFICIENT_DATA, or UNEVALUATED.",
    ),
    search: str | None = Query(
        default=None,
        description="Case-insensitive search by patient_id, synthetic name, or chief complaint.",
    ),
    sort_by: Literal["arrival_time", "patient_id", "priority"] = Query(
        default="arrival_time",
    ),
    order: Literal["asc", "desc"] = Query(default="asc"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    store: CareGuardStore = Depends(get_store),
) -> PatientListResponse:
    """Return patients without fabricating triage evaluations for unevaluated records."""
    docs = store.get_all_patients(limit=10_000)
    serialized = [
        _serialize_patient(doc, _get_latest_evaluation(store, doc["patient_id"]))
        for doc in docs
    ]

    if priority is not None:
        target = priority.strip().upper()
        if target == "UNEVALUATED":
            serialized = [p for p in serialized if p.suggested_priority is None]
        else:
            serialized = [
                p
                for p in serialized
                if (p.suggested_priority or "").upper() == target
            ]

    if search is not None and search.strip():
        needle = search.strip().lower()
        serialized = [
            p
            for p in serialized
            if needle in p.patient_id.lower()
            or needle in str(p.source_metadata.get("full_name_synthetic") or "").lower()
            or needle in (p.chief_complaint or "").lower()
        ]

    reverse = order == "desc"
    if sort_by == "patient_id":
        serialized.sort(key=lambda p: p.patient_id, reverse=reverse)
    elif sort_by == "priority":
        serialized.sort(
            key=lambda p: (
                _PRIORITY_RANK.get(p.suggested_priority, 4),
                normalize_utc_timestamp(p.arrival_time)
                or datetime.min.replace(tzinfo=timezone.utc),
                p.patient_id,
            ),
            reverse=reverse,
        )
    else:
        serialized.sort(
            key=lambda p: (
                normalize_utc_timestamp(p.arrival_time)
                or datetime.min.replace(tzinfo=timezone.utc),
                p.patient_id,
            ),
            reverse=reverse,
        )

    total = len(serialized)
    page = serialized[offset : offset + limit]
    return PatientListResponse(
        items=page,
        total=total,
        count=len(page),
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{patient_id}",
    response_model=PatientResponse,
    summary="Retrieve a single patient and latest stored evaluation",
)
def get_patient(
    patient_id: str,
    store: CareGuardStore = Depends(get_store),
) -> PatientResponse:
    """Return patient details and latest evaluation (null if unevaluated)."""
    doc = store.get_patient_by_id(patient_id)
    if doc is None:
        raise PatientNotFoundError(f"Patient {patient_id} not found.")
    latest_eval = _get_latest_evaluation(store, patient_id)
    return _serialize_patient(doc, latest_eval)


@router.patch(
    "/{patient_id}",
    response_model=PatientResponse,
    summary="Update permitted patient fields",
)
def update_patient(
    patient_id: str,
    payload: PatientUpdateRequest,
    store: CareGuardStore = Depends(get_store),
) -> PatientResponse:
    """Update allowed fields while keeping protected fields immutable."""
    provided = payload.model_dump(exclude_unset=True)
    updates: dict[str, Any] = {}
    if "age" in provided:
        updates["age"] = provided["age"]
    if "sex" in provided:
        updates["sex"] = provided["sex"]
    if "chief_complaint" in provided:
        updates["chief_complaint"] = provided["chief_complaint"] or ""
    if "medical_history" in provided:
        updates["history"] = provided["medical_history"]
    if "arrival_time" in provided and provided["arrival_time"] is not None:
        updates["arrival_time"] = format_utc_iso(provided["arrival_time"])

    updated = store.update_patient(patient_id, updates)
    if updated is None:
        raise PatientNotFoundError(f"Patient {patient_id} not found.")
    latest_eval = _get_latest_evaluation(store, patient_id)
    return _serialize_patient(updated, latest_eval)


@router.post(
    "/{patient_id}/readings",
    response_model=PatientReadingSubmissionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Append a vital-sign reading snapshot and evaluate monitoring state",
)
def submit_patient_reading(
    patient_id: str,
    snapshot: VitalReadingSnapshot,
    store: CareGuardStore = Depends(get_store),
) -> PatientReadingSubmissionResponse:
    """Persist a new vital snapshot, compare with the latest evaluation, and store results."""
    patient_doc = store.get_patient_by_id(patient_id)
    if patient_doc is None:
        raise PatientNotFoundError(f"Patient {patient_id} not found.")

    recorded_dt = normalize_utc_timestamp(snapshot.recorded_at) or datetime.now(timezone.utc)
    recorded_iso = recorded_dt.isoformat()
    normalized_snapshot = snapshot.model_copy(update={"recorded_at": recorded_dt})

    prev_eval_doc = _get_latest_evaluation(store, patient_id)
    previous_evaluation = (
        storage_eval_to_triage_response(patient_doc, prev_eval_doc)
        if prev_eval_doc is not None
        else None
    )

    store.insert_vital_reading(
        patient_id=patient_id,
        respiratory_rate=normalized_snapshot.respiratory_rate,
        spo2=normalized_snapshot.spo2,
        systolic_bp=normalized_snapshot.systolic_bp,
        pulse=normalized_snapshot.pulse,
        acvpu=(
            normalized_snapshot.acvpu.value
            if normalized_snapshot.acvpu is not None
            else None
        ),
        temperature=normalized_snapshot.temperature,
        recorded_at=recorded_iso,
        extra={"source": "api_monitoring"},
    )

    context = patient_doc_to_context(patient_doc)
    mon_response = evaluate_monitoring_snapshot(
        patient_context=context,
        snapshot=normalized_snapshot,
        previous_evaluation=previous_evaluation,
    )

    storage_kwargs = monitoring_response_to_storage_kwargs(
        patient_id=patient_id,
        response=mon_response,
        vital_snapshot=normalized_snapshot,
    )
    store.store_monitoring_evaluation(**storage_kwargs)

    return PatientReadingSubmissionResponse(
        patient_id=patient_id,
        recorded_at=recorded_dt,
        latest_evaluation=mon_response.latest_evaluation,
        change_summary=mon_response.change_summary,
        disclaimer=mon_response.disclaimer,
    )


@router.get(
    "/{patient_id}/readings",
    response_model=VitalReadingHistoryResponse,
    summary="Get chronological vital-sign reading history for a patient",
)
def get_patient_readings(
    patient_id: str,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    store: CareGuardStore = Depends(get_store),
) -> VitalReadingHistoryResponse:
    """Return a patient's vital reading history sorted oldest first."""
    if store.get_patient_by_id(patient_id) is None:
        raise PatientNotFoundError(f"Patient {patient_id} not found.")

    all_readings = store.get_vital_reading_history(
        patient_id,
        newest_first=False,
        limit=10_000,
    )
    total = len(all_readings)
    page = all_readings[offset : offset + limit]
    return VitalReadingHistoryResponse(
        patient_id=patient_id,
        items=page,
        total=total,
        count=len(page),
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{patient_id}/evaluations",
    response_model=EvaluationHistoryResponse,
    summary="Get chronological monitoring evaluation history for a patient",
)
def get_patient_evaluations(
    patient_id: str,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    store: CareGuardStore = Depends(get_store),
) -> EvaluationHistoryResponse:
    """Return a patient's historical monitoring evaluations sorted oldest first."""
    if store.get_patient_by_id(patient_id) is None:
        raise PatientNotFoundError(f"Patient {patient_id} not found.")

    all_evaluations = store.get_monitoring_history(
        patient_id,
        newest_first=False,
        limit=10_000,
    )
    total = len(all_evaluations)
    page = all_evaluations[offset : offset + limit]
    return EvaluationHistoryResponse(
        patient_id=patient_id,
        items=page,
        total=total,
        count=len(page),
        limit=limit,
        offset=offset,
    )


@router.post(
    "/{patient_id}/explain",
    response_model=PatientExplanationResponse,
    summary="Generate a plain-language AI explanation of the latest evaluation",
)
def explain_patient_evaluation(
    patient_id: str,
    store: CareGuardStore = Depends(get_store),
) -> PatientExplanationResponse:
    """Explain the latest stored evaluation without modifying priority, warnings, or history."""
    patient_doc = store.get_patient_by_id(patient_id)
    if patient_doc is None:
        raise PatientNotFoundError(f"Patient {patient_id} not found.")

    eval_history = store.get_monitoring_history(
        patient_id,
        newest_first=False,
        limit=100,
    )
    if not eval_history:
        raise EvaluationNotAvailableError(
            f"No triage or monitoring evaluation exists for patient {patient_id} yet."
        )

    reading_history = store.get_vital_reading_history(
        patient_id,
        newest_first=False,
        limit=100,
    )

    latest_eval_doc = eval_history[-1]
    previous_eval_doc = eval_history[-2] if len(eval_history) >= 2 else None
    evaluation = storage_eval_to_triage_response(patient_doc, latest_eval_doc)
    previous_evaluation = (
        storage_eval_to_triage_response(patient_doc, previous_eval_doc)
        if previous_eval_doc is not None
        else None
    )
    context = patient_doc_to_context(patient_doc)
    monitoring_changes = latest_eval_doc.get("monitoring_changes")

    # Pass copies so the explanation layer can never mutate the returned evaluation.
    explanation_result = generate_ai_explanation(
        patient_context=context.model_copy(deep=True),
        evaluation=evaluation.model_copy(deep=True),
        change_summary=(
            dict(monitoring_changes) if isinstance(monitoring_changes, dict) else None
        ),
        previous_evaluation=(
            previous_evaluation.model_copy(deep=True)
            if previous_evaluation is not None
            else None
        ),
        reading_history=reading_history,
        evaluation_history=eval_history,
    )

    return PatientExplanationResponse(
        patient_id=patient_id,
        suggested_priority=str(latest_eval_doc["suggested_priority"]),
        warning_indicators=list(latest_eval_doc.get("warning_indicators") or []),
        evaluation=evaluation,
        monitoring_changes=monitoring_changes,
        explanation=explanation_result,
    )


@router.post(
    "/{patient_id}/ask",
    response_model=PatientQuestionResponse,
    summary="Ask a question grounded strictly in a patient's supplied record",
)
def ask_patient_question(
    patient_id: str,
    payload: PatientQuestionRequest,
    store: CareGuardStore = Depends(get_store),
) -> PatientQuestionResponse:
    """Answer a staff question via Gemini without modifying patient data or priorities."""
    patient_doc = store.get_patient_by_id(patient_id)
    if patient_doc is None:
        raise PatientNotFoundError(f"Patient {patient_id} not found.")

    eval_history = store.get_monitoring_history(
        patient_id,
        newest_first=False,
        limit=100,
    )
    if not eval_history:
        raise EvaluationNotAvailableError(
            f"No triage or monitoring evaluation exists for patient {patient_id} yet."
        )

    reading_history = store.get_vital_reading_history(
        patient_id,
        newest_first=False,
        limit=100,
    )
    latest_eval_doc = eval_history[-1]
    evaluation = storage_eval_to_triage_response(patient_doc, latest_eval_doc)
    context = patient_doc_to_context(patient_doc)
    monitoring_changes = latest_eval_doc.get("monitoring_changes")

    return answer_patient_question(
        question=payload.question,
        patient_context=context.model_copy(deep=True),
        evaluation=evaluation.model_copy(deep=True),
        change_summary=(
            dict(monitoring_changes) if isinstance(monitoring_changes, dict) else None
        ),
        reading_history=reading_history,
        evaluation_history=eval_history,
    )
