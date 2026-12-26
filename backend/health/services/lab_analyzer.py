"""Lab report text extraction, deterministic Level 1 parsing, and optional Level 2 LLM synthesis."""

import io
import json
import logging
import re
import urllib.error
import urllib.request
from pathlib import Path

from django.conf import settings
from pypdf import PdfReader

logger = logging.getLogger(__name__)

GLOSSARY_PATH = Path(__file__).resolve().parent / "biomarker_glossary.json"

with GLOSSARY_PATH.open("r", encoding="utf-8") as _fh:
    _GLOSSARY_DATA = json.load(_fh)

DISCLAIMERS = _GLOSSARY_DATA["disclaimers"]
BIOMARKER_SPECS = _GLOSSARY_DATA["biomarkers"]

LANG_NAMES = {"en": "English", "hi": "Hindi (हिंदी)", "mr": "Marathi (मराठी)"}

SAMPLE_LAB_TEXT = """MEDI-LAB DIAGNOSTICS (FICTIONAL DEMO REPORT)
Patient Name: Aarav Kulkarni
Date: 2026-12-23
-------------------------------------------------------
Fasting Glucose: 118 mg/dL (Ref: 70-99)
HbA1c: 6.1 % (Ref: 4.0-5.6)
Total Cholesterol: 228 mg/dL (Ref: <200)
Hemoglobin: 13.8 g/dL (Ref: 12.0-17.5)
Platelets: 245,000 /uL (Ref: 150,000-450,000)
Vitamin D (25-OH): 19 ng/mL (Ref: 30-100)
TSH: 3.1 mIU/L (Ref: 0.4-4.0)
Serum Creatinine: 0.95 mg/dL (Ref: 0.6-1.3)
WBC Count: 6,800 /uL (Ref: 4,000-11,000)
Vitamin B12: 340 pg/mL (Ref: 200-900)
"""


def get_disclaimer(lang: str = "en") -> str:
    return DISCLAIMERS.get(lang, DISCLAIMERS["en"])


def extract_text_from_upload(uploaded_file) -> tuple[str, str]:
    """Extract plain text from an uploaded .txt or .pdf file. Returns (text, source_type)."""
    filename = (uploaded_file.name or "").lower()
    raw_bytes = uploaded_file.read()

    if filename.endswith(".pdf"):
        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            pages = [page.extract_text() or "" for page in reader.pages]
            text = "\n".join(pages).strip()
            if not text:
                raise ValueError(
                    "Could not extract readable text from this PDF. Please paste the text manually."
                )
            return text, "pdf"
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError(f"Failed to read PDF file: {exc}") from exc

    if filename.endswith(".txt"):
        for encoding in ("utf-8", "utf-8-sig", "latin-1"):
            try:
                text = raw_bytes.decode(encoding).strip()
                if text:
                    return text, "txt"
            except UnicodeDecodeError:
                continue
        raise ValueError("The uploaded .txt file is empty or uses an unsupported encoding.")

    raise ValueError("Unsupported file type. Please upload a .txt or .pdf lab report.")


def _parse_number(num_str: str) -> float:
    return float(num_str.replace(",", "").strip())


def _normalize_value_for_spec(code: str, value: float, raw_line: str) -> float:
    """Handle common Indian unit shorthand such as '2.45 lakh/uL' for platelets."""
    if code == "platelets" and value < 1000:
        if re.search(r"\b(lakh|lac|lakhs)\b", raw_line, re.IGNORECASE):
            return value * 100000.0
        if re.search(r"(x\s*10\^?3|k/u?l|thousand|10\s*3)", raw_line, re.IGNORECASE):
            return value * 1000.0
    if code == "wbc" and value < 100:
        if re.search(r"(x\s*10\^?3|k/u?l|thousand|10\s*3)", raw_line, re.IGNORECASE):
            return value * 1000.0
    return value


def _extract_printed_range(after_text: str) -> tuple[float | None, float | None, str | None]:
    """Optional parser for printed reference ranges such as '(70-99)' or 'Ref: <200'."""
    range_match = re.search(
        r"(?:ref(?:erence)?\.?\s*[:\-]?\s*|\()\s*([\d,]+(?:\.\d+)?)\s*(?:-|–|to)\s*([\d,]+(?:\.\d+)?)",
        after_text,
        re.IGNORECASE,
    )
    if range_match:
        low = _parse_number(range_match.group(1))
        high = _parse_number(range_match.group(2))
        if low <= high:
            return low, high, f"{range_match.group(1)}–{range_match.group(2)}"

    lt_match = re.search(
        r"(?:ref(?:erence)?\.?\s*[:\-]?\s*|\()\s*<\s*([\d,]+(?:\.\d+)?)",
        after_text,
        re.IGNORECASE,
    )
    if lt_match:
        high = _parse_number(lt_match.group(1))
        return 0.0, high, f"< {lt_match.group(1)}"

    return None, None, None


