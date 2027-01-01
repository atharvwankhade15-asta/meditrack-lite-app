"""AI Health Insights Assistant grounded strictly in the patient's real records.

- Uses optional GEMINI_API_KEY or OPENAI_API_KEY when configured.
- Always distinguishes recorded facts from generated observations.
- Falls back cleanly to transparent, deterministic local insights if no AI key is
  set or if the external API fails/times out (never fabricates AI responses).
- Strictly non-diagnostic: never prescribes or advises dosage changes.
"""

import json
import logging
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from ..models import BiomarkerResult, LabReport, Medication
from .adherence import get_daily_schedule_and_adherence
from .lab_analyzer import BIOMARKER_SPECS, get_disclaimer

logger = logging.getLogger(__name__)

SPEC_BY_CODE = {s["code"]: s for s in BIOMARKER_SPECS}

LANG_LABELS = {"en": "English", "hi": "Hindi (हिंदी)", "mr": "Marathi (मराठी)"}

DOCTOR_QUESTIONS_BY_CODE = {
    "fasting_glucose": "Should I repeat my fasting glucose test or monitor blood sugar patterns over the next few weeks?",
    "hba1c": "How does my HbA1c compare with my daily routine, and when should I schedule my next 3-month check?",
    "total_cholesterol": "Would a full lipid panel (HDL, LDL, triglycerides) help give a clearer picture of heart health?",
    "hemoglobin": "Could diet, hydration, or additional tests like ferritin/iron help explain this hemoglobin reading?",
    "platelets": "Should we repeat a CBC to confirm whether this platelet count change is temporary?",
    "vitamin_d": "What safe sunlight, dietary, or monitored supplementation options fit my Vitamin D level?",
    "tsh": "Would checking Free T3 and Free T4 alongside symptoms help clarify this TSH result?",
    "creatinine": "Could hydration, recent exercise, or current medicines affect my creatinine, and what is my eGFR?",
    "wbc": "Does a differential count help clarify whether my immune system is reacting to something temporary?",
    "vitamin_b12": "Would dietary adjustments or B12 evaluation be helpful for this Vitamin B12 level?",
}


