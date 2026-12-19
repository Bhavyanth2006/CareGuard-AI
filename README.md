# CareGuard-AI — SmartTriage (Emergency Patient Support System)

A modern, responsive React + Vite + Tailwind CSS hackathon prototype demonstrating emergency casualty desk prioritization and human-in-the-loop staff review workflows.

> **Important Prototype Disclaimer:** SmartTriage is a **non-diagnostic clinical decision-support demonstration** powered by fictional patient data and simplified simulated rules. It does **not** diagnose medical conditions, does **not** use validated clinical triage thresholds, and does **not** replace qualified doctors or nurses. All final priority decisions remain under qualified staff control. Missing vital signs are displayed as `"Not Recorded"` and are **never assumed to be normal**.

## Features & Complete Workflow

`Patient Registration → Suggested Assessment → Priority Queue → Patient Monitoring → Reassessment → Staff Override → Audit History`

1. **Dashboard (`/`)**
   - 4 clickable KPI cards: Total Patients, Immediate Staff Review, Staff Reviewed, Awaiting Staff Review
   - Live queue status, live clock, Surge Mode indicator (~40 patients/hour)
   - Search by Patient ID, name, or complaint + urgency filter
   - Priority-ordered table of **40 simulated patients** (sorted by confirmed staff priority when overridden, otherwise by simulated demonstration priority)
   - Selected patient details panel + Recharts urgency distribution chart

2. **Patient Registration (`/register`)**
   - Auto-generated Patient ID
   - Allows missing fields (saved and displayed as `"Not Recorded"`, flagged with warnings)
   - Input validation for age, heart rate, blood pressure (`SYS/DIA`), SpO2, and body temperature
   - Live non-diagnostic suggested urgency preview
   - Persists immediately to `localStorage`

3. **Patient Monitoring (`/monitoring`)**
   - Search & select any patient
   - Current readings, previous reading history timeline, and Recharts vital-sign trends (Heart Rate, SpO2, Temperature)
   - Form to record new readings with previous vs latest comparison
   - Triggers **Reassessment Alerts** when readings change — confirmed staff overrides are **never silently overwritten**

4. **Staff Review (`/review`)**
   - Full patient summary, suggested urgency & triggered demo rules, missing information warnings, and previous staff decision
   - Staff priority override dropdown, staff member selector, mandatory reason text field, and confirmation dialog
   - Preserves original suggested priority separately and displays **`Staff Override Applied`**

5. **Audit History (`/audit`)**
   - Append-only log recording timestamp, Patient ID, previous suggested priority, new staff priority, reason for change, and staff member
   - Search, priority/action filtering, and CSV export

## Hackathon Demonstration Controls (Top Navbar)

- **Surge Mode Toggle**: Highlights high-volume casualty simulation (~40 patients/hour)
- **Simulate Patient Change**: Picks a fictional patient, alters readings, shows previous vs latest values, triggers a reassessment alert, and preserves any prior confirmed staff override
- **Load 40 Demo Patients**: Refreshes the queue with 40 fictional emergency desk arrivals
- **Reset Demo Data**: Clears `localStorage` changes and restores default demo data

## Getting Started

```bash
npm install
npm run dev
```

Open the local URL shown in the terminal (default `http://localhost:5173`).

### Production Build

```bash
npm run build
npm run preview
```

## Tech Stack

- React 18 & Vite 5
- React Router DOM 6
- Tailwind CSS 3
- Lucide React Icons
- Recharts
- Browser `localStorage` persistence
