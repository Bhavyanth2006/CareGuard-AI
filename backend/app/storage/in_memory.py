"""Thread-safe in-memory repository store seeded from synthetic CSV files.

Mirrors the `careguard_db` repository contracts so API routes can swap cleanly
to MongoDB Atlas later without changing endpoint logic.
"""

from __future__ import annotations

import copy
import csv
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from careguard_db.scripts.seed_patients import parse_csv_row

from ..db_adapter import format_utc_iso, normalize_utc_timestamp
from ..errors import DuplicatePatientError, InvalidDomainInputError, PatientNotFoundError

_DATA_DIR = Path(__file__).resolve().parent.parent.parent / "careguard_db" / "data"
DEFAULT_SEED_CSV_PATHS: tuple[Path, ...] = (
    _DATA_DIR / "synthetic_patients_seed.csv",
    _DATA_DIR / "synthetic_patients_extra_5.csv",
)

_BLOCKED_UPDATE_FIELDS = frozenset({"_id", "patient_id", "source_metadata", "created_at"})


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _sort_key_for_timestamp(value: str | None, seq: int) -> tuple[datetime, int]:
    dt = normalize_utc_timestamp(value)
    if dt is None:
        return datetime.min.replace(tzinfo=timezone.utc), seq
    return dt, seq


def _parse_on_oxygen(raw: str | None) -> bool | None:
    if raw is None or not str(raw).strip():
        return None
    val = str(raw).strip()
    if val == "1":
        return True
    if val == "0":
        return False
    return None