def _collect_patient_context(patient, language: str = "en") -> dict:
    """Gather ONLY the authenticated patient's real records."""
    today = timezone.localdate()
    meds = list(Medication.objects.filter(patient=patient, is_active=True))
    reports = list(
        LabReport.objects.filter(patient=patient)
        .prefetch_related("results")
        .order_by("report_date", "created_at")
    )

    # Adherence stats (7-day & 30-day)
    taken_7 = total_7 = missed_7 = 0
    for offset in range(7):
        day = get_daily_schedule_and_adherence(patient, today - timedelta(days=offset))
        taken_7 += day["taken_count"]
        missed_7 += day["missed_count"]
        total_7 += day["total_doses"]

    taken_30 = total_30 = missed_30 = 0
    for offset in range(30):
        day = get_daily_schedule_and_adherence(patient, today - timedelta(days=offset))
        taken_30 += day["taken_count"]
        missed_30 += day["missed_count"]
        total_30 += day["total_doses"]

    adherence_7 = round((taken_7 / total_7) * 100) if total_7 else None
    adherence_30 = round((taken_30 / total_30) * 100) if total_30 else None

    # Group biomarkers by code chronologically for trend detection
    history_by_code = defaultdict(list)
    for rep in reports:
        for res in rep.results.all():
            history_by_code[res.code].append(
                {
                    "report_id": rep.id,
                    "report_title": rep.title,
                    "date": rep.report_date.isoformat(),
                    "name": res.name,
                    "value": res.value,
                    "unit": res.unit,
                    "ref_display": res.ref_display,
                    "status": res.status,
                    "explanations": res.explanations,
                }
            )

    trends = []
    latest_flagged = []
    glossary_cards = []
    doctor_questions = []

    for code, entries in history_by_code.items():
        latest = entries[-1]
        spec = SPEC_BY_CODE.get(code)
        exp = (latest.get("explanations") or {}).get(language) or (
            latest.get("explanations") or {}
        ).get("en") or {}

        delta = None
        direction = "single_reading"
        if len(entries) >= 2:
            prev = entries[-2]
            delta = round(latest["value"] - prev["value"], 2)
            if delta > 0:
                direction = "increased"
            elif delta < 0:
                direction = "decreased"
            else:
                direction = "stable"

        trends.append(
            {
                "code": code,
                "name": latest["name"],
                "unit": latest["unit"],
                "latest_value": latest["value"],
                "latest_date": latest["date"],
                "latest_status": latest["status"],
                "ref_display": latest["ref_display"],
                "previous_value": entries[-2]["value"] if len(entries) >= 2 else None,
                "previous_date": entries[-2]["date"] if len(entries) >= 2 else None,
                "delta": delta,
                "direction": direction,
                "readings_count": len(entries),
            }
        )

        if latest["status"] != "Normal":
            latest_flagged.append(latest)
            if code in DOCTOR_QUESTIONS_BY_CODE:
                doctor_questions.append(
                    {
                        "topic": latest["name"],
                        "status": latest["status"],
                        "question": DOCTOR_QUESTIONS_BY_CODE[code],
                    }
                )
        if spec or exp:
            glossary_cards.append(
                {
                    "code": code,
                    "name": latest["name"],
                    "status": latest["status"],
                    "plain_meaning": exp.get("what_it_measures", ""),
                    "observation": exp.get("summary", ""),
                    "why_consult": exp.get("why_consult", ""),
                }
            )

    # Low-stock refill facts
    low_stock_meds = []
    for m in meds:
        est = m.get_refill_estimate()
        if est["tracked"] and est["stock_status"] in ("low", "critical", "empty"):
            low_stock_meds.append(
                {
                    "name": m.name,
                    "dosage": m.dosage,
                    "quantity_available": est["quantity_available"],
                    "days_remaining": est["days_remaining"],
                    "stock_status": est["stock_status"],
                }
            )

    if adherence_7 is not None and missed_7 > 0:
        doctor_questions.append(
            {
                "topic": "Medication Adherence",
                "status": "Attention",
                "question": (
                    f"I missed {missed_7} scheduled dose(s) over the past 7 days. "
                    "Are there tips to simplify my schedule safely?"
                ),
            }
        )

    if not doctor_questions:
        doctor_questions.append(
            {
                "topic": "Routine Review",
                "status": "Normal",
                "question": "Are my current medications and latest lab readings on track for my next routine checkup?",
            }
        )

    return {
        "active_medications_count": len(meds),
        "active_medications": [
            {
                "name": m.name,
                "dosage": m.dosage,
                "timings": m.sorted_timings(),
                "meal_label": m.get_meal_relation_display(),
            }
            for m in meds
        ],
        "low_stock_meds": low_stock_meds,
        "reports_count": len(reports),
        "latest_report_title": reports[-1].title if reports else None,
        "latest_report_date": reports[-1].report_date.isoformat() if reports else None,
        "adherence_7d": adherence_7,
        "adherence_30d": adherence_30,
        "taken_7d": taken_7,
        "missed_7d": missed_7,
        "total_7d": total_7,
        "trends": trends,
        "latest_flagged": latest_flagged,
        "glossary_cards": glossary_cards,
        "doctor_questions": doctor_questions[:6],
    }


def _call_optional_llm(prompt: str) -> tuple[str | None, str]:
    """Call configured Gemini or OpenAI API over HTTPS. Returns (text, provider) or (None, '')."""
    gemini_key = getattr(settings, "GEMINI_API_KEY", "").strip()
    openai_key = getattr(settings, "OPENAI_API_KEY", "").strip()

    try:
        if gemini_key:
            model = getattr(settings, "GEMINI_MODEL", "gemini-2.0-flash") or "gemini-2.0-flash"
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model}:generateContent?key={gemini_key}"
            )
            payload = {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.2, "maxOutputTokens": 450},
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return data["candidates"][0]["content"]["parts"][0]["text"].strip(), "gemini"

        if openai_key:
            model = getattr(settings, "OPENAI_MODEL", "gpt-4o-mini") or "gpt-4o-mini"
            url = "https://api.openai.com/v1/chat/completions"
            payload = {
                "model": model,
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "You are MediTrack Lite's cautious health literacy assistant. "
                            "Use ONLY the provided recorded facts. Never diagnose, prescribe, "
                            "or suggest changing/stopping doses or double-dosing."
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.2,
                "max_tokens": 450,
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {openai_key}",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return data["choices"][0]["message"]["content"].strip(), "openai"
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError) as exc:
        logger.warning("AI Insights LLM call failed (%s); falling back locally.", type(exc).__name__)

    return None, ""


