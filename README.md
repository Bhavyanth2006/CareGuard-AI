# CareGuard AI — Emergency Triage & Dynamic Patient Monitoring

CareGuard AI is an AI-assisted emergency department triage and patient monitoring system designed to help healthcare staff organize patient information, identify concerning vital-sign readings, monitor changes over time, and understand evaluation results.

The project combines a React frontend, a FastAPI backend, rule-based vital-sign evaluation, and Google Gemini-powered explanations.

> **Important:** CareGuard AI is an educational hackathon prototype. Its triage rules and thresholds are illustrative and have not been clinically validated. It is not a substitute for professional medical judgment. Healthcare staff must make all clinical decisions.

## Key Features

### Emergency Department Dashboard
- View and search the patient queue.
- Filter patients by priority.
- View patient summaries and monitoring activity.
- Display unevaluated or insufficient-information states explicitly (missing vitals render as `"Not recorded"` and are never assumed normal).

### Patient Records
- View patient demographics, complaints, and medical history.
- Review recorded vital signs.
- View backend evaluation results and warning indicators.
- Request AI-generated explanations of available evaluation information.

### Vital-Sign Monitoring
- Record respiratory rate, oxygen saturation (SpO2), systolic blood pressure, pulse, ACVPU, and temperature.
- Save patient-specific vital-sign snapshots.
- Evaluate new readings and compare them with previous evaluations.
- Identify newly triggered, continuing, and resolved warnings.
- Review chronological monitoring history and vital trends.

### AI-Powered Explanations
- Google Gemini integration for structured explanations of patient monitoring results.
- Patient-specific question-answering API implemented and tested in the backend.
- Responses separate observed facts, missing/unavailable information, interpretation, and uncertainty.
- Deterministic fallback responses when Gemini is unavailable or not configured.
- AI output is explanatory only and never replaces or overrides the backend's deterministic triage evaluation.

### Staff Review and Audit
- Staff priority review and override workflow.
- Record mandatory reasons for priority changes.
- Review append-only audit history and export available audit data.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 5, React Router DOM 6, Recharts, Lucide React, Tailwind CSS & CSS Variables |
| **Backend API** | FastAPI, Uvicorn, Pydantic v2, Python 3.11+ |
| **AI Integration** | Google GenAI SDK (`google-genai`), configured with `gemini-3.5-flash-lite` |
| **Data & Storage** | Thread-safe `InMemoryStore` seeded from synthetic CSVs (`careguard_db` repository adapters) |
| **Testing** | Python `unittest` (83 offline backend tests with mocked Gemini client) |

---

## Architecture

1. **Frontend (`src/`):** A React + Vite single-page application. All backend requests flow through `src/services/api.js` using `VITE_API_BASE_URL`. The UI never independently calculates clinical priority or fabricates missing vital signs.
2. **Backend API (`backend/app/api/`):** FastAPI routers for triage evaluation (`/api/triage`), monitoring (`/api/monitoring`), and patient management (`/api/patients`), with centralized error handling (`backend/app/errors.py`) and CORS configuration (`backend/app/main.py`).
3. **Deterministic Engines (`backend/app/triage/`, `backend/app/monitoring/`):** Rule-based evaluation of the 6 vital parameters (`respiratory_rate`, `spo2`, `systolic_bp`, `pulse`, `acvpu`, `temperature`), producing priority indicators (`HIGH`, `MEDIUM`, `LOW`, `INSUFFICIENT_DATA`), warning indicators, missing-field lists, and chronological change summaries.
4. **AI Explanation Service (`backend/app/services/gemini_explainer.py`):** Receives already-computed deterministic evaluations and bounded chronological history, calls Google Gemini for structured JSON explanations or grounded Q&A, and falls back to a deterministic summary if `GEMINI_API_KEY` is missing or the request fails/times out.
5. **Storage Layer (`backend/app/storage/`):** Uses `InMemoryStore` seeded on startup from 40 synthetic patient records in `backend/careguard_db/data/`.

