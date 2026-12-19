"""Tests for the Google Gemini AI explanation layer and POST /api/patients/{id}/explain.

Uses mocked SDK clients only — never makes real Gemini API calls or requires a real key.
"""

from __future__ import annotations

import json
import os
import socket
import threading
import time
import unittest
import urllib.error
import urllib.request
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock, patch

import uvicorn

from app.main import app
from app.services import generate_ai_explanation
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


class GeminiExplainerAPITests(unittest.TestCase):
    """Verify explanation endpoint, fallback behavior, and strict immutability."""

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

    def _seed_evaluated_patient(self, patient_id: str = "P015") -> dict[str, Any]:
        status, body = _request_json(
            self.base_url,
            "POST",
            f"/api/patients/{patient_id}/readings",
            {
                "respiratory_rate": 24,
                "spo2": 90,
                "systolic_bp": 118,
                "pulse": 106,
                "acvpu": "A",
                "recorded_at": "2026-12-19T05:15:00Z",
            },
        )
        self.assertEqual(status, 201)
        return body

    def test_unknown_patient_returns_404(self) -> None:
        status, body = _request_json(
            self.base_url, "POST", "/api/patients/NO_SUCH/explain"
        )
        self.assertEqual(status, 404)
        self.assertEqual(body["error"]["code"], "PATIENT_NOT_FOUND")

    def test_patient_without_evaluation_returns_409(self) -> None:
        status, body = _request_json(
            self.base_url, "POST", "/api/patients/P001/explain"
        )
        self.assertEqual(status, 409)
        self.assertEqual(body["error"]["code"], "NO_EVALUATION_AVAILABLE")

    def test_mocked_gemini_success_preserves_priority_warnings_and_history(self) -> None:
        self._seed_evaluated_patient("P015")
        evals_before = self.store.get_monitoring_history("P015")

        fake_client = MagicMock()
        fake_client.models.generate_content.return_value = SimpleNamespace(
            text="Software-generated demo summary: HIGH priority triggered by respiratory rate, SpO2, and pulse warnings. Temperature is UNKNOWN. Not a clinical diagnosis."
        )

        with patch.dict(
            os.environ,
            {"GEMINI_API_KEY": "fake-test-key", "GEMINI_MODEL": "gemini-2.5-flash"},
            clear=False,
        ), patch("google.genai.Client", return_value=fake_client):
            status, body = _request_json(
                self.base_url, "POST", "/api/patients/P015/explain"
            )

        self.assertEqual(status, 200)
        self.assertEqual(body["patient_id"], "P015")
        self.assertEqual(body["suggested_priority"], "HIGH")
        self.assertEqual(body["warning_indicators"], ["respiratory_rate", "spo2", "pulse"])
        self.assertEqual(body["evaluation"]["priority_indicator"], "HIGH")
        self.assertEqual(body["explanation"]["source"], "gemini")
        self.assertTrue(body["explanation"]["ai_generated"])
        self.assertEqual(body["explanation"]["model"], "gemini-2.5-flash")
        self.assertIsNone(body["explanation"]["fallback_reason"])
        self.assertEqual(body["disclaimer"], DEMO_DISCLAIMER)
        # Never leak API key in response.
        self.assertNotIn("fake-test-key", json.dumps(body))
        # Must NOT write AI-generated text into monitoring_evaluations history.
        self.assertEqual(self.store.get_monitoring_history("P015"), evals_before)

    def test_missing_api_key_returns_deterministic_fallback(self) -> None:
        self._seed_evaluated_patient("P015")
        env = {k: v for k, v in os.environ.items() if k != "GEMINI_API_KEY"}
        with patch.dict(os.environ, env, clear=True):
            status, body = _request_json(
                self.base_url, "POST", "/api/patients/P015/explain"
            )

        self.assertEqual(status, 200)
        self.assertEqual(body["suggested_priority"], "HIGH")
        self.assertEqual(body["warning_indicators"], ["respiratory_rate", "spo2", "pulse"])
        self.assertEqual(body["explanation"]["source"], "fallback")
        self.assertFalse(body["explanation"]["ai_generated"])
        self.assertIsNone(body["explanation"]["model"])
        self.assertIn("not configured", body["explanation"]["fallback_reason"].lower())
        self.assertIn("HIGH", body["explanation"]["summary"])
        self.assertIn("not a clinical diagnosis", body["explanation"]["summary"].lower())

    def test_gemini_timeout_returns_safe_fallback(self) -> None:
        self._seed_evaluated_patient("P015")
        fake_client = MagicMock()
        fake_client.models.generate_content.side_effect = TimeoutError("timed out")

        with patch.dict(os.environ, {"GEMINI_API_KEY": "fake-test-key"}, clear=False), patch(
            "google.genai.Client", return_value=fake_client
        ):
            status, body = _request_json(
                self.base_url, "POST", "/api/patients/P015/explain"
            )

        self.assertEqual(status, 200)
        self.assertEqual(body["suggested_priority"], "HIGH")
        self.assertEqual(body["explanation"]["source"], "fallback")
        self.assertFalse(body["explanation"]["ai_generated"])
        self.assertIn("timed out", body["explanation"]["fallback_reason"].lower())

    def test_gemini_api_error_returns_safe_fallback_without_leaking_details(self) -> None:
        self._seed_evaluated_patient("P015")
        fake_client = MagicMock()
        fake_client.models.generate_content.side_effect = RuntimeError(
            "429 quota exceeded secret-internal-detail"
        )

        with patch.dict(os.environ, {"GEMINI_API_KEY": "fake-test-key"}, clear=False), patch(
            "google.genai.Client", return_value=fake_client
        ):
            status, body = _request_json(
                self.base_url, "POST", "/api/patients/P015/explain"
            )

        self.assertEqual(status, 200)
        self.assertEqual(body["suggested_priority"], "HIGH")
        self.assertEqual(body["warning_indicators"], ["respiratory_rate", "spo2", "pulse"])
        self.assertEqual(body["explanation"]["source"], "fallback")
        self.assertFalse(body["explanation"]["ai_generated"])
        serialized = json.dumps(body)
        self.assertNotIn("secret-internal-detail", serialized)
        self.assertNotIn("fake-test-key", serialized)

    def test_existing_routes_and_openapi_include_explain(self) -> None:
        status, openapi = _request_json(self.base_url, "GET", "/openapi.json")
        self.assertEqual(status, 200)
        self.assertIn("/api/patients/{patient_id}/explain", openapi["paths"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
