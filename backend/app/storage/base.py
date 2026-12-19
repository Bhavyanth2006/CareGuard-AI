"""Storage abstraction matching the `careguard_db` repository contract."""

from __future__ import annotations

from typing import Any, Protocol


class CareGuardStore(Protocol):
    """Repository interface shared by in-memory demo storage and future MongoDB wiring."""

    def insert_patient(self, patient_doc: dict[str, Any]) -> dict[str, Any]:
        """Insert a new patient record; raises DuplicatePatientError if ID exists."""
        ...

    def upsert_patient_if_missing(self, patient_doc: dict[str, Any]) -> bool:
        """Insert patient only if `patient_id` does not already exist."""
        ...

    def get_all_patients(self, limit: int = 200) -> list[dict[str, Any]]:
        """Retrieve patients sorted chronologically by `arrival_time` ascending."""
        ...

    def get_patient_by_id(self, patient_id: str) -> dict[str, Any] | None:
        """Retrieve a single patient document by unique `patient_id`, or None."""
        ...

    def update_patient(
        self,
        patient_id: str,
        updates: dict[str, Any],
    ) -> dict[str, Any] | None:
        """Update allowed patient fields (never `patient_id` or `source_metadata`)."""
        ...

    def insert_vital_reading(
        self,
        patient_id: str,
        respiratory_rate: float | int | None = None,
        spo2: float | int | None = None,
        systolic_bp: float | int | None = None,
        pulse: float | int | None = None,
        acvpu: str | None = None,
        temperature: float | None = None,
        recorded_at: str | None = None,
        extra: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Append a historical vital reading (missing values remain None)."""
        ...

    def get_vital_reading_history(
        self,
        patient_id: str,
        newest_first: bool = True,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Retrieve a patient's historical vital readings."""
        ...

    def store_monitoring_evaluation(
        self,
        patient_id: str,
        suggested_priority: str,
        warning_indicators: list[str] | None = None,
        evaluation_reasons: list[str] | None = None,
        vital_snapshot: dict[str, Any] | None = None,
        monitoring_changes: dict[str, Any] | None = None,
        evaluated_at: str | None = None,
    ) -> dict[str, Any]:
        """Append a calculated monitoring evaluation record separate from `patients`."""
        ...

    def get_monitoring_history(
        self,
        patient_id: str,
        newest_first: bool = True,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Retrieve a patient's historical monitoring evaluations."""
        ...
