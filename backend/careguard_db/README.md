# CareGuard AI — MongoDB Integration (`careguard_db`)

Drop-in PyMongo + MongoDB Atlas package for **CareGuard AI — Emergency Triage and Dynamic Patient Monitoring System**.
Does **not** modify any existing triage engine or frontend files.

## 1. Setup
```bash
pip install -r careguard_db/requirements.txt
cp careguard_db/.env.example .env
# Edit .env with your MongoDB Atlas URI and MONGODB_DB_NAME
```

> **Security:** Never commit `.env` or database credentials to GitHub.

## 2. Import All 40 Synthetic Patients (Idempotent)
Original 35 records (`data/synthetic_patients_seed.csv`) are preserved untouched.
The 5 additional records live separately in `data/synthetic_patients_extra_5.csv`.
Missing vital readings are stored as `null` (never `0` or `"normal"`).

```bash
python -m careguard_db.scripts.seed_patients
```

## 3. Run Smoke Test Against Atlas
```bash
python -m careguard_db.scripts.test_db_operations
```

## 4. FastAPI Integration Example
```python
from fastapi import FastAPI
from careguard_db import (
    ensure_indexes,
    close_client,
    get_all_patients,
    get_patient_by_id,
    insert_vital_reading,
    get_vital_reading_history,
    store_monitoring_evaluation,
    get_monitoring_history,
)

app = FastAPI()

@app.on_event("startup")
def startup():
    ensure_indexes()

@app.on_event("shutdown")
def shutdown():
    close_client()
```

## 5. Collections
- `patients` — unique index on `patient_id`; stores demographics, `initial_vitals`, and `source_metadata` (`original_news2_score`, `original_urgency_tier`).
- `vital_readings` — append-only historical readings (`patient_id` + `recorded_at` index).
- `monitoring_evaluations` — calculated evaluation results stored separately from original patient data.
