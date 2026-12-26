# MediTrack Lite — Personal Health & Med Companion

A full-stack web application built for **PS 07** that helps patients manage daily prescriptions, track live dose adherence, understand diagnostic lab reports in plain multilingual language (**English · हिंदी · मराठी**), connect trusted family caregivers in read-only mode, and share a revocable **QR Personal Health Passport**.

> **Medical Disclaimer:** MediTrack Lite provides informational, plain-language summaries only. It is **not** a medical diagnosis, treatment plan, or substitute for professional medical advice. Always consult a qualified physician before changing medications or acting on lab results. All demo data is fictional.

---

## Signature Feature

### Personal Health Passport (Revocable QR Summary)

- **What it is:** A patient-controlled, read-only health snapshot reachable through a scannable QR code at `/passport/<share_token>`. It shows active medications (name, dosage, timing, before/after food), key profile info (blood group, allergies, emergency contact), recent flagged lab results (`High`, `Low`, `Critical`), and a persistent medical disclaimer.
- **Who it helps:** Patients visiting a new clinic, specialist, or emergency room—and elderly patients whose caregivers help coordinate care—who need to share an accurate, up-to-date summary in seconds without carrying paper files or unlocking their full app.
- **Why we built it:** During real consultations, doctors often waste valuable minutes piecing together handwritten prescriptions and scattered lab reports. We built the QR Health Passport with privacy first:
  - The QR code encodes **only a short revocable URL token** (`secrets.token_urlsafe(16)`), **never raw medical JSON**.
  - Patients can **Revoke** or **Regenerate** the link at any time; old tokens immediately return `404`.
  - Public responses include `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`.

#### Supporting Custom Features
1. **Multilingual Medical Explainer (`EN | हिं | मर`):** Instant, offline-ready structured translations for 10 common biomarkers in **English**, **Hindi (हिंदी)**, and **Marathi (मराठी)** so families can understand results in their preferred language without jargon drift. Optionally enhanced by Gemini (`GEMINI_API_KEY`) or OpenAI (`OPENAI_API_KEY`) when configured, with automatic fallback to deterministic Level 1 rules.
2. **Family Caregiver Mode:** Patient-approved, strictly **read-only** caregiver access. Caregivers can see the linked patient's daily adherence percentage, highlighted **Missed** doses, and `High` / `Low` / `Critical` lab flags—while backend permissions block all prescription edits and deletions (`403 Forbidden`).

---

## Tech Stack

- **Backend (`/backend`):** Python 3.13, Django 5.2, Django REST Framework, SimpleJWT, `django-cors-headers`, `pypdf`, SQLite locally (PostgreSQL-ready via `DATABASE_URL`), WhiteNoise + Gunicorn for Render deployment.
- **Frontend (`/frontend`):** React 18, Vite, Tailwind CSS, React Router, `lucide-react`, `qrcode.react`.

### Supported Biomarkers (Level 1 Deterministic Rules + Offline EN/HI/MR Glossary)
Fasting Glucose, HbA1c, Total Cholesterol, Hemoglobin, Platelets, Vitamin D (25-OH), TSH, Serum Creatinine, WBC Count, Vitamin B12.

---

## Local Setup

### 1. Backend (Django on port `8000`)

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
python manage.py migrate
python manage.py seed_demo
python manage.py runserver 8000
```

> **Optional Level 2 AI Enhancement:** Add either `GEMINI_API_KEY` or `OPENAI_API_KEY` to `backend/.env`. If omitted, the app cleanly runs on the deterministic Level 1 rule engine and offline multilingual dictionary.

### 2. Frontend (React + Vite on port `5173`)

Open a second terminal:

```powershell
cd frontend
npm install
copy .env.example .env
npm run dev
```

Visit **http://localhost:5173**.

---

## Demo Account Credentials

Created automatically by `python manage.py seed_demo` (fictional data):

| Role | Username | Password | Access |
|---|---|---|---|
| **Patient** | `aarav_demo` | `Demo@1234` | Full access (Schedule, Dose Tracker, Lab Analyzer, Timeline, Caregiver Links, Health Passport QR) |
| **Caregiver** | `meera_caregiver` | `Demo@1234` | Read-only Caregiver Mode (linked to `aarav_demo`) |

---

## Automated Verification

```powershell
# Backend test suite
cd backend
python manage.py test

# Frontend production build check
cd frontend
npm run build
```

---

## Deployment (Render + Vercel)

### Backend on Render
- A `render.yaml` and `backend/Procfile` are included.
- Set root directory to `backend`.
- Environment variables:
  - `DJANGO_SECRET_KEY` (auto-generated or strong random value)
  - `DJANGO_DEBUG=False`
  - `DJANGO_ALLOWED_HOSTS=.onrender.com`
  - `DATABASE_URL` (PostgreSQL connection string from Render/Neon)
  - `CORS_ALLOWED_ORIGINS=https://your-app.vercel.app`
  - `PUBLIC_APP_URL=https://your-app.vercel.app`
  - Optional: `GEMINI_API_KEY` or `OPENAI_API_KEY`

### Frontend on Vercel
- Set root directory to `frontend`.
- Build command: `npm run build` | Output directory: `dist`.
- `frontend/vercel.json` handles SPA routing (including `/passport/:token`).
- Environment variables:
  - `VITE_API_BASE_URL=https://your-render-service.onrender.com`
  - `VITE_PUBLIC_APP_URL=https://your-app.vercel.app`

---

## Project Structure

```
meditrack-lite-app/
├── backend/
│   ├── config/                # Django settings, URLs, WSGI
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
│   │   ├── components/        # Layout, StatusBadge, LanguageSwitcher, MedicalDisclaimer
│   │   ├── context/           # AuthContext
│   │   ├── lib/               # API helper
│   │   └── pages/             # Dashboard, Schedule, LabAnalyzer, Timeline, Caregiver, Passport, PublicPassport, Auth
│   ├── .env.example
│   ├── package.json
│   └── vercel.json
├── .gitignore
├── render.yaml
└── README.md
```
