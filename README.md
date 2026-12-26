# MediTrack Lite

**Care. Clarify. Coordinate.**

MediTrack Lite is a modular full-stack Personal Health & Medication Companion built for **PS 07** that helps patients manage daily prescriptions, track live dose adherence, understand laboratory reports in plain multilingual language (**English · हिंदी · मराठी**), connect trusted family caregivers in read-only mode, and share a revocable QR **Personal Health Passport**.

> **Decision-Support & Medical Scope:** MediTrack Lite provides informational, plain-language summaries only. It is not a medical diagnosis, treatment plan, prescription engine, or substitute for professional medical advice. Always consult a qualified physician before changing medications or acting on lab results. All demo data is fictional.

---

## Problem Statement

Patients and family caregivers often struggle to maintain multi-dose daily medication schedules while facing diagnostic reports filled with technical jargon and unexplained reference ranges. Without a unified view, missed doses go unnoticed and clinic visits lose time reconstructing histories from scattered papers.

MediTrack Lite combines prescription schedule management, interactive adherence tracking, deterministic + optional LLM report analysis, read-only caregiver monitoring, and a revocable QR health summary on a single timeline.

---

## Signature Feature — Personal Health Passport (Revocable QR Summary)

* **What it is:** A patient-controlled, read-only health snapshot reachable through a scannable QR code at `/passport/<share_token>`. It displays active medications (name, dosage, timing, before/after food), profile context (blood group, allergies, emergency contact), recent flagged lab results (`High`, `Low`, `Critical`), and a persistent medical disclaimer.
* **Who it helps:** Patients visiting a new clinic, specialist, or emergency room—and elderly patients whose caregivers help coordinate care—who need to share an accurate summary without handing over their full account.
* **Why we built it:** Real consultations often waste minutes piecing together handwritten prescriptions and lab printouts. The QR Passport prioritizes privacy by design:
  * Encodes only a short revocable URL token (`secrets.token_urlsafe(16)`), never raw medical JSON.
  * Supports instant **Revoke / Regenerate** actions so previous tokens immediately return `404`.
  * Sends `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store` on public passport responses.

---

## Implemented Features

1. **Prescription Schedule Builder (`/schedule`)**
   * Full CRUD for medications including dosage (e.g., `500mg`), timing (`Morning`, `Afternoon`, `Night`), meal relationship (`Before food` / `After food`), and duration.
2. **Interactive Dose Adherence (`/dashboard`, `/schedule`)**
   * One-click `Taken` / `Missed` logging for scheduled doses with live daily adherence percentage calculation.
3. **Diagnostic Report Ingestion & AI Trigger (`/lab-analyzer`)**
   * Accepts pasted lab report text or `.txt`/`.pdf` uploads (`pypdf`) covering 10 common biomarkers (`Fasting Glucose`, `HbA1c`, `Total Cholesterol`, `Hemoglobin`, `Platelets`, `Vitamin D (25-OH)`, `TSH`, `Serum Creatinine`, `WBC Count`, `Vitamin B12`).
   * **Level 1 (Default):** Deterministic Python regex/reference-interval matching (`Normal`, `Low`, `High`, `Critical`) + offline structured glossary.
   * **Level 2 (Optional):** Synthesizes empathetic plain-language explanations via `GEMINI_API_KEY` or `OPENAI_API_KEY`, with automatic fallback to Level 1.
4. **Multilingual Medical Explainer (`EN | हिं | मर`)**
   * Instant, offline-ready structured biomarker explanations in English, Hindi (`हिंदी`), and Marathi (`मराठी`), with language-aware LLM synthesis when configured.
5. **Unified Health Timeline (`/timeline`)**
   * Chronological feed uniting scheduled doses, `Taken` / `Missed` adherence logs, and analyzed lab reports with status badges.
6. **Family Caregiver Mode (`/caregiver`)**
   * Patient-approved, strictly read-only caregiver view showing adherence percentage, highlighted `Missed` doses, and flagged lab markers—with backend permission checks returning `403 Forbidden` on prescription mutations.
7. **Authentication & REST API**
   * JWT-based authentication (`SimpleJWT`) separating patient and caregiver workflows across DRF endpoints.

---

## Technology Stack

* **Backend (`/backend`):** Python 3.13, Django 5.2, Django REST Framework, SimpleJWT, `django-cors-headers`, `pypdf`, WhiteNoise, Gunicorn
* **Frontend (`/frontend`):** React 18, Vite, Tailwind CSS, React Router, `lucide-react`, `qrcode.react`
* **Database:** SQLite for local development; PostgreSQL-ready via `DATABASE_URL`
* **AI & Glossary:** Level 1 deterministic rule engine + `biomarker_glossary.json` (`EN`/`HI`/`MR`), optional Gemini/OpenAI API enhancement

---

## Architecture Overview

