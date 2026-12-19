"""Integration tests for vital reading history and monitoring persistence APIs.

Uses isolated `InMemoryStore` instances via FastAPI dependency overrides so tests
never mutate the default seeded store or share state across test methods.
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
from app.storage import InMemoryStore, create_seeded_in_memory_store, get_store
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


class ReadingsAndEvaluationsAPITests(unittest.TestCase):
    """Verify POST/GET readings and GET evaluations endpoints."""

    server: uvicorn.Server
    thread: threading.Thread
    base_url: str
    store: InMemoryStore

    @classmethod
    def setUpClass(cls) -> None:
        port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{port}"
        config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
        cls.server = uvicorn.Server(config)
        cls.thread = threading.Thread(target=cls.server.run, daemon=True)
        cls.thread.start()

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
        app.dependency_overrides.clear()
        cls.server.should_exit = True
        cls.thread.join(timeout=5)

    def setUp(self) -> None:
        self.store = create_seeded_in_memory_store()
        app.dependency_overrides[get_store] = lambda: self.store

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_submit_reading_valid_patient_creates_initial_evaluation(self) -> None:
        status, body = _request_json(
            self.base_url,
            "POST",
            "/api/patients/P015/readings",
            {
                "respiratory_rate": 16,
                "spo2": 99,
                "systolic_bp": 118,
                "pulse": 74,
                "acvpu": "A",
                "temperature": 37.0,
                "recorded_at": "2026-12-19T05:00:00Z",
            },
        )
        self.assertEqual(status, 201)
        self.assertEqual(body["patient_id"], "P015")
        self.assertTrue(body["recorded_at"].startswith("2026-12-19T05:00:00"))
        self.assertEqual(body["latest_evaluation"]["priority_indicator"], "LOW")
        self.assertFalse(body["change_summary"]["has_previous_evaluation"])
        self.assertEqual(body["disclaimer"], DEMO_DISCLAIMER)

    def test_submit_reading_unknown_patient_returns_404(self) -> None:
        status, body = _request_json(
            self.base_url,
            "POST",
            "/api/patients/NO_SUCH_PATIENT/readings",
            {"spo2": 96},
        )
        self.assertEqual(status, 404)
        self.assertEqual(body["error"]["code"], "PATIENT_NOT_FOUND")

        status, body = _request_json(
            self.base_url, "GET", "/api/patients/NO_SUCH_PATIENT/readings"
        )
        self.assertEqual(status, 404)
        self.assertEqual(body["error"]["code"], "PATIENT_NOT_FOUND")

        status, body = _request_json(
            self.base_url, "GET", "/api/patients/NO_SUCH_PATIENT/evaluations"
        )
        self.assertEqual(status, 404)
        self.assertEqual(body["error"]["code"], "PATIENT_NOT_FOUND")

    def test_multiple_readings_detect_new_and_cleared_warnings_and_priority_change(self) -> None:
        # Reading 1: LOW baseline.
        _request_json(
            self.base_url,
            "POST",
            "/api/patients/P015/readings",
            {
                "respiratory_rate": 16,
                "spo2": 98,
                "systolic_bp": 118,
                "pulse": 74,
                "acvpu": "A",
                "temperature": 36.8,
                "recorded_at": "2026-12-19T05:00:00Z",
            },
        )

        # Reading 2: HIGH (new warnings: respiratory_rate & spo2; temperature omitted -> UNKNOWN).
        status, r2 = _request_json(
            self.base_url,
            "POST",
            "/api/patients/P015/readings",
            {
                "respiratory_rate": 24,
                "spo2": 90,
                "systolic_bp": 118,
                "pulse": 78,
                "acvpu": "A",
                "recorded_at": "2026-12-19T05:15:00Z",
            },
        )
        self.assertEqual(status, 201)
        self.assertTrue(r2["change_summary"]["has_previous_evaluation"])
        self.assertTrue(r2["change_summary"]["priority_changed"])
        self.assertEqual(r2["change_summary"]["previous_priority"], "LOW")
        self.assertEqual(r2["change_summary"]["current_priority"], "HIGH")
        self.assertEqual(
            [w["parameter"] for w in r2["change_summary"]["newly_triggered_warnings"]],
            ["respiratory_rate", "spo2"],
        )
        self.assertEqual(
            r2["latest_evaluation"]["parameter_statuses"]["temperature"],
            "UNKNOWN",
        )

        # Reading 3: spo2 & respiratory_rate return to demo normal range; temperature still UNKNOWN.
        status, r3 = _request_json(
            self.base_url,
            "POST",
            "/api/patients/P015/readings",
            {
                "respiratory_rate": 16,
                "spo2": 98,
                "systolic_bp": 118,
                "pulse": 76,
                "acvpu": "A",
                "recorded_at": "2026-12-19T05:30:00Z",
            },
        )
        self.assertEqual(status, 201)
        self.assertEqual(r3["latest_evaluation"]["priority_indicator"], "INSUFFICIENT_DATA")
        self.assertTrue(r3["change_summary"]["priority_changed"])
        self.assertEqual(r3["change_summary"]["previous_priority"], "HIGH")
        self.assertEqual(r3["change_summary"]["current_priority"], "INSUFFICIENT_DATA")
        self.assertEqual(
            [w["parameter"] for w in r3["change_summary"]["warnings_no_longer_triggered"]],
            ["respiratory_rate", "spo2"],
        )

        # Verify reading history (1 initial CSV seed + 3 submitted = 4, oldest first).
        status, readings_page = _request_json(
            self.base_url, "GET", "/api/patients/P015/readings?limit=2&offset=1"
        )
        self.assertEqual(status, 200)
        self.assertEqual(readings_page["total"], 4)
        self.assertEqual(readings_page["count"], 2)
        self.assertEqual(readings_page["limit"], 2)
        self.assertEqual(readings_page["offset"], 1)
        self.assertEqual(readings_page["items"][0]["spo2"], 98)
        self.assertEqual(readings_page["items"][1]["spo2"], 90)
        self.assertIsNone(readings_page["items"][1]["temperature"])

        # Verify evaluation history (3 submitted, oldest first).
        status, evals_page = _request_json(
            self.base_url, "GET", "/api/patients/P015/evaluations?limit=2&offset=0"
        )
        self.assertEqual(status, 200)
        self.assertEqual(evals_page["total"], 3)
        self.assertEqual(evals_page["count"], 2)
        self.assertEqual(
            [e["suggested_priority"] for e in evals_page["items"]],
            ["LOW", "HIGH"],
        )
        self.assertIn("warning_indicators", evals_page["items"][1])
        self.assertIn("evaluation_reasons", evals_page["items"][1])
        self.assertIn("monitoring_changes", evals_page["items"][1])

    def test_invalid_reading_returns_422(self) -> None:
        for invalid in (
            {"spo2": 120},
            {"acvpu": "Invalid"},
            {"unknown_field": 1},
        ):
            with self.subTest(invalid=invalid):
                status, body = _request_json(
                    self.base_url, "POST", "/api/patients/P015/readings", invalid
                )
                self.assertEqual(status, 422)
                self.assertIn("detail", body)

    def test_existing_patient_apis_and_openapi_remain_functional(self) -> None:
        status, p001 = _request_json(self.base_url, "GET", "/api/patients/P001")
        self.assertEqual(status, 200)
        self.assertEqual(p001["patient_id"], "P001")

        status, openapi = _request_json(self.base_url, "GET", "/openapi.json")
        self.assertEqual(status, 200)
        self.assertIn("/api/patients/{patient_id}/readings", openapi["paths"])
        self.assertIn("/api/patients/{patient_id}/evaluations", openapi["paths"])

    def test_independent_stores_remain_isolated(self) -> None:
        _request_json(
            self.base_url,
            "POST",
            "/api/patients/P015/readings",
            {"spo2": 91, "recorded_at": "2026-12-19T06:00:00Z"},
        )
        self.assertEqual(len(self.store.get_monitoring_history("P015")), 1)
        fresh = create_seeded_in_memory_store()
        self.assertEqual(len(fresh.get_monitoring_history("P015")), 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