---

## Project Structure

```text
E:\caregardian\
├── .env.example                 # Frontend environment variable template
├── .gitignore                   # Ignores .env, .env.*, node_modules/, dist/, .venv/
├── README.md                    # Project documentation
├── index.html                   # Vite HTML entry point
├── package.json                 # Frontend scripts and dependencies
├── vite.config.js               # Vite configuration
├── src\
│   ├── App.jsx                  # Application shell and BrowserRouter routes
│   ├── context\TriageContext.jsx
│   ├── components\              # Queue tables, vitals cards, VitalTrendChart, modals
│   ├── pages\                   # Dashboard, PatientDetails, Registration, Monitoring, MonitoringHistory, StaffReview, AuditHistory
│   └── services\api.js          # Centralized FastAPI client
└── backend\
    ├── .env.example             # Backend environment variable template
    ├── requirements.txt         # Python dependencies
    ├── app\
    │   ├── main.py              # FastAPI app, lifespan startup, CORS middleware
    │   ├── db_adapter.py        # Schema/document translation helpers
    │   ├── errors.py            # Custom domain exceptions & handlers
    │   ├── api\                 # triage.py, monitoring.py, patients.py
    │   ├── monitoring\          # Multi-reading comparison engine & schemas
    │   ├── services\            # gemini_explainer.py (AI explanations & Q&A + fallback)
    │   ├── storage\             # InMemoryStore & storage provider
    │   └── triage\              # Deterministic triage rules & schemas
    ├── careguard_db\            # Seed CSVs (40 synthetic patients) & MongoDB adapter modules
    └── tests\                   # Offline unittest suite (83 tests)
```

---

## Getting Started (Windows PowerShell)

### 1. Start the Backend (`E:\caregardian\backend`)

1. Navigate to the backend directory and activate the virtual environment:
   ```powershell
   cd E:\caregardian\backend
   .\.venv\Scripts\Activate.ps1
   ```
2. Install Python dependencies (if not already installed):
   ```powershell
   pip install -r requirements.txt
   ```
3. Create your local environment file from the template and add your Gemini API key (optional—deterministic fallback runs if omitted):
   ```powershell
   Copy-Item .env.example .env
   ```
4. Run the FastAPI server:
   ```powershell
   uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```
   - Health check: `http://127.0.0.1:8000/health`
   - Interactive API docs (Swagger UI): `http://127.0.0.1:8000/docs`

### 2. Start the Frontend (`E:\caregardian`)

1. Open a new PowerShell terminal in the repository root:
   ```powershell
   cd E:\caregardian
   ```
2. Create your local `.env` from `.env.example` (`VITE_API_BASE_URL=http://127.0.0.1:8000`):
   ```powershell
   Copy-Item .env.example .env
   ```
3. Install dependencies and start the Vite development server:
   ```powershell
   npm install
   npm run dev
   ```
4. Open `http://localhost:5173` in your browser.

---

## Important API Capabilities

| Method & Path | Purpose |
| :--- | :--- |
| `GET /health` | Backend health check (`{"status":"healthy","service":"CareGuard AI Backend"}`) |
| `GET /api/patients` | List patients with priority filtering, search, sorting, and pagination |
| `POST /api/patients` | Register a new synthetic/demo patient |
| `GET /api/patients/{patient_id}` | Retrieve patient details and latest evaluation |
| `PATCH /api/patients/{patient_id}` | Update permitted mutable patient fields |
| `POST /api/patients/{patient_id}/readings` | Submit a new vital-sign snapshot and run monitoring evaluation |
| `GET /api/patients/{patient_id}/readings` | Retrieve chronological vital-sign reading history |
| `GET /api/patients/{patient_id}/evaluations` | Retrieve chronological monitoring evaluation history |
| `POST /api/triage/evaluate` | Stateless deterministic triage evaluation |
| `POST /api/monitoring/evaluate` | Stateless deterministic monitoring comparison |
| `POST /api/patients/{patient_id}/explain` | Generate a structured Gemini (or fallback) explanation for the latest stored evaluation (integrated in Patient Details UI) |
| `POST /api/patients/{patient_id}/ask` | Answer a staff question grounded strictly in the patient's record (implemented and tested in backend API; no dedicated frontend Q&A UI yet) |

