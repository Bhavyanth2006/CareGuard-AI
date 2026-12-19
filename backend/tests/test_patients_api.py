"""Integration tests for CareGuard AI Patient Management REST APIs.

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


class PatientsAPITests(unittest.TestCase):
    """Verify POST/GET/PATCH /api/patients using isolated in-memory stores."""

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

    def test_register_patient_with_initial_vitals_and_metadata(self) -> None:
        payload = {
            "patient_id": "NEW001",
            "age": 55,
            "sex": "M",
            "chief_complaint": "Chest discomfort",
            "medical_history": "Hypertension",
            "on_oxygen": True,
            "source_metadata": {"batch": "manual_demo"},
            "initial_vitals": {
                "respiratory_rate": 24,
                "spo2": 91,
                "systolic_bp": 115,
                "pulse": 106,
                "acvpu": "Alert",
                "temperature": None,
            },
        }
        status, body = _request_json(self.base_url, "POST", "/api/patients", payload)
        self.assertEqual(status, 201)
        self.assertEqual(body["patient_id"], "NEW001")
        self.assertEqual(body["medical_history"], "Hypertension")
        self.assertTrue(body["source_metadata"]["on_oxygen"])
        self.assertEqual(body["source_metadata"]["batch"], "manual_demo")
        self.assertEqual(body["suggested_priority"], "HIGH")
        self.assertIsNotNone(body["latest_evaluation"])
        self.assertIsNone(body["initial_vitals"]["temperature"])
        self.assertEqual(body["disclaimer"], DEMO_DISCLAIMER)

    def test_register_patient_without_vitals_is_unevaluated_not_low(self) -> None:
        payload = {
            "age": 28,
            "sex": "F",
            "chief_complaint": "Walk-in intake",
        }
        status, body = _request_json(self.base_url, "POST", "/api/patients", payload)
        self.assertEqual(status, 201)
        self.assertTrue(body["patient_id"].startswith("P-"))
        self.assertIsNone(body["latest_evaluation"])
        self.assertIsNone(body["suggested_priority"])

    def test_duplicate_patient_id_returns_409(self) -> None:
        status, body = _request_json(
            self.base_url,
            "POST",
            "/api/patients",
            {"patient_id": "P001", "age": 40},
        )
        self.assertEqual(status, 409)
        self.assertEqual(body["error"]["code"], "DUPLICATE_PATIENT")

    def test_list_patients_pagination_filtering_and_sorting(self) -> None:
        # Register one evaluated HIGH patient and one evaluated LOW patient.
        _request_json(
            self.base_url,
            "POST",
            "/api/patients",
            {
                "patient_id": "EV_HIGH",
                "chief_complaint": "Severe hypoxia demo",
                "initial_vitals": {"spo2": 88, "acvpu": "A"},
            },
        )
        _request_json(
            self.base_url,
            "POST",
            "/api/patients",
            {
                "patient_id": "EV_LOW",
                "chief_complaint": "Routine check demo",
                "initial_vitals": {
                    "respiratory_rate": 16,
                    "spo2": 98,
                    "systolic_bp": 120,
                    "pulse": 74,
                    "acvpu": "A",
                    "temperature": 36.8,
                },
            },
        )

        # Pagination: 40 seeded + 2 new = 42 total.
        status, page = _request_json(
            self.base_url, "GET", "/api/patients?limit=10&offset=5"
        )
        self.assertEqual(status, 200)
        self.assertEqual(page["total"], 42)
        self.assertEqual(page["count"], 10)
        self.assertEqual(page["limit"], 10)
        self.assertEqual(page["offset"], 5)

        # Priority filter: HIGH.
        status, high_list = _request_json(
            self.base_url, "GET", "/api/patients?priority=HIGH"
        )
        self.assertEqual(status, 200)
        self.assertEqual(high_list["total"], 1)
        self.assertEqual(high_list["items"][0]["patient_id"], "EV_HIGH")

        # Priority filter: UNEVALUATED (all 40 seeded patients).
        status, uneval_list = _request_json(
            self.base_url, "GET", "/api/patients?priority=UNEVALUATED"
        )
        self.assertEqual(status, 200)
        self.assertEqual(uneval_list["total"], 40)

        # Search by patient_id / synthetic name / chief complaint.
        status, searched = _request_json(
            self.base_url, "GET", "/api/patients?search=hypoxia"
        )
        self.assertEqual(status, 200)
        self.assertEqual([i["patient_id"] for i in searched["items"]], ["EV_HIGH"])

        # Sorting by priority places HIGH first, LOW before unevaluated.
        status, sorted_list = _request_json(
            self.base_url, "GET", "/api/patients?sort_by=priority&order=asc&limit=5"
        )
        self.assertEqual(status, 200)
        self.assertEqual(sorted_list["items"][0]["patient_id"], "EV_HIGH")
        self.assertEqual(sorted_list["items"][1]["patient_id"], "EV_LOW")
        self.assertIsNone(sorted_list["items"][2]["suggested_priority"])

        # Sorting by patient_id descending.
        status, id_desc = _request_json(
            self.base_url, "GET", "/api/patients?sort_by=patient_id&order=desc&limit=2"
        )
        self.assertEqual(status, 200)
        self.assertEqual([i["patient_id"] for i in id_desc["items"]], ["S015", "S014"])

    def test_get_patient_details_and_unknown_404(self) -> None:
        # Unevaluated seeded patient returns null for latest_evaluation and suggested_priority.
        status, p001 = _request_json(self.base_url, "GET", "/api/patients/P001")
        self.assertEqual(status, 200)
        self.assertEqual(p001["patient_id"], "P001")
        self.assertIsNone(p001["latest_evaluation"])
        self.assertIsNone(p001["suggested_priority"])

        # Unknown patient returns consistent 404 domain error.
        status, missing = _request_json(self.base_url, "GET", "/api/patients/NO_SUCH_ID")
        self.assertEqual(status, 404)
        self.assertEqual(missing["error"]["code"], "PATIENT_NOT_FOUND")

    def test_patch_patient_updates_allowed_and_rejects_protected(self) -> None:
        status, updated = _request_json(
            self.base_url,
            "PATCH",
            "/api/patients/P001",
            {"medical_history": "Updated synthetic history", "age": 63},
        )
        self.assertEqual(status, 200)
        self.assertEqual(updated["patient_id"], "P001")
        self.assertEqual(updated["age"], 63)
        self.assertEqual(updated["medical_history"], "Updated synthetic history")
        self.assertEqual(
            updated["source_metadata"]["source_file"],
            "synthetic_patients_seed.csv",
        )

        # Protected fields rejected via strict extra="forbid" (HTTP 422).
        for bad_patch in (
            {"patient_id": "P999"},
            {"_id": "abc"},
            {"source_metadata": {"tampered": True}},
            {"created_at": "2020-01-01T00:00:00Z"},
        ):
            with self.subTest(bad_patch=bad_patch):
                status, body = _request_json(
                    self.base_url, "PATCH", "/api/patients/P001", bad_patch
                )
                self.assertEqual(status, 422)
                self.assertIn("detail", body)

        # Unknown patient returns 404.
        status, body = _request_json(
            self.base_url, "PATCH", "/api/patients/MISSING", {"age": 50}
        )
        self.assertEqual(status, 404)
        self.assertEqual(body["error"]["code"], "PATIENT_NOT_FOUND")

    def test_invalid_create_request_returns_422(self) -> None:
        for invalid in (
            {"age": -5},
            {"initial_vitals": {"spo2": 150}},
            {"initial_vitals": {"acvpu": "InvalidLabel"}},
            {"unknown_field": "nope"},
        ):
            with self.subTest(invalid=invalid):
                status, body = _request_json(
                    self.base_url, "POST", "/api/patients", invalid
                )
                self.assertEqual(status, 422)
                self.assertIn("detail", body)

    def test_existing_routes_and_openapi_include_patients(self) -> None:
        status, openapi = _request_json(self.base_url, "GET", "/openapi.json")
        self.assertEqual(status, 200)
        for path in (
            "/",
            "/health",
            "/api/triage/evaluate",
            "/api/monitoring/evaluate",
            "/api/patients",
            "/api/patients/{patient_id}",
        ):
            self.assertIn(path, openapi["paths"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
