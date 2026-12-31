# MediTrack Lite

### Care. Clarify. Coordinate.

MediTrack Lite is a modular full-stack Personal Health & Medication Companion built for PS 07. It helps patients manage daily prescriptions, track dose adherence, understand laboratory reports in plain multilingual language (English · हिंदी · मराठी), connect trusted family caregivers in read-only mode, and share a revocable QR Personal Health Passport.

> **Medical Disclaimer:** MediTrack Lite provides informational, plain-language summaries only. It is not a medical diagnosis, treatment plan, prescription engine, or substitute for professional medical advice. Always consult a qualified physician before changing medications or acting on lab results. All demo data is fictional.

---

## Problem Statement

Patients and family caregivers often struggle to maintain multi-dose daily medication schedules while facing diagnostic reports filled with technical jargon and unexplained reference ranges. Without a unified view, missed doses can go unnoticed and clinic visits may require reconstructing histories from scattered papers.

MediTrack Lite combines prescription schedule management, interactive adherence tracking, deterministic and optional AI-powered report analysis, read-only caregiver monitoring, and a revocable QR health summary on a single timeline.

---

## Live Deployment

The application is deployed using **Render**.

| Component | Hosting | URL |
|---|---|---|
| Frontend | Render Static Site | https://meditrack-lite-app-1.onrender.com |
| Backend API | Render Web Service | https://meditrack-lite-app.onrender.com |
| Database | Render PostgreSQL | Configured through Render |

**Open the application:**  
https://meditrack-lite-app-1.onrender.com

The frontend communicates with the Django REST API hosted separately on Render.

---

## Signature Feature — Personal Health Passport

The Personal Health Passport provides a patient-controlled, read-only health snapshot accessible through a scannable QR code at `/passport/<share_token>`.

It displays:
- Active medications, dosage, timing, and meal relationship.
- Profile context such as blood group, allergies, and emergency contact.
- Recent flagged laboratory results (`High`, `Low`, `Critical`).
- A persistent medical disclaimer.

### Privacy Features

- Uses a short, revocable URL token instead of exposing raw medical JSON.
- Supports instant Revoke and Regenerate actions.
- Previous tokens become inaccessible after revocation.
- Public passport responses use `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`.

---

## Implemented Features

1. **Prescription Schedule Builder (`/schedule`)**
   - Create, view, update, and delete medication schedules.
   - Supports dosage, timing, meal relationship, and duration.

2. **Interactive Dose Adherence (`/dashboard`, `/schedule`)**
   - One-click `Taken` and `Missed` dose logging.
   - Calculates daily adherence percentage.

3. **Diagnostic Report Analyzer (`/lab-analyzer`)**
   - Accepts pasted laboratory report text or `.txt` and `.pdf` uploads.
   - Supports 10 common biomarkers, including Fasting Glucose, HbA1c, Total Cholesterol, Hemoglobin, Platelets, Vitamin D, TSH, Serum Creatinine, WBC Count, and Vitamin B12.
   - Level 1: Deterministic Python-based extraction and reference-interval matching.
   - Level 2: Optional AI-generated plain-language explanations with automatic fallback to Level 1.

4. **Multilingual Medical Explainer**
   - Provides explanations in English, Hindi, and Marathi.
   - Supports language-aware AI synthesis when configured.

5. **Unified Health Timeline (`/timeline`)**
   - Displays scheduled doses, adherence logs, and analyzed laboratory reports chronologically.

6. **Family Caregiver Mode (`/caregiver`)**
   - Provides patient-approved, read-only monitoring.
   - Displays adherence information, missed doses, and flagged laboratory markers.
   - Backend permission checks prevent caregivers from modifying prescriptions.

7. **Authentication and REST API**
   - JWT-based authentication using SimpleJWT.
   - Separate patient and caregiver workflows.

8. **Duplicate Account Check on Sign Up & Combined "Can't Sign In?" Recovery (`/login`, `/forgot-credentials`, `/reset-password`)**
   - Registration enforces case-insensitive uniqueness on both `username` and non-empty `email` via application checks **and** database-level functional unique indexes (`0002_case_insensitive_user_uniqueness.py`), handling concurrent `IntegrityError` races safely.
   - Duplicate sign-ups return HTTP `400` with `{ "code": "account_exists", "field": "username" | "email", "detail": "..." }`, and the UI shows a theme-matched banner with direct **Sign In** and **Forgot username or password?** links (pre-filling `?email=`).
   - Free, self-service account recovery powered by Django's built-in `default_token_generator` (no paid services required).
   - `POST /api/auth/forgot-credentials/` sends a single email containing both a **username reminder** and a single-use, 1-hour password reset link (`${FRONTEND_URL}/reset-password?uid=<uid>&token=<token>`).
   - `POST /api/auth/reset-password-confirm/` validates the token and Django password strength rules before updating the password and invalidating the token.
   - Security protections: always returns the same generic HTTP `200` message even when email delivery fails, applies scoped DRF rate limiting (`5/hour` forgot-credentials, `10/hour` reset-password-confirm), sends `Cache-Control: no-store`, and uses `console.EmailBackend` automatically when no email provider is configured locally.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router |