> Note: Both `/explain` and `/ask` require at least one stored monitoring evaluation (`POST /api/patients/{patient_id}/readings` or registration with initial vitals); otherwise the backend returns HTTP `409 Conflict`.

---

## AI Configuration and Fallback

- Configured via environment variables in `backend/.env` (or platform env vars):
  - `GEMINI_API_KEY` — Google Gemini API key.
  - `GEMINI_MODEL` — Configured as `gemini-3.5-flash-lite` in `backend/.env.example` (defaults to `gemini-2.5-flash` in code if `GEMINI_MODEL` is unset).
  - `GEMINI_TIMEOUT_MS` — Request timeout in milliseconds (default `10000`, minimum `1000`).
- **Strict Separation:** Gemini only summarizes and explains already-computed deterministic evaluations and bounded chronological history (`MAX_HISTORY_ITEMS = 10`). It cannot alter priorities, modify warnings, invent missing readings, or recommend treatments.
- **Deterministic Fallback:** If `GEMINI_API_KEY` is missing, or if Gemini times out, errors, or returns invalid JSON, `gemini_explainer.py` automatically returns a structured deterministic fallback matching the exact same response schema (`source: "fallback"`, `ai_generated: false`).

---

## Data and Storage

- **Current Storage:** The application currently runs with **in-memory storage only** (`CAREGUARD_STORAGE_BACKEND=in_memory` in `backend/app/storage/provider.py`).
- **Synthetic Seed Data:** On startup, `InMemoryStore` seeds **40 synthetic patients** from:
  - `backend/careguard_db/data/synthetic_patients_seed.csv`
  - `backend/careguard_db/data/synthetic_patients_extra_5.csv`
- **Persistence Note:** All new patients, vital readings, and monitoring evaluations are stored in RAM and reset when the backend process restarts. While `backend/careguard_db/` contains MongoDB Atlas schemas and repository modules for future integration, MongoDB persistence is **not** currently active (`CAREGUARD_STORAGE_BACKEND=mongodb` raises `DatabaseUnavailableError`).

---

## Testing

### Backend Offline Test Suite
All 83 backend tests run offline using Python's standard `unittest` framework (Gemini calls are mocked; no live Gemini or MongoDB connections are made):

```powershell
cd E:\caregardian\backend
.\.venv\Scripts\python.exe -m unittest discover -s tests
```

### Frontend Production Build Check
```powershell
cd E:\caregardian
npm run build
```

---

## Security Notes

- **Secret Hygiene:** `.env`, `backend/.env`, and `backend/careguard_db/.env` are excluded via `.gitignore` and must never be committed to version control. Only `.env.example` templates are tracked.
- **CORS Allowlist:** `backend/app/main.py` restricts cross-origin requests to explicit origins (`DEFAULT_ALLOWED_ORIGINS` + `CAREGUARD_CORS_ORIGINS`) and filters out wildcard `*` origins.
- **Prompt-Injection Isolation:** Patient-provided fields (`chief_complaint`, `medical_history`) and staff Q&A questions are isolated in structured JSON payloads as untrusted data, and all AI outputs are schema-validated with Pydantic before returning.
- **Clinical Safety:** Missing vital signs remain `None` / `"Not recorded"` throughout the pipeline and are never coerced to `0` or assumed normal.

---

## Project Purpose

CareGuard AI was built for a healthcare/AI hackathon to demonstrate how deterministic, auditable clinical triage rules can be paired with grounded LLM explanations and dynamic multi-reading monitoring—keeping human clinicians in control while making AI behavior transparent, bounded, and safe.