class InMemoryStore:
    """Isolated, thread-safe in-memory store for patients, vitals, and evaluations."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._patients: dict[str, dict[str, Any]] = {}
        self._patient_seq: dict[str, int] = {}
        self._vital_readings: dict[str, list[tuple[int, dict[str, Any]]]] = {}
        self._evaluations: dict[str, list[tuple[int, dict[str, Any]]]] = {}
        self._seq = 0

    def _next_seq(self) -> int:
        self._seq += 1
        return self._seq

    @staticmethod
    def _validate_patient_id(patient_id: Any) -> str:
        if not isinstance(patient_id, str) or not patient_id.strip():
            raise InvalidDomainInputError("patient_id is required and must be a non-empty string.")
        return patient_id.strip()

    def insert_patient(self, patient_doc: dict[str, Any]) -> dict[str, Any]:
        """Insert a new patient record; rejects duplicate `patient_id`."""
        patient_id = self._validate_patient_id(patient_doc.get("patient_id"))
        with self._lock:
            if patient_id in self._patients:
                raise DuplicatePatientError(f"Patient {patient_id} already exists.")

            doc = copy.deepcopy(patient_doc)
            doc.pop("_id", None)
            doc["patient_id"] = patient_id
            now = _utc_now_iso()
            doc.setdefault("created_at", now)
            doc.setdefault("updated_at", doc["created_at"])

            self._patients[patient_id] = doc
            self._patient_seq[patient_id] = self._next_seq()
            self._vital_readings.setdefault(patient_id, [])
            self._evaluations.setdefault(patient_id, [])
            return copy.deepcopy(doc)

    def upsert_patient_if_missing(self, patient_doc: dict[str, Any]) -> bool:
        """Insert patient only if `patient_id` does not already exist (idempotent)."""
        patient_id = self._validate_patient_id(patient_doc.get("patient_id"))
        with self._lock:
            if patient_id in self._patients:
                return False
            self.insert_patient(patient_doc)
            return True

    def get_all_patients(self, limit: int = 200) -> list[dict[str, Any]]:
        """Retrieve all patients sorted chronologically by `arrival_time` ascending."""
        with self._lock:
            items = [
                (_sort_key_for_timestamp(doc.get("arrival_time"), self._patient_seq[pid]), doc)
                for pid, doc in self._patients.items()
            ]
            items.sort(key=lambda pair: pair[0])
            selected = items[:limit] if limit >= 0 else items
            return [copy.deepcopy(doc) for _, doc in selected]

    def get_patient_by_id(self, patient_id: str) -> dict[str, Any] | None:
        """Retrieve a single patient document by `patient_id`, or None if absent."""
        with self._lock:
            doc = self._patients.get(patient_id)
            return copy.deepcopy(doc) if doc is not None else None

    def update_patient(
        self,
        patient_id: str,
        updates: dict[str, Any],
    ) -> dict[str, Any] | None:
        """Update allowed fields while preserving `patient_id`, `source_metadata`, and `created_at`."""
        with self._lock:
            doc = self._patients.get(patient_id)
            if doc is None:
                return None

            safe_updates = {
                k: copy.deepcopy(v)
                for k, v in updates.items()
                if k not in _BLOCKED_UPDATE_FIELDS
            }
            if not safe_updates:
                return copy.deepcopy(doc)

            doc.update(safe_updates)
            doc["updated_at"] = _utc_now_iso()
            return copy.deepcopy(doc)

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
        pid = self._validate_patient_id(patient_id)
        with self._lock:
            if pid not in self._patients:
                raise PatientNotFoundError(f"Patient {pid} not found.")

            normalized_ts = format_utc_iso(recorded_at) or _utc_now_iso()
            doc: dict[str, Any] = {
                "patient_id": pid,
                "respiratory_rate": respiratory_rate,
                "spo2": spo2,
                "systolic_bp": systolic_bp,
                "pulse": pulse,
                "acvpu": acvpu,
                "temperature": temperature,
                "recorded_at": normalized_ts,
            }
            if extra:
                doc.update(copy.deepcopy(extra))

            self._vital_readings.setdefault(pid, []).append((self._next_seq(), doc))
            return copy.deepcopy(doc)

    def get_vital_reading_history(
        self,
        patient_id: str,
        newest_first: bool = True,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Retrieve a patient's historical vital readings in stable chronological order."""
        with self._lock:
            entries = self._vital_readings.get(patient_id, [])
            ordered = sorted(
                entries,
                key=lambda pair: _sort_key_for_timestamp(pair[1].get("recorded_at"), pair[0]),
                reverse=newest_first,
            )
            selected = ordered[:limit] if limit >= 0 else ordered
            return [copy.deepcopy(doc) for _, doc in selected]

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
        """Append a monitoring evaluation record separate from `patients`."""
        pid = self._validate_patient_id(patient_id)
        with self._lock:
            if pid not in self._patients:
                raise PatientNotFoundError(f"Patient {pid} not found.")

            normalized_ts = format_utc_iso(evaluated_at) or _utc_now_iso()
            doc: dict[str, Any] = {
                "patient_id": pid,
                "evaluated_at": normalized_ts,
                "suggested_priority": suggested_priority,
                "warning_indicators": list(warning_indicators or []),
                "evaluation_reasons": list(evaluation_reasons or []),
                "vital_snapshot": copy.deepcopy(dict(vital_snapshot or {})),
                "monitoring_changes": copy.deepcopy(monitoring_changes),
            }
            self._evaluations.setdefault(pid, []).append((self._next_seq(), doc))
            return copy.deepcopy(doc)

    def get_monitoring_history(
        self,
        patient_id: str,
        newest_first: bool = True,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Retrieve a patient's historical monitoring evaluations in stable chronological order."""
        with self._lock:
            entries = self._evaluations.get(patient_id, [])
            ordered = sorted(
                entries,
                key=lambda pair: _sort_key_for_timestamp(pair[1].get("evaluated_at"), pair[0]),
                reverse=newest_first,
            )
            selected = ordered[:limit] if limit >= 0 else ordered
            return [copy.deepcopy(doc) for _, doc in selected]


def load_seed_patients_into_store(
    store: InMemoryStore,
    csv_paths: tuple[Path | str, ...] | list[Path | str] = DEFAULT_SEED_CSV_PATHS,
    *,
    seed_initial_vitals: bool = True,
) -> dict[str, int]:
    """Load synthetic CSV patient files into an `InMemoryStore` idempotently.

    Reuses `careguard_db.scripts.seed_patients.parse_csv_row`, preserves missing
    readings as None, preserves `on_oxygen` metadata, and normalizes timestamps to UTC.
    """
    inserted = 0
    skipped = 0
    vitals_inserted = 0

    for raw_path in csv_paths:
        path = Path(raw_path)
        with path.open("r", encoding="utf-8") as fh:
            reader = csv.DictReader(fh)
            for row in reader:
                patient_doc, vital_doc = parse_csv_row(row, path.name)

                # Normalize timestamps to UTC and preserve `on_oxygen` metadata.
                arrival_utc = format_utc_iso(patient_doc.get("arrival_time"))
                if arrival_utc is not None:
                    patient_doc["arrival_time"] = arrival_utc
                    vital_doc["recorded_at"] = arrival_utc

                on_oxygen = _parse_on_oxygen(row.get("on_oxygen"))
                if on_oxygen is not None:
                    patient_doc.setdefault("source_metadata", {})["on_oxygen"] = on_oxygen
                    vital_doc.setdefault("extra", {})["on_oxygen"] = on_oxygen

                if store.upsert_patient_if_missing(patient_doc):
                    inserted += 1
                    if seed_initial_vitals:
                        store.insert_vital_reading(**vital_doc)
                        vitals_inserted += 1
                else:
                    skipped += 1

    return {
        "inserted_patients": inserted,
        "skipped_existing": skipped,
        "initial_vitals_inserted": vitals_inserted,
        "total_patients_in_store": len(store.get_all_patients(limit=10_000)),
    }


def create_seeded_in_memory_store(
    csv_paths: tuple[Path | str, ...] | list[Path | str] = DEFAULT_SEED_CSV_PATHS,
) -> InMemoryStore:
    """Create a fresh isolated `InMemoryStore` seeded from the supplied CSV files."""
    store = InMemoryStore()
    load_seed_patients_into_store(store, csv_paths=csv_paths)
    return store