| Backend | Python 3.13, Django 5.2, Django REST Framework |
| Authentication | SimpleJWT |
| Database | PostgreSQL on Render; SQLite for local development |
| Deployment | Render Static Site, Render Web Service |
| AI Integration | Optional Gemini API / OpenAI API |
| Other Libraries | pypdf, WhiteNoise, Gunicorn, lucide-react, qrcode.react |

---

## Architecture Overview

- `backend/health/services/adherence.py` — Daily adherence aggregation and missed-dose summaries.
- `backend/health/services/lab_analyzer.py` — Biomarker extraction, reference-range tagging, glossary lookup, and optional AI synthesis.
- `backend/health/services/biomarker_glossary.json` — Structured multilingual biomarker explanations.
- `backend/health/management/commands/seed_demo.py` — Demo data generator for patient, caregiver, schedules, logs, and reports.
- `frontend/src/pages/` — Dashboard, Schedule, Lab Analyzer, Timeline, Caregiver, Passport, Public Passport, and Authentication pages.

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
│   │   ├── context/
│   │   ├── lib/
│   │   └── pages/
│   ├── .env.example
│   ├── package.json
│   └── vercel.json
├── .gitignore
├── render.yaml
└── README.md
```

---

## Installation and Local Setup

### Prerequisites

- Python 3.13
- Node.js and npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/atharvwankhade15-asta/meditrack-lite-app.git
cd meditrack-lite-app
```

### 2. Set up the backend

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

The Django backend runs at `http://localhost:8000`.

### 3. Set up the frontend

Open another terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

The React frontend runs at `http://localhost:5173`.

Configure the frontend `.env` with the local backend API URL as specified in `frontend/.env.example`.

Optional Level 2 AI synthesis can be enabled by configuring `GEMINI_API_KEY` or `OPENAI_API_KEY` in `backend/.env`. The deterministic Level 1 analyzer remains available without an AI API key.

---

## Demo Account Credentials

The following accounts use fictional demonstration data.

| Role | Username | Password | Access |
|---|---|---|---|
| Patient | `aarav_demo` | `Demo@1234` | Full application access |
| Caregiver | `meera_caregiver` | `Demo@1234` | Read-only caregiver access |

The caregiver account is linked to the demo patient account.

**Note:** These are public demo credentials, not production credentials. Do not use them for real personal health information.

---

## Automated Verification

### Backend Tests

```bash
cd backend
python manage.py test
```

### Frontend Production Build

```bash
cd frontend
npm run build
```

Run these commands after making code changes to verify the backend tests and frontend production build.

---

## Deployment — Render

MediTrack Lite uses Render for frontend hosting, backend hosting, and PostgreSQL database hosting.

### 1. Backend — Render Web Service

- **Service type:** Web Service
- **Root Directory:** `backend`
- **Environment:** Python
- **Build Command:**

```bash
pip install -r requirements.txt && python manage.py collectstatic --noinput && python manage.py migrate --noinput
```

- **Start Command:**

```bash
python manage.py seed_demo && gunicorn config.wsgi:application --bind 0.0.0.0:$PORT
```

The demo seeding command is intended for the project's fictional demo data. Ensure it remains safe to rerun before using this startup configuration in another environment.

Configure the following environment variables in Render:

| Variable | Purpose |
|---|---|
| `DJANGO_SECRET_KEY` | Django secret key |
| `DJANGO_DEBUG` | Set to `False` |
| `DJANGO_ALLOWED_HOSTS` | Allowed backend hostnames |
| `DATABASE_URL` | Render PostgreSQL connection string |
| `CORS_ALLOWED_ORIGINS` | Allowed frontend origin |
| `PUBLIC_APP_URL` | Public frontend URL |
| `FRONTEND_URL` | Base URL for password reset links (`https://meditrack-lite-app-1.onrender.com` in prod, `http://localhost:5173` locally) |
| `RESEND_API_KEY` | Optional HTTPS API key (port 443) for production recovery emails on Render Free Tier |
| `EMAIL_HOST` | SMTP host for non-blocked environments (default: `smtp.gmail.com`) |
| `EMAIL_PORT` | SMTP port (default: `587`) |
| `EMAIL_USE_TLS` | Enable TLS (`True`) |
| `EMAIL_HOST_USER` | Optional SMTP username (e.g., Gmail address) |
| `EMAIL_HOST_PASSWORD` | Optional Gmail App Password (16-char app password, never your main password) |
| `DEFAULT_FROM_EMAIL` | Optional sender email address (defaults to `EMAIL_HOST_USER`) |
| `GEMINI_API_KEY` | Optional Gemini integration |
| `OPENAI_API_KEY` | Optional OpenAI integration |

