"""Pydantic schemas for the CareGuard AI transparent demonstration triage engine.

NOTE: These schemas support illustrative hackathon-demo triage rules only.
They do not represent a clinically validated protocol or medical device.
"""

from __future__ import annotations

from datetime import datetime
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ACVPULevel(str, Enum):
    """ACVPU consciousness scale values used in demonstration triage input."""

    A = "A"  # Alert
    C = "C"  # New confusion
    V = "V"  # Responds to voice
    P = "P"  # Responds to pain
    U = "U"  # Unresponsive


class WarningSeverity(str, Enum):
    """Severity level of an individual demonstration warning indicator."""

    MODERATE = "MODERATE"
    HIGH = "HIGH"


class ParameterStatus(str, Enum):
    """Evaluation status for an individual vital-sign parameter."""

    NORMAL_RANGE = "NORMAL_RANGE"
    WARNING = "WARNING"
    UNKNOWN = "UNKNOWN"


class PriorityIndicator(str, Enum):
    """Overall illustrative demonstration priority indicator."""

    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"
    INSUFFICIENT_DATA = "INSUFFICIENT_DATA"


class PatientTriageInput(BaseModel):
    """Synthetic/demo patient input for deterministic triage rule evaluation."""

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

    @field_validator("chief_complaint", "medical_history", mode="before")
    @classmethod
    def normalize_optional_text(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value

    @field_validator("acvpu", mode="before")
    @classmethod
    def normalize_acvpu(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip().upper()
            return stripped or None
        return value


class WarningIndicator(BaseModel):
    """Details explaining a single triggered demonstration warning rule."""

    parameter: str = Field(..., description="Internal vital-sign field name.")
    label: str = Field(..., description="Human-readable vital-sign label.")
    value: float | str = Field(..., description="Observed input value.")
    severity: WarningSeverity = Field(..., description="Warning severity level.")
    threshold_rule: str = Field(..., description="Configured rule condition triggered.")
    reason: str = Field(..., description="Plain-language reason the rule triggered.")


class TriageEvaluationResponse(BaseModel):
    """Deterministic output returned by the demonstration triage engine."""

    priority_indicator: PriorityIndicator = Field(
        ...,
        description="Overall illustrative demonstration priority indicator.",
    )
    triggered_warnings: list[WarningIndicator] = Field(
        default_factory=list,
        description="All demonstration warning indicators triggered by observed vitals.",
    )
    parameter_statuses: dict[str, ParameterStatus] = Field(
        ...,
        description="Per-vital evaluation status (NORMAL_RANGE, WARNING, or UNKNOWN).",
    )
    explanation: str = Field(
        ...,
        description="Transparent plain-language summary of the evaluation result.",
    )
    missing_information: list[str] = Field(
        default_factory=list,
        description="Missing input fields explicitly flagged as UNKNOWN.",
    )
    evaluation_timestamp: datetime = Field(
        ...,
        description="UTC timestamp when the evaluation was performed.",
    )
    disclaimer: str = Field(
        ...,
        description="Non-clinical demonstration disclaimer.",
    )
