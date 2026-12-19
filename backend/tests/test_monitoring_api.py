"""Integration tests for the CareGuard AI dynamic patient monitoring REST API.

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
from app.monitoring import MonitoringEvaluationResponse
from app.triage import DEMO_DISCLAIMER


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


def _demo_context() -> dict[str, Any]:
    return {
        "age": 64,
        "chief_complaint": "Shortness of breath",
        "medical_history": "COPD",
    }


def _normal_snapshot(**overrides: Any) -> dict[str, Any]:
    data: dict[str, Any] = {
        "respiratory_rate": 16.0,
        "spo2": 98.0,
        "systolic_bp": 120.0,
        "pulse": 78.0,
        "acvpu": "A",
        "temperature": 36.8,
        "recorded_at": "2026-12-19T04:00:00Z",
    }
    data.update(overrides)
    return data


class MonitoringAPITests(unittest.TestCase):
    """Verify POST /api/monitoring/evaluate and existing FastAPI endpoints."""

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

    def test_root_health_and_swagger_include_monitoring_route(self) -> None:
        status, root_body = _request_json(self.base_url, "GET", "/")
        self.assertEqual(status, 200)
        self.assertEqual(root_body["status"], "running")

        status, health_body = _request_json(self.base_url, "GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(
            health_body,
            {"status": "healthy", "service": "CareGuard AI Backend"},
        )

        with urllib.request.urlopen(f"{self.base_url}/docs", timeout=3) as resp:
            self.assertEqual(resp.status, 200)
            self.assertIn("swagger", resp.read().decode("utf-8").lower())

        status, openapi = _request_json(self.base_url, "GET", "/openapi.json")
        self.assertEqual(status, 200)
        self.assertIn("/", openapi["paths"])
        self.assertIn("/health", openapi["paths"])
        self.assertIn("/api/triage/evaluate", openapi["paths"])
        self.assertIn("/api/monitoring/evaluate", openapi["paths"])
        self.assertIn("post", openapi["paths"]["/api/monitoring/evaluate"])

    def test_existing_triage_endpoint_still_works(self) -> None:
        payload = {
            "age": 35,
            "chief_complaint": "Mild sprain",
            "medical_history": "None",
            "respiratory_rate": 16,
            "spo2": 98,
            "systolic_bp": 120,
            "pulse": 76,
            "acvpu": "A",
            "temperature": 36.8,
        }
        status, body = _request_json(
            self.base_url, "POST", "/api/triage/evaluate", payload
        )
        self.assertEqual(status, 200)
        self.assertEqual(body["priority_indicator"], "LOW")

    def test_initial_monitoring_evaluation(self) -> None:
        payload = {
            "patient_context": _demo_context(),
            "current_snapshot": _normal_snapshot(),
        }
        status, body = _request_json(
            self.base_url, "POST", "/api/monitoring/evaluate", payload
        )
        self.assertEqual(status, 200)
        self.assertEqual(
            set(body.keys()),
            set(MonitoringEvaluationResponse.model_fields.keys()),
        )
        self.assertEqual(body["latest_evaluation"]["priority_indicator"], "LOW")
        self.assertFalse(body["change_summary"]["has_previous_evaluation"])
        self.assertIsNone(body["change_summary"]["previous_priority"])
        self.assertEqual(body["change_summary"]["current_priority"], "LOW")
        self.assertFalse(body["change_summary"]["priority_changed"])
        self.assertEqual(body["change_summary"]["newly_triggered_warnings"], [])
        self.assertEqual(body["change_summary"]["warnings_no_longer_triggered"], [])
        self.assertEqual(body["change_summary"]["remaining_active_warnings"], [])
        self.assertEqual(body["disclaimer"], DEMO_DISCLAIMER)

    def test_new_warning_and_priority_change(self) -> None:
        _, first = _request_json(
            self.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(),
            },
        )
        status, second = _request_json(
            self.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(
                    respiratory_rate=23.0,
                    spo2=91.0,
                    recorded_at="2026-12-19T04:15:00Z",
                ),
                "previous_evaluation": first["latest_evaluation"],
            },
        )
        self.assertEqual(status, 200)
        summary = second["change_summary"]
        self.assertTrue(summary["has_previous_evaluation"])
        self.assertTrue(summary["priority_changed"])
        self.assertEqual(summary["previous_priority"], "LOW")
        self.assertEqual(summary["current_priority"], "HIGH")
        self.assertEqual(
            [w["parameter"] for w in summary["newly_triggered_warnings"]],
            ["respiratory_rate", "spo2"],
        )
        self.assertEqual(summary["remaining_active_warnings"], [])
        self.assertEqual(summary["warnings_no_longer_triggered"], [])
        self.assertIn("New warning detected", summary["summary"])

    def test_remaining_active_warning(self) -> None:
        _, first = _request_json(
            self.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(spo2=93.0, pulse=108.0),
            },
        )
        status, second = _request_json(
            self.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(
                    spo2=90.0,
                    pulse=108.0,
                    recorded_at="2026-12-19T04:15:00Z",
                ),
                "previous_evaluation": first["latest_evaluation"],
            },
        )
        self.assertEqual(status, 200)
        summary = second["change_summary"]
        self.assertFalse(summary["priority_changed"])
        self.assertEqual(
            [w["parameter"] for w in summary["remaining_active_warnings"]],
            ["spo2", "pulse"],
        )
        self.assertIn("Warning remains active", summary["summary"])
        self.assertIn("rule severity changed from MODERATE to HIGH", summary["summary"])

    def test_warning_no_longer_detected_and_priority_change(self) -> None:
        _, first = _request_json(
            self.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(spo2=91.0, respiratory_rate=22.0),
            },
        )
        status, second = _request_json(
            self.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(
                    spo2=97.0,
                    respiratory_rate=16.0,
                    recorded_at="2026-12-19T04:30:00Z",
                ),
                "previous_evaluation": first["latest_evaluation"],
            },
        )
        self.assertEqual(status, 200)
        summary = second["change_summary"]
        self.assertTrue(summary["priority_changed"])
        self.assertEqual(summary["previous_priority"], "HIGH")
        self.assertEqual(summary["current_priority"], "LOW")
        self.assertEqual(
            [w["parameter"] for w in summary["warnings_no_longer_triggered"]],
            ["respiratory_rate", "spo2"],
        )
        self.assertIn("Warning no longer detected", summary["summary"])

    def test_missing_readings_unknown_and_not_carried_forward(self) -> None:
        _, first = _request_json(
            self.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(spo2=90.0, temperature=38.6),
            },
        )
        # Omit spo2 and temperature in the new snapshot.
        status, second = _request_json(
            self.base_url,
            "POST",
            "/api/monitoring/evaluate",
            {
                "patient_context": _demo_context(),
                "current_snapshot": {
                    "respiratory_rate": 16.0,
                    "systolic_bp": 120.0,
                    "pulse": 78.0,
                    "acvpu": "A",
                    "recorded_at": "2026-12-19T04:20:00Z",
                },
                "previous_evaluation": first["latest_evaluation"],
            },
        )
        self.assertEqual(status, 200)
        latest = second["latest_evaluation"]
        self.assertEqual(latest["priority_indicator"], "INSUFFICIENT_DATA")
        self.assertEqual(latest["parameter_statuses"]["spo2"], "UNKNOWN")
        self.assertEqual(latest["parameter_statuses"]["temperature"], "UNKNOWN")
        self.assertIn(
            "current reading is UNKNOWN, not assumed normal",
            second["change_summary"]["summary"],
        )
        self.assertIn(
            "not carried forward or assumed normal",
            second["change_summary"]["summary"],
        )

    def test_invalid_inputs_return_422(self) -> None:
        invalid_payloads = [
            {"patient_context": _demo_context()},  # missing current_snapshot
            {"current_snapshot": _normal_snapshot()},  # missing patient_context
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(spo2=150),
            },
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(acvpu="Z"),
            },
            {
                "patient_context": _demo_context(),
                "current_snapshot": _normal_snapshot(),
                "extra_field": "not_allowed",
            },
        ]
        for payload in invalid_payloads:
            with self.subTest(payload=payload):
                status, body = _request_json(
                    self.base_url, "POST", "/api/monitoring/evaluate", payload
                )
                self.assertEqual(status, 422)
                self.assertIn("detail", body)


if __name__ == "__main__":
    unittest.main(verbosity=2)