**Free Email Recovery & Render Free-Tier SMTP Limitation:**
- **Important:** Render Free Web Services block outbound SMTP ports `25`, `465`, and `587`, so Gmail SMTP will **not** connect on Render's free tier.
- **Production (HTTPS API over port 443):** Configure `RESEND_API_KEY` and a verified `DEFAULT_FROM_EMAIL` in Render. The backend uses Resend's REST API over HTTPS (`443`) using Python's stdlib `urllib` (no extra paid SDK required). If `RESEND_API_KEY` is not yet configured in Render, real production email delivery is not yet enabled (API responses remain safely generic HTTP `200`).
- **Local development:** Leave `RESEND_API_KEY` and SMTP credentials empty — Django automatically uses `console.EmailBackend` and prints the username reminder + reset link straight to the terminal.
- **Non-Render / Paid SMTP hosts:** `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, and `EMAIL_HOST_PASSWORD` (e.g., Gmail App Password) work automatically where outbound SMTP is allowed. Never commit secrets to Git.
- **Note on throttling:** Rate limiting uses Django's built-in `LocMemCache` (zero Redis required), which is per worker process.

For the current deployment, the frontend origin is:

```text
https://meditrack-lite-app-1.onrender.com
```

### 2. Database — Render PostgreSQL

- Create or connect a PostgreSQL database through Render.
- Configure the backend's `DATABASE_URL` using the database connection string.
- Run Django migrations during deployment.
- Use PostgreSQL for the deployed application rather than the local SQLite database.

### 3. Frontend — Render Static Site

- **Service type:** Static Site
- **Root Directory:** `frontend`
- **Build Command:**

```bash
npm install && npm run build
```

- **Publish Directory:**

```text
dist
```

Configure these frontend environment variables:

```env
VITE_API_BASE_URL=https://meditrack-lite-app.onrender.com
VITE_PUBLIC_APP_URL=https://meditrack-lite-app-1.onrender.com
```

Configure a rewrite rule for React Router routes:

| Source | Destination | Action |
|---|---|---|
| `/*` | `/index.html` | Rewrite |

This allows frontend routes such as `/dashboard`, `/schedule`, `/forgot-credentials`, `/reset-password`, and `/passport/...` to work when opened directly.

### 4. Auto-Deploy on Push to `main`

- Both the backend Web Service (`meditrack-lite-app`) and frontend Static Site (`meditrack-lite-app-1`) are configured with `autoDeploy: true` in `render.yaml`.
- Every push to the `main` branch automatically triggers a fresh Render build and deploy for both services.

### 5. Live Application URLs

- **Frontend:** https://meditrack-lite-app-1.onrender.com
- **Backend:** https://meditrack-lite-app.onrender.com

Open the frontend URL to use MediTrack Lite.

### Render Free-Tier Notes

- Free Render web services may sleep after a period of inactivity.
- The first request after the backend has slept may take longer while the service starts.
- Free database plans have usage and availability limitations. Check Render's current plan documentation and keep backups of important data.

---

## Current Limitations

- **Non-Clinical Parser Scope:** Level 1 regex parsing targets 10 common biomarkers and may miss unconventional laboratory layouts or scanned PDFs without OCR.
- **Single-Patient Passport Scope:** Shared tokens expose a point-in-time snapshot rather than granular per-section field controls.
- **Local SQLite Default:** SQLite is intended for local development; the deployed application uses PostgreSQL.
- **Advisory Only:** No automated refill ordering, pharmacy dispatch, or clinical triage rules are included.
- **Optional AI Dependency:** AI-generated explanations require a configured API key. The deterministic analyzer provides the fallback.

---

## Future Development Roadmap

- OCR support for scanned laboratory reports and image-only PDFs.
- Smart reminders through Web Push, SMS, or WhatsApp.
- Granular Passport controls with per-field sharing, expiry timestamps, and access logs.
- Longitudinal biomarker trend charts.
- Additional Indian language support and ABDM/FHIR-aligned export formats.

---

## Disclaimer

MediTrack Lite is an educational and informational project. It does not provide medical diagnosis or treatment recommendations. All demonstration information is fictional. Users should consult qualified healthcare professionals for medical decisions.