* `backend/health/services/adherence.py` — Daily adherence aggregation and missed-dose summaries.
* `backend/health/services/lab_analyzer.py` — Biomarker extraction, reference-range tagging, Level 1 glossary lookup, and optional Level 2 LLM synthesis.
* `backend/health/services/biomarker_glossary.json` — Structured multilingual reference explanations.
* `backend/health/management/commands/seed_demo.py` — Idempotent fixture generator for demo patient, caregiver, schedules, logs, and reports.
* `frontend/src/pages/` — `Dashboard`, `Schedule`, `LabAnalyzer`, `Timeline`, `Caregiver`, `Passport`, `PublicPassport`, `Auth`.

---

## Project Structure

```text
meditrack-lite-app/
├── backend/
│   ├── config/
│   │   ├── settings.py
│   │   ├── urls.py
│   │   └── wsgi.py
│   ├── health/
│   │   ├── management/commands/seed_demo.py
│   │   ├── services/
│   │   │   ├── adherence.py
│   │   │   ├── biomarker_glossary.json
│   │   │   └── lab_analyzer.py
│   │   ├── models.py
│   │   ├── serializers.py
│   │   ├── tests.py
│   │   ├── urls.py
│   │   └── views.py
│   ├── .env.example
│   ├── Procfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Layout.jsx
│   │   │   ├── StatusBadge.jsx
│   │   │   ├── LanguageSwitcher.jsx
│   │   │   └── MedicalDisclaimer.jsx
│   │   ├── context/AuthContext.jsx
│   │   ├── lib/api.js
│   │   └── pages/
│   │       ├── Dashboard.jsx
│   │       ├── Schedule.jsx
│   │       ├── LabAnalyzer.jsx
│   │       ├── Timeline.jsx
│   │       ├── Caregiver.jsx
│   │       ├── Passport.jsx
│   │       ├── PublicPassport.jsx
│   │       └── Auth.jsx
│   ├── .env.example
│   ├── package.json
│   └── vercel.json
├── .gitignore
├── render.yaml
└── README.md
```

---

## Installation & Local Setup

### Windows (PowerShell)

**1. Backend (Django on port 8000)**
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python manage.py migrate
python manage.py seed_demo
python manage.py runserver 8000
```

**2. Frontend (React + Vite on port 5173)**
```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:5173`. Optional Level 2 AI synthesis activates automatically if `GEMINI_API_KEY` or `OPENAI_API_KEY` is set in `backend/.env`.

### Demo Account Credentials (Fictional Data)

| Role | Username | Password | Access Scope |
| :--- | :--- | :--- | :--- |
| Patient | `aarav_demo` | `Demo@1234` | Full access (Schedule, Dose Tracker, Lab Analyzer, Timeline, Caregiver Links, Health Passport QR) |
| Caregiver | `meera_caregiver` | `Demo@1234` | Read-only Caregiver Mode linked to `aarav_demo` |

---

## Automated Verification

```bash
# Backend tests
cd backend && python manage.py test

# Frontend production build
cd frontend && npm run build
```

---

## Deployment (Render + Vercel)

### Backend on Render
* Uses `render.yaml` and `backend/Procfile` with root directory set to `backend`.
* Configure `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=False`, `DJANGO_ALLOWED_HOSTS` (exact Render hostname or configured host list), `DATABASE_URL` (PostgreSQL), `CORS_ALLOWED_ORIGINS`, `PUBLIC_APP_URL`, and optional `GEMINI_API_KEY` / `OPENAI_API_KEY`.

### Frontend on Vercel
* Root directory: `frontend` | Build command: `npm run build` | Output directory: `dist`.
* `frontend/vercel.json` rewrites SPA routes including `/passport/:token`.
* Configure `VITE_API_BASE_URL` and `VITE_PUBLIC_APP_URL` to your deployed URLs before regenerating QR codes for mobile scans.

---

## Current Limitations

* **Non-Clinical Parser Scope:** Level 1 regex parsing targets 10 common biomarkers and may miss unconventional lab layouts or scanned image PDFs without OCR.
* **Single-Patient Passport Scope:** Shared tokens expose a point-in-time snapshot rather than granular per-section field toggles.
* **Local SQLite Default:** SQLite is intended for local development and demo runs; production deployments should use PostgreSQL.
* **Advisory Only:** No automated refill ordering, pharmacy dispatch, or clinical triage rules are included.

---

## Future Development Roadmap

* **OCR for Scanned Reports:** Add Tesseract/vision extraction for photographed lab sheets and image-only PDFs.
* **Smart Reminder Channels:** Web Push, SMS/WhatsApp dose nudges, and escalation alerts for repeated missed doses.
* **Granular Passport Controls:** Per-field sharing toggles, expiration timestamps, and access audit logs.
* **Longitudinal Biomarker Trends:** Multi-report charts tracking `HbA1c`, `TSH`, and lipid trajectories alongside doctor-visit PDF exports.
* **Expanded Regional Support:** Additional Indian languages and ABDM/FHIR-aligned export schemas.