def _build_local_overview(ctx: dict) -> str:
    parts = []
    if ctx["active_medications_count"]:
        parts.append(
            f"You have {ctx['active_medications_count']} active medication(s) on your schedule."
        )
    else:
        parts.append("No active medications are scheduled yet.")

    if ctx["adherence_7d"] is not None:
        parts.append(
            f"Over the past 7 days, your logged adherence is {ctx['adherence_7d']}% "
            f"({ctx['taken_7d']} taken, {ctx['missed_7d']} missed out of {ctx['total_7d']} scheduled)."
        )

    if ctx["reports_count"]:
        flagged = ctx["latest_flagged"]
        if flagged:
            names = ", ".join(f"{f['name']} ({f['status']})" for f in flagged[:5])
            parts.append(
                f"Across {ctx['reports_count']} analyzed lab report(s), the latest results show "
                f"{len(flagged)} biomarker(s) outside standard reference intervals: {names}."
            )
        else:
            parts.append(
                f"Across {ctx['reports_count']} analyzed lab report(s), all latest biomarkers fall within standard reference intervals."
            )
    else:
        parts.append("Upload or paste a lab report in Lab Analyzer to unlock biomarker explanations and trend comparisons.")

    if ctx["low_stock_meds"]:
        names = ", ".join(m["name"] for m in ctx["low_stock_meds"][:3])
        parts.append(f"Supply reminder: {names} may need a refill check soon based on your entered quantities.")

    return " ".join(parts)


def _format_facts_for_prompt(ctx: dict) -> str:
    lines = [
        f"Active medications ({ctx['active_medications_count']}): "
        + (", ".join(f"{m['name']} {m['dosage']} ({'/'.join(m['timings'])}, {m['meal_label']})" for m in ctx["active_medications"]) or "None"),
        f"7-day adherence: {ctx['adherence_7d']}% ({ctx['taken_7d']} taken / {ctx['missed_7d']} missed / {ctx['total_7d']} total)",
        f"30-day adherence: {ctx['adherence_30d']}%",
        f"Lab reports count: {ctx['reports_count']} (latest: {ctx['latest_report_title'] or 'None'} on {ctx['latest_report_date'] or 'N/A'})",
    ]
    if ctx["trends"]:
        lines.append("Latest biomarkers & trends:")
        for t in ctx["trends"]:
            extra = (
                f" (was {t['previous_value']} on {t['previous_date']}, delta {t['delta']:+g})"
                if t["previous_value"] is not None
                else ""
            )
            lines.append(
                f"- {t['name']}: {t['latest_value']} {t['unit']} [Ref {t['ref_display']}] => {t['latest_status']}{extra}"
            )
    if ctx["low_stock_meds"]:
        lines.append(
            "Low stock: "
            + ", ".join(f"{m['name']} ({m['quantity_available']} left, ~{m['days_remaining']} days)" for m in ctx["low_stock_meds"])
        )
    return "\n".join(lines)


def build_health_insights(patient, language: str = "en") -> dict:
    """Return structured, permission-scoped Health Insights for the given patient."""
    lang = language if language in ("en", "hi", "mr") else "en"
    ctx = _collect_patient_context(patient, language=lang)
    ai_configured = bool(
        getattr(settings, "GEMINI_API_KEY", "").strip()
        or getattr(settings, "OPENAI_API_KEY", "").strip()
    )

    overview = _build_local_overview(ctx)
    mode = "local_fallback"
    provider = "local"

    if ai_configured and (ctx["reports_count"] > 0 or ctx["active_medications_count"] > 0):
        prompt = (
            f"Based ONLY on the patient's recorded facts below, write a concise, empathetic "
            f"3–4 sentence plain-language summary in {LANG_LABELS[lang]}. "
            f"Clearly distinguish recorded numbers from observations. Never diagnose, prescribe, "
            f"or recommend changing/stopping doses.\n\n{_format_facts_for_prompt(ctx)}"
        )
        llm_text, used = _call_optional_llm(prompt)
        if llm_text:
            overview = llm_text
            mode = "ai_enhanced"
            provider = used

    return {
        "mode": mode,
        "provider": provider,
        "ai_configured": ai_configured,
        "generated_at": timezone.now().isoformat(),
        "recorded_facts": {
            "active_medications_count": ctx["active_medications_count"],
            "reports_count": ctx["reports_count"],
            "adherence_7d": ctx["adherence_7d"],
            "adherence_30d": ctx["adherence_30d"],
            "missed_7d": ctx["missed_7d"],
            "flagged_count": len(ctx["latest_flagged"]),
            "low_stock_count": len(ctx["low_stock_meds"]),
            "latest_report_title": ctx["latest_report_title"],
            "latest_report_date": ctx["latest_report_date"],
        },
        "overview": overview,
        "trends": ctx["trends"],
        "glossary_cards": ctx["glossary_cards"],
        "doctor_questions": ctx["doctor_questions"],
        "low_stock_meds": ctx["low_stock_meds"],
        "disclaimer": get_disclaimer(lang),
    }


