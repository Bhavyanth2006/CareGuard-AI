"""Pydantic schemas for the CareGuard AI dynamic patient monitoring engine.

NOTE: Reuses the existing triage schemas and enums without duplicating rules.
Supports illustrative hackathon-demo logic only — not clinically validated.
"""

from __future__ import annotations

from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..triage.schemas import (
    ACVPULevel,
    PriorityIndicator,
    TriageEvaluationResponse,
    WarningIndicator,
)


def utc_now() -> datetime:
    """Return the current timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


class PatientContext(BaseModel):
    """Non-vital patient context preserved across monitoring snapshots."""

    model_config = ConfigDict(extra="forbid")

    age: int | None = Field(
        default=None,
        ge=0,
        le=130,
        description="Patient age in years.",
    )
    chief_complaint: str | None = Field(
        default=None,
        max_length=500,
        description="Brief presenting complaint text.",
    )
    medical_history: str | None = Field(
        default=None,
        max_length=1000,
        description="Relevant medical history summary.",
    )

    @field_validator("chief_complaint", "medical_history", mode="before")
    @classmethod
    def normalize_optional_text(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value


class VitalReadingSnapshot(BaseModel):
    """Single timestamped vital-sign snapshot for monitoring evaluation.

    Missing readings remain None (evaluated as UNKNOWN) and are never silently
    carried forward from earlier snapshots or assumed normal.
    """

    model_config = ConfigDict(extra="forbid")

    respiratory_rate: float | None = Field(
        default=None,
        ge=0,
        le=100,
        allow_inf_nan=False,
        description="Respiratory rate in breaths per minute.",
    )
    spo2: float | None = Field(
        default=None,
        ge=0,
        le=100,
        allow_inf_nan=False,
        description="Oxygen saturation (SpO2) percentage.",
    )
    systolic_bp: float | None = Field(
        default=None,
        ge=20,
        le=350,
        allow_inf_nan=False,
        description="Systolic blood pressure in mmHg.",
    )
    pulse: float | None = Field(
        default=None,
        ge=0,
        le=300,
        allow_inf_nan=False,
        description="Pulse rate in beats per minute.",
    )
    acvpu: ACVPULevel | None = Field(
        default=None,
        description="ACVPU consciousness level (A, C, V, P, or U).",
    )
    temperature: float | None = Field(
        default=None,
        ge=20.0,
        le=46.0,
        allow_inf_nan=False,
        description="Body temperature in degrees Celsius.",
    )
    recorded_at: datetime = Field(
        default_factory=utc_now,
        description="Timestamp when the snapshot was recorded (defaults to current UTC time).",
    )

    @field_validator("acvpu", mode="before")
    @classmethod
    def normalize_acvpu(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip().upper()
            return stripped or None
        return value


class MonitoringChangeSummary(BaseModel):
    """Comparison summary between a previous triage evaluation and the latest one.

    Reports rule-based warning changes neutrally without inferring clinical
    deterioration or improvement trends.
    """

    has_previous_evaluation: bool = Field(
        ...,
        description="Whether a previous evaluation was supplied for comparison.",
    )
    previous_priority: PriorityIndicator | None = Field(
        default=None,
        description="Demonstration priority from the previous evaluation, if provided.",
    )
    current_priority: PriorityIndicator = Field(
        ...,
        description="Demonstration priority from the latest evaluation.",
    )
    priority_changed: bool = Field(
        ...,
        description="True when a previous evaluation was provided and priority differs.",
    )
    newly_triggered_warnings: list[WarningIndicator] = Field(
        default_factory=list,
        description="Warnings triggered in the latest evaluation that were not active previously.",
    )
    warnings_no_longer_triggered: list[WarningIndicator] = Field(
        default_factory=list,
        description="Warnings from the previous evaluation that are no longer triggered.",
    )
    remaining_active_warnings: list[WarningIndicator] = Field(
        default_factory=list,
        description="Warnings that were active previously and remain active in the latest evaluation.",
    )
    summary: str = Field(
        ...,
        description="Plain-language, non-clinical change summary.",
    )


class MonitoringEvaluationResponse(BaseModel):
    """Output returned by the dynamic patient monitoring engine."""

    snapshot_recorded_at: datetime = Field(
        ...,
        description="Timestamp associated with the evaluated vital-reading snapshot.",
    )
    latest_evaluation: TriageEvaluationResponse = Field(
        ...,
        description="Full triage evaluation for the current snapshot only.",
    )
    change_summary: MonitoringChangeSummary = Field(
        ...,
        description="Comparison summary relative to the optional previous evaluation.",
    )
    disclaimer: str = Field(
        ...,
        description="Non-clinical demonstration disclaimer preserved from the triage engine.",
    )