def classify_value(
    value: float,
    spec: dict,
    ref_low: float | None,
    ref_high: float | None,
) -> str:
    """Deterministic numerical classification into Normal / Low / High / Critical."""
    crit_low = spec.get("critical_low")
    crit_high = spec.get("critical_high")

    if crit_low is not None and value < crit_low:
        return "Critical"
    if crit_high is not None and value >= crit_high:
        return "Critical"
    if ref_low is not None and value < ref_low:
        return "Low"
    if ref_high is not None and value > ref_high:
        return "High"
    return "Normal"


def build_multilingual_explanations(spec: dict, status: str) -> dict:
    """Build offline EN/HI/MR explanation object for a biomarker's computed status."""
    status_key = status.lower()
    result = {}
    for lang in ("en", "hi", "mr"):
        entry = spec["explanations"][lang]
        result[lang] = {
            "what_it_measures": entry["what_it_measures"],
            "summary": entry[status_key],
            "why_consult": entry["why_consult"],
        }
    return result


def parse_biomarkers_level1(raw_text: str) -> list[dict]:
    """Deterministically extract common biomarkers from raw lab text."""
    lines = [line.strip() for line in raw_text.splitlines() if line.strip()]
    found: dict[str, dict] = {}

    for line in lines:
        for spec in BIOMARKER_SPECS:
            code = spec["code"]
            if code in found:
                continue

            for alias in spec["aliases"]:
                pattern = (
                    rf"(?:^|[\s|,;])(?P<label>{alias})"
                    rf"\s*(?:[:=\-]|is)?\s*"
                    rf"(?P<value>[\d,]+(?:\.\d+)?)"
                )
                match = re.search(pattern, line, re.IGNORECASE)
                if not match:
                    continue

                raw_num = match.group("value")
                try:
                    value = _parse_number(raw_num)
                except ValueError:
                    continue

                # Avoid matching numbers inside 'Vitamin B12' as value 12
                if code == "vitamin_b12" and value == 12 and match.start("value") == match.end("label"):
                    continue

                value = _normalize_value_for_spec(code, value, line)
                after = line[match.end("value") :]
                printed_low, printed_high, printed_label = _extract_printed_range(after)

                # Ignore printed range if unit scale mismatched for platelets (e.g. 1.5-4.5 lakh)
                if code == "platelets" and printed_high is not None and printed_high < 1000:
                    printed_low, printed_high, printed_label = None, None, None

                ref_low = printed_low if printed_low is not None else spec["ref_low"]
                ref_high = printed_high if printed_high is not None else spec["ref_high"]
                ref_display = (
                    f"{printed_label} {spec['unit']}"
                    if printed_label
                    else spec["ref_display"]
                )

                status = classify_value(value, spec, ref_low, ref_high)
                explanations = build_multilingual_explanations(spec, status)

                found[code] = {
                    "code": code,
                    "name": spec["name"],
                    "value": round(value, 2),
                    "unit": spec["unit"],
                    "ref_low": ref_low,
                    "ref_high": ref_high,
                    "ref_display": ref_display,
                    "status": status,
                    "explanations": explanations,
                }
                break

    # Preserve canonical glossary order
    order_map = {spec["code"]: idx for idx, spec in enumerate(BIOMARKER_SPECS)}
    return sorted(found.values(), key=lambda item: order_map.get(item["code"], 999))


