# MediTrack Lite

### Care. Clarify. Coordinate.

MediTrack Lite is a modular full-stack **Personal Health & Medication Companion** built for **PS 07** (*Medication Schedule & Clinical Report Explainer*). It helps patients organize daily prescriptions, track live dose adherence, understand laboratory reports in plain multilingual language (**English · हिंदी · मराठी**), grant read-only visibility to trusted family caregivers, and share a revocable **QR Personal Health Passport** with clinicians.

> **Medical Disclaimer:** MediTrack Lite provides informational, plain-language summaries only. It is **not** a medical diagnosis, treatment plan, prescription engine, or substitute for professional medical advice. Always consult a qualified physician before changing medications or acting on lab results. All demo data is fictional.

---

## Live Application

| Component | Hosting | URL |
|---|---|---|
| **Frontend (React + Vite)** | Render Static Site | https://meditrack-lite-app-1.onrender.com |
| **Backend API (Django + DRF)** | Render Web Service | https://meditrack-lite-app.onrender.com |
| **Health Check** | Render Web Service | https://meditrack-lite-app.onrender.com/api/health/ |
| **Database** | Render PostgreSQL | Managed via `DATABASE_URL` |

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Problem Statement](#problem-statement)
3. [Objectives](#objectives)
4. [Key Features](#key-features)
5. [Technology Stack](#technology-stack)
6. [System Architecture](#system-architecture)
7. [Frontend Architecture](#frontend-architecture)
8. [Backend Architecture](#backend-architecture)
9. [Database Design & Core Models](#database-design--core-models)
10. [API Overview](#api-overview)
11. [Authentication & Security](#authentication--security)
12. [Duplicate-Account Prevention](#duplicate-account-prevention)
13. [Caregiver Mode](#caregiver-mode)
14. [Personal Health Passport (Signature Feature)](#personal-health-passport-signature-feature)
15. [Multilingual Medical Explainer](#multilingual-medical-explainer)
16. [Medicine Schedule & In-App Dose Reminders](#medicine-schedule--in-app-dose-reminders)
17. [Installation & Local Setup](#installation--local-setup)
18. [Environment Variables](#environment-variables)
19. [Running Frontend & Backend](#running-frontend--backend)
20. [Demo Accounts](#demo-accounts)
21. [Deployment Architecture (Render)](#deployment-architecture-render)
22. [Testing & Verified Results](#testing--verified-results)
23. [Current Limitations](#current-limitations)
24. [Future Enhancements](#future-enhancements)
25. [Disclaimer & Acknowledgements](#disclaimer--acknowledgements)

---

## Project Overview

Managing multiple daily medications while interpreting English-only diagnostic reports is stressful for patients and families. MediTrack Lite brings prescription scheduling, real-time `Taken` / `Missed` adherence tracking, deterministic and optional AI-assisted lab explanations, read-only caregiver monitoring, and a privacy-first QR snapshot together in one responsive web application.

The project is built to run locally with zero external dependencies (SQLite + deterministic Level 1 lab engine) and deploys cleanly to Render (Static Site + Web Service + PostgreSQL).

---

## Problem Statement

Patients and caregivers frequently face three everyday gaps:

- **Multi-dose confusion:** Juggling `Morning`, `Afternoon`, and `Night` medicines with `Before food` / `After food` instructions leads to missed doses and no clear daily adherence view.
- **Clinical jargon barriers:** Diagnostic lab reports are commonly printed in English with dense abbreviations and numeric reference ranges that are hard for patients and elderly family members to interpret.
- **Fragmented clinic handoffs:** Sharing an accurate list of active medications and recent abnormal lab values during consultations or emergencies often relies on loose papers or memory.

---

## Objectives

1. Simplify prescription scheduling and daily adherence tracking with instant percentage updates.
2. Explain common lab biomarkers in calm, plain, non-diagnostic language across **English, Hindi, and Marathi**.
3. Keep numerical classification strictly deterministic (Python rule engine) so optional LLM synthesis can never alter lab values or statuses.
4. Enable safe, patient-approved, read-only **Family Caregiver Mode** without risking accidental prescription edits.
5. Provide a revocable **QR Personal Health Passport** that encodes only a short URL token—never raw medical data.

---

## Key Features

- **Prescription Schedule Builder (`/schedule`):** Full CRUD for medications (name, dosage, `Morning`/`Afternoon`/`Night` timings, `Before food`/`After food`, start date, duration in days or end date, notes, active status).
- **Interactive Dose Adherence (`/`):** Today's scheduled doses with one-click `Taken` and `Missed` buttons, live daily adherence percentage, and a 7-day adherence trend bar chart.
- **Diagnostic Lab Report Analyzer (`/lab-analyzer`):** Supports pasted text and `.txt`/`.pdf` uploads (`pypdf`) across **10 common biomarkers** (*Fasting Glucose, HbA1c, Total Cholesterol, Hemoglobin, Platelets, Vitamin D (25-OH), TSH, Serum Creatinine, WBC Count, Vitamin B12*).
- **Multilingual Medical Explainer (`EN | हिं | मर`):** Instant offline JSON explanations and medical disclaimers in English, Hindi, and Marathi, with optional Level 2 LLM phrasing via Gemini or OpenAI REST APIs.
- **Unified Health Timeline (`/timeline`):** Reverse-chronological feed combining scheduled doses, logged adherence events (`Taken` / `Missed`), and analyzed lab reports sorted by `(event_date, timestamp)`.
- **Family Caregiver Mode (`/caregiver`):** Patient-approved read-only dashboard displaying linked patients' daily adherence %, highlighted 7-day missed doses, and flagged biomarkers (`Low`/`High`/`Critical`).
- **Personal Health Passport (`/passport` & `/passport/:token`):** Scannable SVG QR code pointing to a revocable read-only snapshot with active medications, allergies, blood group, emergency contact, flagged labs, and disclaimer.
- **Standard Auth + Duplicate-Account Prevention (`/login`):** Username/password registration, login, and logout backed by SimpleJWT, with case-insensitive duplicate username/email protection enforced in both application code and PostgreSQL/SQLite.
- **AI Health Insights Assistant (`/insights`):** Patient-scoped summaries, multi-report biomarker trend tracking, plain-language explanations, tailored doctor-visit questions, and contextual Q&A grounded strictly in real records. Uses optional `GEMINI_API_KEY` or `OPENAI_API_KEY` with an explicitly labeled **Local Rule-Based Insights** fallback when unconfigured.
- **Smart Medicine Scanner (`Schedule` modal):** In-browser package photo OCR (`tesseract.js`) and native `BarcodeDetector` (where supported), with mandatory editable user verification before adding to the prescription schedule (never auto-prescribes).
- **Medication Adherence Analytics (`/analytics`):** Real database-backed 7-, 14-, and 30-day adherence KPIs, Recharts responsive line & bar visualizations, per-medication breakdown, medication/date filters, and recorded dose history.
- **Medicine Refill Prediction (`/schedule` & `/`):** Optional supply tracking (`quantity_available`, `doses_per_intake`, `low_stock_threshold_days`) computing remaining days, estimated refill date, stock status (`ok` / `low` / `critical` / `empty`), and low-stock watchlist alerts.
- **Smart Caregiver Alert System (`/caregiver`):** Deduplicated in-app caregiver alerts for missed doses, flagged lab results, and low-stock supplies — strictly gated by active `CaregiverLink` consent.
- **Notification Center (`/notifications` + header bell):** Centralized unread badge, quick dropdown, category filters (`reminder`, `missed_dose`, `caregiver_alert`, `refill`, `health_update`), mark-read, mark-all-read, and clear-read controls.
- **Downloadable Health Summary (PDF):** Pure-Python `reportlab` export (`GET /api/reports/health-summary.pdf/`) with patient profile, medication schedule, refill summary, 7/30-day adherence table + embedded vector bar chart, lab summaries, recent activity, authorized caregivers, disclaimer, and `Page X of Y` numbering.
- **Global Dark Mode & Light Mode:** Tailwind class-based theming across every page, card, modal, form, badge, chart, and navigation bar (persisted in `localStorage` + respects system preference).
- **Global Multilingual Interface (`EN | हिं | मर`):** Site-wide English, Hindi, and Marathi UI translation context (`I18nContext`) synced with `UserProfile.preferred_language` without resetting page state.
- **Mobile Responsiveness & Lightweight PWA Metadata:** Verified zero horizontal overflow from `390×844` mobile to desktop, plus `frontend/public/manifest.json` (`theme-color` and standalone metadata).

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite 6, Tailwind CSS 3 (`darkMode: "class"`), React Router 6, `lucide-react`, `qrcode.react`, `recharts`, `tesseract.js` |
| **Backend** | Python 3.13, Django 5.2, Django REST Framework, `django-cors-headers`, `python-dotenv`, `reportlab` |
| **Authentication** | `djangorestframework-simplejwt` (access + refresh tokens with rotation) |
| **Database** | SQLite (local development) · PostgreSQL via `DATABASE_URL` + `dj-database-url` + `psycopg[binary]` (Render production) |
| **Document Parsing & PDF** | `pypdf` (`.pdf` text extraction), `reportlab` (downloadable PDF Health Summary) + UTF-8/latin-1 `.txt` decoding |
| **Optional Level 2 AI** | Python stdlib `urllib` calls to Google Gemini REST API (`GEMINI_API_KEY`) or OpenAI Chat Completions (`OPENAI_API_KEY`) |
| **Hosting & Serving** | Render Static Site (frontend), Render Web Service with Gunicorn + WhiteNoise (backend), Render PostgreSQL |

---

## System Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│  React 18 + Vite + Tailwind CSS  (Render Static Site / :5173 local)  │
│  Routes: /login · / · /schedule · /lab-analyzer · /timeline          │
│          /caregiver · /passport · /passport/:token (public)          │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS REST + JWT Bearer
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Django 5.2 + DRF + SimpleJWT  (Render Web Service / :8000 local)    │
│  • Role guards (Caregiver write -> HTTP 403)                         │
│  • Duplicate account checks (account_exists -> HTTP 400)             │
│  • Public Passport headers (noindex/nofollow, no-store, 404 revoked) │
└───────────────┬───────────────────────────────────┬──────────────────┘
                │                                   │
                ▼                                   ▼
┌───────────────────────────────┐   ┌──────────────────────────────────┐
│  Lab & Adherence Services     │   │  PostgreSQL (Render) / SQLite    │
│  • Level 1: pypdf + regex +   │   │  • auth_user (CI unique indexes) │
│    EN/HI/MR JSON glossary     │   │  • UserProfile & share_token     │
│  • Level 2 (optional):        │   │  • Medication & DoseLog          │
│    Gemini / OpenAI summary    │   │  • LabReport & BiomarkerResult   │
│  • Daily adherence calculator │   │  • CaregiverLink                 │
└───────────────────────────────┘   └──────────────────────────────────┘
```

---

## Frontend Architecture

```text
frontend/
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── vite.config.js
├── vercel.json                      # Legacy SPA rewrite config (Render uses render.yaml)
├── .env.example
└── src/
    ├── main.jsx                     # React root & BrowserRouter + AuthProvider
    ├── App.jsx                      # Route declarations & ProtectedRoute wrapper
    ├── index.css                    # Tailwind directives & shared button/card/input utilities
    ├── lib/
    │   └── api.js                   # Fetch wrapper with JWT storage, refresh retry, and error parsing
    ├── context/
    │   └── AuthContext.jsx          # Auth state (login, register, logout, /auth/me/ hydration)
    ├── components/
    │   ├── Layout.jsx               # Responsive sidebar + mobile drawer navigation
    │   ├── LanguageSwitcher.jsx     # EN | हिं | मर switcher
    │   ├── MedicalDisclaimer.jsx    # Persistent EN/HI/MR safety banner
    │   └── StatusBadge.jsx          # Color-coded semantic status badges
    └── pages/
        ├── AuthPage.jsx             # Sign In / Create Account, duplicate warning banner, demo buttons
        ├── DashboardPage.jsx        # Adherence KPIs, today's doses, 7-day bars, lab flags
        ├── SchedulePage.jsx         # Medication CRUD builder (read-only notice for caregivers)
        ├── LabAnalyzerPage.jsx      # Paste/upload report analyzer, Level 1/2 badge, history
        ├── TimelinePage.jsx         # Unified reverse-chronological feed with category filters
        ├── CaregiverPage.jsx        # Patient link approvals & caregiver read-only dashboard
        ├── PassportPage.jsx         # QR code generator (qrcode.react), copy/open/regenerate/revoke
        └── PublicPassportPage.jsx   # Unauthenticated mobile-friendly /passport/:token page
```

---

## Backend Architecture

```text
backend/
├── manage.py
├── Procfile
├── requirements.txt
├── .env.example
├── config/
│   ├── settings.py                  # Env-driven config, DB URL parsing, CORS, SimpleJWT, WhiteNoise
│   ├── urls.py                      # /admin/, /api/health/, and /api/ include
│   └── wsgi.py
└── health/
    ├── admin.py                     # Django admin registrations
    ├── apps.py
    ├── models.py                    # Core relational models
    ├── serializers.py               # DRF validation, normalization & response shaping
    ├── views.py                     # API endpoints, permission guards, timeline & passport builders
    ├── urls.py                      # DRF router + explicit API routes
    ├── tests.py                     # Automated unit & API tests (10 tests)
    ├── migrations/
    │   ├── 0001_initial.py
    │   └── 0002_case_insensitive_user_uniqueness.py
    ├── management/commands/
    │   └── seed_demo.py             # Idempotent fictional demo data command
    └── services/
        ├── adherence.py             # Daily schedule generation & live adherence %
        ├── lab_analyzer.py          # pypdf/txt extraction, regex parser, Level 1 & Level 2 pipeline
        └── biomarker_glossary.json  # Offline EN/HI/MR explanations & disclaimers (10 biomarkers)
```

---

## Database Design & Core Models

| Model | Table | Key Fields & Relationships |
|---|---|---|
| `auth.User` | `auth_user` | Built-in Django user model (`id`, `username`, `email`, hashed `password`, `is_active`). Protected by custom case-insensitive functional unique indexes via `health.0002_case_insensitive_user_uniqueness`. |
| `UserProfile` | `health_userprofile` | 1-to-1 with `User`; `role` (`patient` \| `caregiver`), `full_name`, `preferred_language` (`en` \| `hi` \| `mr`), `blood_group`, `allergies`, `emergency_contact`, unique nullable `share_token`, `passport_enabled`, `passport_updated_at`. |
| `CaregiverLink` | `health_caregiverlink` | ForeignKeys to `patient` and `caregiver`; `relationship`, `status` (`active` \| `revoked`), `approved_at`. Unique `(patient, caregiver)`. |
| `Medication` | `health_medication` | ForeignKey to `patient`; `name`, `dosage`, `timings` (JSON list), `meal_relation` (`before_food` \| `after_food`), `start_date`, `end_date`, `notes`, `is_active`. |
| `DoseLog` | `health_doselog` | ForeignKeys to `patient` and `medication`; `dose_date`, `timing`, `status` (`taken` \| `missed`), `note`, `logged_at`. Unique `(medication, dose_date, timing)`. |
| `LabReport` | `health_labreport` | ForeignKey to `patient`; `title`, `source_type` (`paste` \| `txt` \| `pdf`), `raw_text`, `analysis_level` (`level1` \| `level2`), `llm_provider`, `ai_summary` (JSON), `report_date`. |
| `BiomarkerResult` | `health_biomarkerresult` | ForeignKey to `LabReport`; `code`, `name`, `value`, `unit`, `ref_low`, `ref_high`, `ref_display`, `status` (`Normal` \| `Low` \| `High` \| `Critical`), `explanations` (EN/HI/MR JSON). |

### Notable Migration: `health.0002_case_insensitive_user_uniqueness`
- Runs a **read-only pre-check** (`check_no_ci_duplicates`) before creating indexes so existing duplicate records are never silently deleted or modified.
- Creates cross-DB (SQLite and PostgreSQL) functional unique indexes:
  - `auth_user_username_ci_idx` on `LOWER(username)`
  - `auth_user_email_ci_idx` on `LOWER(email) WHERE email <> ''`

---

## API Overview

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health/` | Public | Service health check (`{"status": "ok", "service": "meditrack-lite-api"}`) |
| `POST` | `/api/auth/register/` | Public | Register patient or caregiver (returns JWT pair + profile, or `400 account_exists`) |
| `POST` | `/api/auth/login/` | Public | Username + password login (returns JWT access + refresh tokens + profile) |
| `POST` | `/api/auth/refresh/` | Public | Refresh expired JWT access token |
| `GET`, `PATCH` | `/api/auth/me/` | JWT | Retrieve or update authenticated user profile |
| `GET` | `/api/dashboard/summary/` | JWT | Patient KPIs, today's doses, 7-day trend, recent lab flags (caregiver delegates to caregiver summary) |
| `GET` | `/api/doses/today/?date=YYYY-MM-DD` | Patient | Scheduled doses and live adherence % for a date |
| `POST` | `/api/doses/log/` | Patient | Mark dose `taken` or `missed` and return updated daily adherence |
| `GET`, `POST` | `/api/medications/` | JWT / Patient write | List prescriptions (caregivers see linked patients); create (patient only, caregiver gets `403`) |
| `GET`, `PATCH`, `PUT`, `DELETE` | `/api/medications/<id>/` | JWT / Patient write | Retrieve, update, or delete prescription (caregivers blocked with `403`) |
| `GET` | `/api/lab-reports/meta/` | JWT | Disclaimers (EN/HI/MR), sample report text, Level 2 LLM availability |
| `POST` | `/api/lab-reports/analyze/` | Patient | Analyze pasted text or `.txt`/`.pdf` upload (`multipart/form-data` or JSON) |
| `GET` | `/api/lab-reports/` | JWT | List analyzed reports (caregivers see linked patients' reports) |
| `GET`, `DELETE` | `/api/lab-reports/<id>/` | JWT / Patient delete | Retrieve or delete a lab report |
| `POST` | `/api/lab-reports/<id>/enhance/` | Patient | Optionally generate Level 2 LLM summary for a selected language |
| `GET` | `/api/timeline/` | JWT | Unified reverse-chronological feed of doses, adherence logs, and lab reports |
| `GET` | `/api/passport/me/` | Patient | Current QR share URL, token, enabled state, and doctor-view preview |
| `POST` | `/api/passport/regenerate/` | Patient | Generate a new `share_token` (invalidating the previous link immediately) |
| `POST` | `/api/passport/revoke/` | Patient | Clear `share_token` and disable public access immediately |
| `GET` | `/api/public/passport/<token>/` | Public | Read-only snapshot (`404` if revoked/invalid; `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store`) |
| `GET`, `POST` | `/api/caregiver/links/` | JWT / Patient create | List links or authorize a caregiver username (read-only) |
| `DELETE` | `/api/caregiver/links/<id>/` | Patient | Revoke a caregiver link |
| `GET` | `/api/caregiver/dashboard/` | JWT | Caregiver read-only view of linked patient adherence, missed doses, and flagged labs |
| `PATCH` | `/api/medications/<id>/supply/` | Patient | Update available quantity, doses per intake, and low-stock threshold (triggers refill check) |
| `GET` | `/api/analytics/adherence/?range=7d\|14d\|30d&medication_id=` | JWT | Real DB-backed adherence analytics, daily series, per-medication stats, and history |
| `GET` | `/api/insights/summary/?lang=en\|hi\|mr` | Patient | AI Health Insights summary, recorded facts, trends, doctor questions (optional LLM + local fallback) |
| `POST` | `/api/insights/ask/` | Patient | Contextual Q&A grounded strictly in the patient's own records |
| `GET` | `/api/reports/health-summary.pdf/` | JWT | Downloadable ReportLab PDF Health Summary (patient or active caregiver) |
| `GET` | `/api/notifications/` | JWT | Paginated Notification Center feed with `unread_count`, category & unread filters |
| `POST` | `/api/notifications/<id>/read/` | JWT | Mark single notification read |
| `POST` | `/api/notifications/read-all/` | JWT | Mark all notifications read |
| `DELETE` | `/api/notifications/<id>/` | JWT | Delete single notification |
| `DELETE` | `/api/notifications/clear/` | JWT | Clear read notifications |

---

## Authentication & Security

- **Standard Authentication:** Username and password login using Django's built-in password hashing and validators (`UserAttributeSimilarity`, `MinimumLength`, `CommonPassword`, `NumericPassword`). No email-based password recovery or username recovery is included.
- **JWT Sessions:** SimpleJWT issues `12-hour` access tokens and `7-day` refresh tokens with rotation enabled (`api.js` transparently refreshes expired access tokens once on `401`). Logging out clears stored tokens client-side.
- **Strict Role Isolation:** All medication, dose, lab-report mutation, and passport-management endpoints call `_ensure_patient()`, returning `HTTP 403 Forbidden` to caregiver accounts.
- **Passport Token Hygiene:** Tokens use `secrets.token_urlsafe(16)`. Public responses send `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`. Revoked or regenerated links immediately return `HTTP 404`.
- **CORS & Upload Safety:** Explicit `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` allowlists; upload limit capped at `5 MB`.

---

## Duplicate-Account Prevention

During registration (`POST /api/auth/register/`):

1. `username` is trimmed and checked case-insensitively (`username__iexact`).
2. `email` (when provided) is trimmed, lowercased, and checked case-insensitively (`email__iexact`).
3. Database-level unique indexes from **`health.0002_case_insensitive_user_uniqueness`** protect `auth_user` even against simultaneous concurrent sign-ups.
4. `RegisterView` wraps creation in `transaction.atomic()` and catches `IntegrityError`, returning a consistent HTTP `400` payload:
   ```json
   {
     "code": "account_exists",
     "field": "email",
     "detail": "An account with this email already exists. Please sign in."
   }
   ```
5. The frontend (`AuthPage.jsx`) catches `code === "account_exists"` and displays an inline warning banner with a direct **Sign In** button.

---

## Caregiver Mode

Patients can authorize a trusted family member by username inside **Caregiver Mode (`/caregiver`)** and revoke access at any time.

- **What caregivers can view:** Linked patient's today adherence percentage, highlighted **Missed Doses (last 7 days)** (with a non-double-dose safety note), read-only prescriptions, analyzed lab reports, timeline, and flagged biomarkers (`Low` / `High` / `Critical`).
- **What caregivers cannot do:** Create, edit, or delete prescriptions, log doses, analyze/delete reports, or view/revoke/regenerate the patient's QR Health Passport (`HTTP 403`).

---

## Personal Health Passport (Signature Feature)

- **What it is:** A patient-controlled, mobile-friendly, read-only health snapshot at `/passport/<share_token>`, rendered as a scannable SVG QR code via `qrcode.react`.
- **What doctors see:** Patient name, blood group, known allergies, emergency contact, active medications (`name`, `dosage`, `timings`, `Before food` / `After food`, notes), recent flagged lab results (`Low`, `High`, `Critical`), multilingual disclaimer (`EN | हिं | मर`).
- **Why it is private:**
  - The QR code encodes **only the short share URL** (`VITE_PUBLIC_APP_URL/passport/<share_token>`), **never raw medical JSON**.
  - Patients can **Regenerate** (invalidates old token) or **Revoke** (disables link immediately) at any time.
  - Public responses carry `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`.

---

## Multilingual Medical Explainer

Available inside **Lab Analyzer** and **Public Health Passport** via the `EN | हिं | मर` switcher:

- **Level 1 (Default & Offline-Reliable):** Deterministic Python regex parses 10 biomarkers (handling comma-formatted counts and Indian `lakh` notation for platelets), compares values against printed or standard adult reference ranges, and tags `Normal`, `Low`, `High`, or `Critical`. Structured English, Hindi, and Marathi explanations are served instantly from `backend/health/services/biomarker_glossary.json`.
- **Level 2 (Optional Enhancement):** When `GEMINI_API_KEY` or `OPENAI_API_KEY` is configured in `backend/.env`, the backend calls the provider REST API using the selected language code **strictly to phrase already-verified Python results** empathetically. If unset or failing, it falls back seamlessly to Level 1 without changing any value or status.

---

## Medicine Schedule & In-App Dose Reminders

MediTrack Lite helps patients follow their daily routine through **in-app schedule reminders and adherence tracking**:

- Medications are organized into clear daily slots: **`Morning`**, **`Afternoon`**, and **`Night`**, each paired with **`Before food`** or **`After food`** guidance and active date ranges.
- The **Dashboard** surfaces today's scheduled doses with `Pending`, `Taken`, and `Missed` badges and one-click logging that updates the daily adherence rate immediately.
- **Caregiver Mode** highlights any `Missed` doses recorded over the past 7 days alongside a safety reminder not to double-dose.

> **Scope note:** Automated background push notifications, SMS, email, and WhatsApp reminder alerts are **not** currently implemented in this repository (they are listed under [Future Enhancements](#future-enhancements)).

---

## Installation & Local Setup

### Prerequisites
- Python `3.13`
- Node.js & npm
- Git

### 1. Clone the repository
```bash
git clone https://github.com/atharvwankhade15-asta/meditrack-lite-app.git
cd meditrack-lite-app
```

### 2. Backend setup
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python manage.py migrate
python manage.py seed_demo
```

### 3. Frontend setup
```powershell
cd frontend
npm install
Copy-Item .env.example .env
```

---

## Environment Variables

### Backend (`backend/.env` — see `backend/.env.example`)

| Variable | Required | Default / Example | Purpose |
|---|---|---|---|
| `DJANGO_SECRET_KEY` | Production | Random string | Django cryptographic signing key |
| `DJANGO_DEBUG` | Optional | `True` (local) / `False` (prod) | Debug mode |
| `DJANGO_ALLOWED_HOSTS` | Production | `localhost,127.0.0.1` / `.onrender.com` | Allowed host headers |
| `DATABASE_URL` | Production | *(empty = SQLite)* | PostgreSQL connection URL |
| `CORS_ALLOWED_ORIGINS` | Production | `http://localhost:5173,http://127.0.0.1:5173` | Allowed frontend origins |
| `PUBLIC_APP_URL` | Optional | `http://localhost:5173` | Base frontend URL for passport preview payload |
| `GEMINI_API_KEY` | Optional | *(empty)* | Enables Level 2 Gemini summary synthesis |
| `GEMINI_MODEL` | Optional | `gemini-2.0-flash` | Gemini model ID |
| `OPENAI_API_KEY` | Optional | *(empty)* | Enables Level 2 OpenAI summary synthesis |
| `OPENAI_MODEL` | Optional | `gpt-4o-mini` | OpenAI model ID |

### Frontend (`frontend/.env` — see `frontend/.env.example`)

| Variable | Required | Default / Example | Purpose |
|---|---|---|---|
| `VITE_API_BASE_URL` | Yes | `http://127.0.0.1:8000` (local) / `https://meditrack-lite-app.onrender.com` (prod) | Backend API base URL (no trailing slash) |
| `VITE_PUBLIC_APP_URL` | Yes | `http://localhost:5173` (local) / `https://meditrack-lite-app-1.onrender.com` (prod) | Base URL encoded inside QR Health Passport links |

---

## Running Frontend & Backend

Open two terminals:

```powershell
# Terminal 1 — Django API (http://127.0.0.1:8000)
cd backend
.\venv\Scripts\python.exe manage.py runserver 8000

# Terminal 2 — React + Vite UI (http://localhost:5173)
cd frontend
npm run dev
```

Visit **http://localhost:5173**.

---

## Demo Accounts

Seeded idempotently by `python manage.py seed_demo` (all records are **fictional**):

| Role | Username | Password | Access |
|---|---|---|---|
| **Patient** | `aarav_demo` | `Demo@1234` | Full access (Schedule, Dose Tracker, Lab Analyzer, Timeline, Caregiver Links, QR Passport) |
| **Caregiver** | `meera_caregiver` | `Demo@1234` | Read-only Caregiver Mode (linked to `aarav_demo`) |

> **Warning:** Demo credentials are public for demonstration only. Do not store real personal health data in these accounts.

---

## Deployment Architecture (Render)

Configured in [render.yaml](render.yaml) with **`autoDeploy: true`** on branch `main`:

1. **Backend — Render Web Service (`meditrack-lite-app`)**
   - Root Directory: `backend`
   - Build: `pip install -r requirements.txt && python manage.py collectstatic --noinput && python manage.py migrate --noinput`
   - Start: `python manage.py seed_demo && gunicorn config.wsgi:application --bind 0.0.0.0:$PORT --workers 2`
   - Static files served by WhiteNoise; PostgreSQL connected via `DATABASE_URL`.
2. **Frontend — Render Static Site (`meditrack-lite-app-1`)**
   - Root Directory: `frontend`
   - Build: `npm install && npm run build`
   - Publish Directory: `dist`
   - SPA Rewrite: `/*` → `/index.html` (ensures deep links like `/schedule` and `/passport/<token>` load directly).
3. **Database — Render PostgreSQL (`meditrack-lite-db`)**
   - Connected automatically via `DATABASE_URL` in `render.yaml`.

> **Render Free-Tier Note:** Free Web Services sleep after inactivity; the first request after sleep may take ~30–50+ seconds while the service wakes up. Free PostgreSQL instances also carry storage and retention limits—always back up important data.

---

## Testing & Verified Results

Run locally:

```bash
# Backend checks, migrations, and unit/API tests
cd backend
python manage.py check
python manage.py showmigrations health
python manage.py test health

# Frontend production build
cd frontend
npm run build
```

**Latest verified results (`feature/meditrack-ai-upgrade`):**

- `python manage.py check` — `System check identified no issues (0 silenced).`
- `python manage.py showmigrations health` — `[X] 0001_initial`, `[X] 0002_case_insensitive_user_uniqueness`, `[X] 0003_ai_upgrade_models`
- `python manage.py test health` — **`15/15` tests passed** (all 10 existing tests preserved + 5 new tests covering refill prediction & supply updates, real-data adherence analytics & filtering, smart caregiver alert deduplication & notification center isolation, AI Insights local fallback & patient isolation, and ReportLab PDF generation/auth).
- `npm run build` — succeeded cleanly (`tesseract.js` lazy-loaded into its own chunk; zero errors).
- **Live Browser QA (`1280×800` desktop + `390×844` mobile):** Zero console errors, zero failed network requests (`HTTP >= 400`), zero horizontal overflow across Dashboard, Analytics, AI Insights, Schedule/Scanner, Notifications, and Caregiver Mode in both Light & Dark themes and `EN | हिं | मर`.
- *(Note: `frontend/package.json` does not currently include an automated frontend test script.)*

---

## Current Limitations

- Level 1 regex extraction targets 10 common biomarkers; scanned/image-only PDFs without embedded text require manual paste until OCR is added.
- Passport links share a single snapshot without per-field toggles, automatic expiration timers, or access-log audits.
- No automated background Web Push, SMS, email, or WhatsApp reminders are implemented yet.
- Level 2 AI synthesis requires an optional `GEMINI_API_KEY` or `OPENAI_API_KEY`; Level 1 works fully offline without any key.

---

## Future Enhancements

- OCR support (e.g., Tesseract / Vision API) for scanned paper reports and handwritten prescriptions.
- Automated dose reminder notifications (Web Push API / SMS / WhatsApp) with snooze support.
- Granular Health Passport sharing controls (per-section toggles, expiry durations, access history).
- Multi-report longitudinal biomarker trend charts and downloadable clinician PDF summaries.
- Additional Indian regional languages and consent-based ABDM/FHIR export compatibility.

---

## Disclaimer & Acknowledgements

MediTrack Lite is an educational hackathon project built for **PS 07** (*Medication Schedule & Clinical Report Explainer*). All sample profiles, medications, and diagnostic values are **fictional**. It does not diagnose diseases, prescribe treatments, or advise dosage changes. Always consult a qualified healthcare professional for medical decisions.

Built with open-source technologies: **Django**, **Django REST Framework**, **SimpleJWT**, **React**, **Vite**, **Tailwind CSS**, **qrcode.react**, **lucide-react**, and **pypdf**.
