"""Tests for CORS configuration, domain error handling, and existing endpoints."""

from __future__ import annotations

import json
import os
import socket
import threading
import time
import unittest
import urllib.error
import urllib.request
from typing import Any
from unittest.mock import patch

import uvicorn
from fastapi import FastAPI

from app.errors import (
    DatabaseUnavailableError,
    DuplicatePatientError,
    InvalidDomainInputError,
    PatientNotFoundError,
    register_exception_handlers,
)
from app.main import DEFAULT_ALLOWED_ORIGINS, app, get_allowed_origins


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _request(
    base_url: str,
    method: str,
    path: str,
    payload: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, str], dict[str, Any] | None]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req_headers = dict(headers or {})
    if payload is not None:
        req_headers.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(
        f"{base_url}{path}",
        data=data,
        headers=req_headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=3) as resp:
            raw = resp.read().decode("utf-8")
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, resp_headers, (json.loads(raw) if raw.startswith("{") else None)
    except urllib.error.HTTPError as exc:
        try:
            raw = exc.read().decode("utf-8")
            resp_headers = {k.lower(): v for k, v in exc.headers.items()}
            return exc.code, resp_headers, (json.loads(raw) if raw.startswith("{") else None)
        finally:
            exc.close()


class _ServerRunner:
    """Helper to run a FastAPI app on an ephemeral local port during tests."""

    def __init__(self, target_app: FastAPI) -> None:
        self.port = _find_free_port()
        self.base_url = f"http://127.0.0.1:{self.port}"
        config = uvicorn.Config(target_app, host="127.0.0.1", port=self.port, log_level="warning")
        self.server = uvicorn.Server(config)
        self.thread = threading.Thread(target=self.server.run, daemon=True)

    def start(self, probe_path: str = "/health") -> None:
        self.thread.start()
        for _ in range(40):
            try:
                status, _, _ = _request(self.base_url, "GET", probe_path)
                if status == 200:
                    return
            except Exception:
                time.sleep(0.1)
        raise RuntimeError(f"Server failed to start on {self.base_url}")

    def stop(self) -> None:
        self.server.should_exit = True
        self.thread.join(timeout=5)


