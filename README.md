# CareGuard AI — Emergency Triage and Dynamic Patient Monitoring System

A clinical emergency department triage queue and patient monitoring frontend built with React, Vite, and CSS variables.

> **Decision support only. Staff make the final decision.** Missing vital signs are displayed as `"Not recorded"` and are never assumed normal.

## Features

1. **Emergency Department Queue (`/`)**
   - Compact summary counts: Total patients, High priority, Medium priority, Low priority, Insufficient data
   - Compact, priority-ordered queue table showing Priority badge, Patient ID, Age, Chief complaint, one-line Reason, Waiting time, Review status (`Overridden` tag when overridden by staff), and View details action
   - Search by Patient ID or complaint, priority filter, and Recent monitoring activity table

2. **Patient Record (`/patients/:patientId`)**
   - Structured clinical sections: Patient information, Chief complaint, Medical history, Arrival information, Current vital readings (`Respiratory rate`, `SpO2`, `Systolic blood pressure`, `Pulse`, `ACVPU`, `Temperature`), Backend evaluation, Warning indicators, and AI explanation (clinical summary)
   - Missing readings always display as `"Not recorded"`

3. **Register Patient (`/register`)**
   - Standard form with labels above inputs and per-field validation
   - Submits intake data to `POST /api/triage/evaluate` via `src/services/api.js`
   - If the backend is unavailable, saves the record honestly as `Insufficient data` / `Not recorded` without calculating priority in React

4. **Record Vitals (`/monitoring`) & Monitoring History (`/monitoring-history`)**
   - Searchable patient selector and 6-vital submission form wired to `POST /api/monitoring/evaluate`
   - Displays loading state, backend connection errors, previous vs. latest evaluation comparison, and newly triggered / continuing / resolved warnings
   - Chronological monitoring history comparing previous and latest readings and evaluations
   - Never silently overwrites prior staff priority decisions

5. **Override Priority (`/review`) & Audit History (`/audit`)**
   - Staff priority override form with staff member selector, mandatory `"Reason for change"`, and confirmation modal
   - Append-only audit log with search, priority filter, and CSV export
   - Browser `localStorage` persistence

## Setup Instructions

1. Copy `.env.example` to `.env` and set the backend URL if needed:
   ```env
   VITE_API_BASE_URL=http://127.0.0.1:8000
   ```
2. Install dependencies and run the development server:
   ```bash
   npm install
   npm run dev
   ```
3. Build for production:
   ```bash
   npm run build
   npm run preview
   ```