def build_level1_summary(results: list[dict], language: str = "en") -> str:
    """Create a calm, deterministic overview summary in EN/HI/MR."""
    total = len(results)
    flagged = [r for r in results if r["status"] != "Normal"]
    critical = [r for r in results if r["status"] == "Critical"]

    if total == 0:
        return {
            "en": "No standard biomarkers were detected. Try pasting clear lines such as 'Fasting Glucose: 112 mg/dL'.",
            "hi": "कोई मानक बायोमार्कर पहचाना नहीं गया। कृपया 'Fasting Glucose: 112 mg/dL' जैसी स्पष्ट पंक्तियाँ पेस्ट करें।",
            "mr": "कोणतेही मानक बायोमार्कर आढळले नाहीत. कृपया 'Fasting Glucose: 112 mg/dL' सारख्या स्पष्ट ओळी पेस्ट करा.",
        }.get(language, "")

    if not flagged:
        return {
            "en": f"All {total} detected biomarkers are within typical reference intervals. Continue routine checkups with your doctor.",
            "hi": f"पहचाने गए सभी {total} बायोमार्कर सामान्य सीमा के भीतर हैं। अपने डॉक्टर के साथ नियमित जांच जारी रखें।",
            "mr": f"आढळलेले सर्व {total} बायोमार्कर सामान्य मर्यादेत आहेत. आपल्या डॉक्टरांकडे नियमित तपासणी सुरू ठेवा.",
        }.get(language, "")

    names = ", ".join(f"{r['name']} ({r['status']})" for r in flagged)
    crit_note_en = (
        f" Urgent review recommended for: {', '.join(r['name'] for r in critical)}."
        if critical
        else ""
    )
    crit_note_hi = (
        f" तत्काल डॉक्टरी समीक्षा आवश्यक: {', '.join(r['name'] for r in critical)}।"
        if critical
        else ""
    )
    crit_note_mr = (
        f" तातडीची वैद्यकीय तपासणी आवश्यक: {', '.join(r['name'] for r in critical)}."
        if critical
        else ""
    )

    return {
        "en": f"{len(flagged)} of {total} biomarkers are outside the standard range: {names}.{crit_note_en} Share this report with a qualified physician for personalized interpretation.",
        "hi": f"{total} में से {len(flagged)} बायोमार्कर सामान्य सीमा से बाहर हैं: {names}।{crit_note_hi} सटीक व्याख्या के लिए यह रिपोर्ट योग्य चिकित्सक को दिखाएं।",
        "mr": f"{total} पैकी {len(flagged)} बायोमार्कर सामान्य मर्यादेबाहेर आहेत: {names}.{crit_note_mr} अचूक मार्गदर्शनासाठी हा अहवाल पात्र डॉक्टरांना दाखवा.",
    }.get(language, "")


def _call_gemini(prompt: str) -> str:
    api_key = settings.GEMINI_API_KEY
    model = settings.GEMINI_MODEL or "gemini-2.0-flash"
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 400},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return data["candidates"][0]["content"]["parts"][0]["text"].strip()


def _call_openai(prompt: str) -> str:
    api_key = settings.OPENAI_API_KEY
    model = settings.OPENAI_MODEL or "gpt-4o-mini"
    url = "https://api.openai.com/v1/chat/completions"
    payload = {
        "model": model,
        "messages": [
            {
                "role": "system",
                "content": "You are a cautious, empathetic health literacy assistant. Never diagnose, prescribe, or suggest changing doses.",
            },
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
        "max_tokens": 400,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return data["choices"][0]["message"]["content"].strip()


def synthesize_level2_summary(results: list[dict], language: str = "en") -> tuple[str | None, str]:
    """Optionally enhance summary with GEMINI_API_KEY or OPENAI_API_KEY.

    Always preserves Python-verified values/statuses and falls back cleanly if unset or failing.
    """
    if not results:
        return None, ""

    provider = ""
    if settings.GEMINI_API_KEY:
        provider = "gemini"
    elif settings.OPENAI_API_KEY:
        provider = "openai"
    else:
        return None, ""

    compact_lines = [
        f"- {r['name']}: {r['value']} {r['unit']} (Ref: {r['ref_display']}) => Status: {r['status']}"
        for r in results
    ]
    lang_label = LANG_NAMES.get(language, "English")
    prompt = (
        f"Summarize these already-verified lab results in clear, empathetic, plain {lang_label} "
        f"in 3 to 4 short sentences. Do NOT change any numbers or statuses. "
        f"Do NOT diagnose diseases, prescribe medications, or suggest changing doses. "
        f"Gently remind the reader to discuss abnormal values with a doctor.\n\n"
        + "\n".join(compact_lines)
    )

    try:
        text = _call_gemini(prompt) if provider == "gemini" else _call_openai(prompt)
        if text:
            return text, provider
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError) as exc:
        logger.warning("Level 2 LLM (%s) failed, falling back to Level 1: %s", provider, exc)

    return None, ""


def analyze_lab_text(raw_text: str, language: str = "en") -> dict:
    """Full Level 1 + optional Level 2 pipeline."""
    lang = language if language in ("en", "hi", "mr") else "en"
    results = parse_biomarkers_level1(raw_text)

    summaries = {
        "en": build_level1_summary(results, "en"),
        "hi": build_level1_summary(results, "hi"),
        "mr": build_level1_summary(results, "mr"),
    }

    analysis_level = "level1"
    llm_provider = ""

    enhanced, provider = synthesize_level2_summary(results, lang)
    if enhanced:
        summaries[lang] = enhanced
        analysis_level = "level2"
        llm_provider = provider

    return {
        "results": results,
        "analysis_level": analysis_level,
        "llm_provider": llm_provider,
        "ai_summary": summaries,
        "disclaimer": get_disclaimer(lang),
    }