class CORSAndExistingEndpointsTests(unittest.TestCase):
    """Verify CORS headers, existing routes, and unchanged HTTP 422 validation."""

    runner: _ServerRunner

    @classmethod
    def setUpClass(cls) -> None:
        cls.runner = _ServerRunner(app)
        cls.runner.start("/health")

    @classmethod
    def tearDownClass(cls) -> None:
        cls.runner.stop()

    def test_existing_endpoints_preserved(self) -> None:
        status, _, body = _request(self.runner.base_url, "GET", "/")
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "running")

        status, _, body = _request(self.runner.base_url, "GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(body, {"status": "healthy", "service": "CareGuard AI Backend"})

        status, _, body = _request(
            self.runner.base_url,
            "POST",
            "/api/triage/evaluate",
            {"respiratory_rate": 16, "spo2": 98, "systolic_bp": 120, "pulse": 76, "acvpu": "A", "temperature": 36.8},
        )
        self.assertEqual(status, 200)
        self.assertEqual(body["priority_indicator"], "LOW")

        status, _, body = _request(
            self.runner.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {
                "patient_context": {"age": 40},
                "current_snapshot": {"respiratory_rate": 16, "spo2": 98, "systolic_bp": 120, "pulse": 76, "acvpu": "A", "temperature": 36.8},
            },
        )
        self.assertEqual(status, 200)
        self.assertEqual(body["latest_evaluation"]["priority_indicator"], "LOW")

    def test_cors_preflight_allows_all_local_react_origins(self) -> None:
        for origin in DEFAULT_ALLOWED_ORIGINS:
            with self.subTest(origin=origin):
                status, headers, _ = _request(
                    self.runner.base_url,
                    "OPTIONS",
                    "/api/triage/evaluate",
                    headers={
                        "Origin": origin,
                        "Access-Control-Request-Method": "POST",
                        "Access-Control-Request-Headers": "Content-Type, Authorization",
                    },
                )
                self.assertEqual(status, 200)
                self.assertEqual(headers.get("access-control-allow-origin"), origin)
                self.assertEqual(headers.get("access-control-allow-credentials"), "true")
                self.assertIn("POST", headers.get("access-control-allow-methods", ""))
                allow_headers = headers.get("access-control-allow-headers", "").lower()
                self.assertIn("content-type", allow_headers)
                self.assertIn("authorization", allow_headers)

    def test_cors_rejects_untrusted_origin(self) -> None:
        status, headers, _ = _request(
            self.runner.base_url,
            "OPTIONS",
            "/api/triage/evaluate",
            headers={
                "Origin": "http://untrusted.example.com",
                "Access-Control-Request-Method": "POST",
            },
        )
        self.assertEqual(status, 400)
        self.assertNotIn("access-control-allow-origin", headers)

    def test_allowed_origins_env_extension_strips_wildcard(self) -> None:
        with patch.dict(
            os.environ,
            {"CAREGUARD_CORS_ORIGINS": "*, https://careguard.example.com/ , http://localhost:5173"},
            clear=False,
        ):
            origins = get_allowed_origins()
        self.assertNotIn("*", origins)
        self.assertIn("https://careguard.example.com", origins)
        self.assertEqual(origins.count("http://localhost:5173"), 1)

    def test_existing_422_validation_behavior_preserved(self) -> None:
        status, _, body = _request(
            self.runner.base_url,
            "POST",
            "/api/triage/evaluate",
            {"spo2": 150},
        )
        self.assertEqual(status, 422)
        self.assertIn("detail", body)

        status, _, body = _request(
            self.runner.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {"patient_context": {"age": 40}},
        )
        self.assertEqual(status, 422)
        self.assertIn("detail", body)


class DomainErrorHandlerTests(unittest.TestCase):
    """Verify consistent JSON responses for all CareGuard domain exceptions."""

    runner: _ServerRunner

    @classmethod
    def setUpClass(cls) -> None:
        test_app = FastAPI()
        register_exception_handlers(test_app)

        @test_app.get("/health")
        def _health() -> dict[str, str]:
            return {"status": "ok"}

        @test_app.get("/raise/not-found")
        def _not_found() -> None:
            raise PatientNotFoundError("Patient P999 was not found.")

        @test_app.get("/raise/duplicate")
        def _duplicate() -> None:
            raise DuplicatePatientError("Patient P001 already exists.")

        @test_app.get("/raise/db-down")
        def _db_down() -> None:
            raise DatabaseUnavailableError()

        @test_app.get("/raise/invalid")
        def _invalid() -> None:
            raise InvalidDomainInputError("Unknown ACVPU label provided.")

        cls.runner = _ServerRunner(test_app)
        cls.runner.start("/health")

    @classmethod
    def tearDownClass(cls) -> None:
        cls.runner.stop()

    def test_domain_exceptions_return_consistent_json(self) -> None:
        cases = [
            ("/raise/not-found", 404, "PATIENT_NOT_FOUND", "Patient P999 was not found."),
            ("/raise/duplicate", 409, "DUPLICATE_PATIENT", "Patient P001 already exists."),
            ("/raise/db-down", 503, "DATABASE_UNAVAILABLE", "Database service is currently unavailable."),
            ("/raise/invalid", 400, "INVALID_DOMAIN_INPUT", "Unknown ACVPU label provided."),
        ]
        for path, expected_status, expected_code, expected_msg in cases:
            with self.subTest(path=path):
                status, _, body = _request(self.runner.base_url, "GET", path)
                self.assertEqual(status, expected_status)
                self.assertEqual(
                    body,
                    {"error": {"code": expected_code, "message": expected_msg}},
                )


if __name__ == "__main__":
    unittest.main(verbosity=2)
