"""Integration tests for the CareGuard AI triage evaluation REST API.

Uses Python standard library HTTP requests against a live local Uvicorn instance
so no extra test dependencies (such as httpx) are required.
Uses synthetic test data only.
"""

from __future__ import annotations

import json
import socket
import threading
import time
import unittest
import urllib.error
import urllib.request
from typing import Any

import uvicorn

from app.main import app
from app.triage import DEMO_DISCLAIMER, TriageEvaluationResponse


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _request_json(
    base_url: str,
    method: str,
    path: str,
    payload: dict[str, Any] | None = None,
) -> tuple[int, dict[str, Any]]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = urllib.request.Request(
        f"{base_url}{path}",
        data=data,
        headers=headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=3) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        try:
            return exc.code, json.loads(exc.read().decode("utf-8"))
        finally:
            exc.close()


class TriageAPITests(unittest.TestCase):
    """Verify POST /api/triage/evaluate and existing FastAPI endpoints."""

    _server: uvicorn.Server
    _thread: threading.Thread
    base_url: str

    @classmethod
    def setUpClass(cls) -> None:
        port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{port}"
        config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
        cls._server = uvicorn.Server(config)
        cls._thread = threading.Thread(target=cls._server.run, daemon=True)
        cls._thread.start()

        for _ in range(40):
            try:
                status, _ = _request_json(cls.base_url, "GET", "/health")
                if status == 200:
                    return
            except Exception:
                time.sleep(0.1)
        raise RuntimeError("Uvicorn test server failed to start in time")

    @classmethod
    def tearDownClass(cls) -> None:
        cls._server.should_exit = True
        cls._thread.join(timeout=5)

    def test_existing_root_and_health_endpoints(self) -> None:
        status, root_body = _request_json(self.base_url, "GET", "/")
        self.assertEqual(status, 200)
        self.assertEqual(root_body["status"], "running")
        self.assertIn("message", root_body)

        status, health_body = _request_json(self.base_url, "GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(
            health_body,
            {"status": "healthy", "service": "CareGuard AI Backend"},
        )

    def test_swagger_docs_and_openapi_include_triage_route(self) -> None:
        with urllib.request.urlopen(f"{self.base_url}/docs", timeout=3) as resp:
            self.assertEqual(resp.status, 200)
            self.assertIn("swagger", resp.read().decode("utf-8").lower())

        status, openapi = _request_json(self.base_url, "GET", "/openapi.json")
        self.assertEqual(status, 200)
        self.assertIn("/", openapi["paths"])
        self.assertIn("/health", openapi["paths"])
        self.assertIn("/api/triage/evaluate", openapi["paths"])
        self.assertIn("post", openapi["paths"]["/api/triage/evaluate"])

    def test_evaluate_valid_normal_patient_and_response_structure(self) -> None:
        payload = {
            "age": 30,
            "chief_complaint": "Mild sprain",
            "medical_history": "None",
            "respiratory_rate": 16,
            "spo2": 98,
            "systolic_bp": 118,
            "pulse": 74,
            "acvpu": "A",
            "temperature": 36.7,
        }
        status, body = _request_json(self.base_url, "POST", "/api/triage/evaluate", payload)

        self.assertEqual(status, 200)
        self.assertEqual(
            set(body.keys()),
            set(TriageEvaluationResponse.model_fields.keys()),
        )
        self.assertEqual(body["priority_indicator"], "LOW")
        self.assertEqual(body["triggered_warnings"], [])
        self.assertEqual(body["missing_information"], [])
        self.assertEqual(
            set(body["parameter_statuses"].keys()),
            {"respiratory_rate", "spo2", "systolic_bp", "pulse", "acvpu", "temperature"},
        )
        self.assertTrue(
            all(val == "NORMAL_RANGE" for val in body["parameter_statuses"].values())
        )
        self.assertEqual(body["disclaimer"], DEMO_DISCLAIMER)
        self.assertIsInstance(body["explanation"], str)
        self.assertTrue(len(body["explanation"]) > 0)
        self.assertIsInstance(body["evaluation_timestamp"], str)

    def test_evaluate_high_priority_patient(self) -> None:
        payload = {
            "age": 68,
            "chief_complaint": "Shortness of breath",
            "medical_history": "COPD",
            "respiratory_rate": 24,
            "spo2": 91,
            "systolic_bp": 118,
            "pulse": 108,
            "acvpu": "a",
            "temperature": 37.0,
        }
        status, body = _request_json(self.base_url, "POST", "/api/triage/evaluate", payload)

        self.assertEqual(status, 200)
        self.assertEqual(body["priority_indicator"], "HIGH")
        self.assertEqual(len(body["triggered_warnings"]), 3)
        warning_params = [w["parameter"] for w in body["triggered_warnings"]]
        self.assertEqual(warning_params, ["respiratory_rate", "spo2", "pulse"])
        for warning in body["triggered_warnings"]:
            self.assertTrue(
                {"parameter", "label", "value", "severity", "threshold_rule", "reason"}.issubset(
                    warning.keys()
                )
            )
        self.assertEqual(body["parameter_statuses"]["spo2"], "WARNING")
        self.assertEqual(body["parameter_statuses"]["acvpu"], "NORMAL_RANGE")

    def test_evaluate_missing_vital_readings(self) -> None:
        # Partial missing vitals with normal observed readings -> INSUFFICIENT_DATA.
        partial_payload = {
            "age": 42,
            "respiratory_rate": 16,
            "pulse": 78,
        }
        status, body = _request_json(
            self.base_url, "POST", "/api/triage/evaluate", partial_payload
        )
        self.assertEqual(status, 200)
        self.assertEqual(body["priority_indicator"], "INSUFFICIENT_DATA")
        self.assertEqual(body["parameter_statuses"]["spo2"], "UNKNOWN")
        self.assertEqual(body["parameter_statuses"]["systolic_bp"], "UNKNOWN")
        self.assertEqual(body["parameter_statuses"]["acvpu"], "UNKNOWN")
        self.assertEqual(body["parameter_statuses"]["temperature"], "UNKNOWN")
        self.assertIn("SpO2 (spo2): UNKNOWN", body["missing_information"])
        self.assertIn("not assumed normal", body["explanation"])

        # Missing vitals must not mask a triggered HIGH warning.
        critical_missing_payload = {"spo2": 89}
        status, crit_body = _request_json(
            self.base_url, "POST", "/api/triage/evaluate", critical_missing_payload
        )
        self.assertEqual(status, 200)
        self.assertEqual(crit_body["priority_indicator"], "HIGH")
        self.assertEqual(crit_body["parameter_statuses"]["spo2"], "WARNING")
        self.assertEqual(crit_body["parameter_statuses"]["temperature"], "UNKNOWN")

    def test_evaluate_invalid_input_returns_422(self) -> None:
        invalid_payloads = [
            {"spo2": 150},
            {"acvpu": "Z"},
            {"respiratory_rate": "not-a-number"},
            {"age": -5},
            {"unexpected_field": "abc"},
        ]
        for payload in invalid_payloads:
            with self.subTest(payload=payload):
                status, body = _request_json(
                    self.base_url, "POST", "/api/triage/evaluate", payload
                )
                self.assertEqual(status, 422)
                self.assertIn("detail", body)


if __name__ == "__main__":
    unittest.main(verbosity=2)
