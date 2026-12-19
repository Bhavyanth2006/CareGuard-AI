"""Reusable domain exceptions and FastAPI error handlers for CareGuard AI.

Returns a consistent JSON error structure without exposing internal tracebacks
or secrets to API clients. Leaves FastAPI's built-in HTTP 422 validation error
handling untouched.
"""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class CareGuardError(Exception):
    """Base exception for expected domain-level API errors."""

    status_code: int = 400
    error_code: str = "INVALID_DOMAIN_INPUT"
    default_message: str = "The request could not be processed."

    def __init__(self, message: str | None = None, *, error_code: str | None = None) -> None:
        self.message = message or self.default_message
        if error_code is not None:
            self.error_code = error_code
        super().__init__(self.message)


class PatientNotFoundError(CareGuardError):
    """Raised when a requested patient record does not exist."""

    status_code = 404
    error_code = "PATIENT_NOT_FOUND"
    default_message = "Patient not found."


class DuplicatePatientError(CareGuardError):
    """Raised when attempting to register a patient with an existing patient ID."""

    status_code = 409
    error_code = "DUPLICATE_PATIENT"
    default_message = "A patient with this ID already exists."


class DatabaseUnavailableError(CareGuardError):
    """Raised when the backing database service cannot be reached."""

    status_code = 503
    error_code = "DATABASE_UNAVAILABLE"
    default_message = "Database service is currently unavailable."


class InvalidDomainInputError(CareGuardError):
    """Raised when domain-level input is invalid or violates business constraints."""

    status_code = 400
    error_code = "INVALID_DOMAIN_INPUT"
    default_message = "Invalid input provided."


class EvaluationNotAvailableError(CareGuardError):
    """Raised when an explanation is requested before any evaluation exists."""

    status_code = 409
    error_code = "NO_EVALUATION_AVAILABLE"
    default_message = "No triage or monitoring evaluation exists for this patient yet."


def register_exception_handlers(app: FastAPI) -> None:
    """Attach domain exception handlers to the FastAPI application."""

    @app.exception_handler(CareGuardError)
    async def handle_careguard_error(
        request: Request,
        exc: CareGuardError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.error_code,
                    "message": exc.message,
                }
            },
        )