def _answer_locally(question: str, ctx: dict, language: str = "en") -> str:
    """Transparent keyword-grounded answer built strictly from recorded patient facts."""
    q = question.lower()

    # Check if user asked about a specific biomarker
    for code, spec in SPEC_BY_CODE.items():
        if spec["name"].lower() in q or code.replace("_", " ") in q or (
            code == "vitamin_d" and "vitamin d" in q
        ) or (code == "vitamin_b12" and "b12" in q) or (
            code == "fasting_glucose" and ("glucose" in q or "sugar" in q)
        ) or (code == "total_cholesterol" and "cholesterol" in q):
            match = next((t for t in ctx["trends"] if t["code"] == code), None)
            if not match:
                return (
                    f"No reading for {spec['name']} was found in your uploaded lab reports yet. "
                    f"Generally, {spec['explanations'][language]['what_it_measures']}"
                )
            card = next((c for c in ctx["glossary_cards"] if c["code"] == code), {})
            trend_note = (
                f" Previously {match['previous_value']} {match['unit']} on {match['previous_date']} "
                f"(change: {match['delta']:+g})."
                if match["previous_value"] is not None
                else ""
            )
            return (
                f"Recorded fact: Your latest {match['name']} on {match['latest_date']} is "
                f"{match['latest_value']} {match['unit']} (Ref: {match['ref_display']}, Status: {match['latest_status']})."
                f"{trend_note} {card.get('observation', '')} {card.get('why_consult', '')}"
            ).strip()

    if any(k in q for k in ("adherence", "missed", "dose", "taken", "schedule")):
        if ctx["adherence_7d"] is None:
            return "You don't have any scheduled doses logged over the past 7 days yet."
        return (
            f"Recorded facts: Your 7-day adherence is {ctx['adherence_7d']}% "
            f"({ctx['taken_7d']} taken, {ctx['missed_7d']} missed out of {ctx['total_7d']} scheduled doses). "
            f"Your 30-day adherence is {ctx['adherence_30d']}%. "
            "Never double-dose after a missed medication; discuss scheduling tips with your doctor."
        )

    if any(k in q for k in ("refill", "stock", "supply", "left", "remaining")):
        if not ctx["low_stock_meds"]:
            return "None of your tracked medications are currently flagged as low stock. You can update quantities anytime on the Schedule page."
        items = ", ".join(
            f"{m['name']} ({m['quantity_available']} left, ~{m['days_remaining']} days)"
            for m in ctx["low_stock_meds"]
        )
        return f"Recorded supply reminder: {items}. Plan a refill check with your pharmacy or physician."

    if any(k in q for k in ("question", "doctor", "ask", "visit", "consult")):
        qs = [f"• {d['question']}" for d in ctx["doctor_questions"][:4]]
        return "Suggested questions for your next doctor visit based on your records:\n" + "\n".join(qs)

    if any(k in q for k in ("med", "medicine", "medication", "pill", "tablet")):
        if not ctx["active_medications"]:
            return "You currently have no active medications recorded in your Schedule."
        items = "; ".join(
            f"{m['name']} {m['dosage']} ({'/'.join(m['timings'])}, {m['meal_label']})"
            for m in ctx["active_medications"]
        )
        return f"Recorded active medications ({ctx['active_medications_count']}): {items}."

    return (
        "Based on your recorded data (local rule-based mode — AI API not configured): "
        + _build_local_overview(ctx)
        + " Try asking about a specific biomarker (e.g., Glucose, Vitamin D), your adherence, refills, or questions for your doctor."
    )


def answer_health_question(patient, question: str, language: str = "en") -> dict:
    """Contextual Q&A grounded strictly in the patient's own records."""
    lang = language if language in ("en", "hi", "mr") else "en"
    ctx = _collect_patient_context(patient, language=lang)
    ai_configured = bool(
        getattr(settings, "GEMINI_API_KEY", "").strip()
        or getattr(settings, "OPENAI_API_KEY", "").strip()
    )

    if ai_configured:
        prompt = (
            f"Answer the patient's question in clear, empathetic {LANG_LABELS[lang]} using ONLY "
            f"the recorded facts below. Clearly label recorded facts vs. general explanation. "
            f"Do NOT diagnose, prescribe, or suggest changing/stopping doses.\n\n"
            f"RECORDED FACTS:\n{_format_facts_for_prompt(ctx)}\n\n"
            f"PATIENT QUESTION: {question}"
        )
        llm_answer, used = _call_optional_llm(prompt)
        if llm_answer:
            return {
                "answer": llm_answer,
                "mode": "ai_enhanced",
                "provider": used,
                "disclaimer": get_disclaimer(lang),
            }

    return {
        "answer": _answer_locally(question, ctx, language=lang),
        "mode": "local_fallback",
        "provider": "local",
        "disclaimer": get_disclaimer(lang),
    }
