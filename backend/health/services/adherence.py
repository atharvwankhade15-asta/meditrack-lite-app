"""Schedule generation, adherence calculations, and analytics."""

from datetime import date, timedelta

from django.utils import timezone

from ..models import DoseLog, Medication, TIMING_ORDER


def get_daily_schedule_and_adherence(patient, target_date: date | None = None) -> dict:
    """Build scheduled doses for target_date and compute real-time adherence %."""
    day = target_date or timezone.localdate()
    medications = Medication.objects.filter(patient=patient, is_active=True)
    logs_qs = DoseLog.objects.filter(patient=patient, dose_date=day).select_related(
        "medication"
    )
    log_map = {(log.medication_id, log.timing): log for log in logs_qs}

    doses = []
    taken_count = 0
    missed_count = 0
    pending_count = 0

    for med in medications:
        if not med.is_scheduled_on(day):
            continue
        for timing in med.sorted_timings():
            log = log_map.get((med.id, timing))
            status = log.status if log else "pending"
            if status == DoseLog.STATUS_TAKEN:
                taken_count += 1
            elif status == DoseLog.STATUS_MISSED:
                missed_count += 1
            else:
                pending_count += 1

            doses.append(
                {
                    "medication_id": med.id,
                    "medication_name": med.name,
                    "dosage": med.dosage,
                    "timing": timing,
                    "meal_relation": med.meal_relation,
                    "meal_label": med.get_meal_relation_display(),
                    "notes": med.notes,
                    "dose_date": day.isoformat(),
                    "status": status,
                    "logged_at": log.logged_at.isoformat() if log else None,
                    "log_id": log.id if log else None,
                }
            )

    doses.sort(key=lambda d: (TIMING_ORDER.get(d["timing"], 9), d["medication_name"].lower()))

    total = len(doses)
    adherence_rate = round((taken_count / total) * 100) if total > 0 else 0

    return {
        "date": day.isoformat(),
        "total_doses": total,
        "taken_count": taken_count,
        "missed_count": missed_count,
        "pending_count": pending_count,
        "adherence_rate": adherence_rate,
        "doses": doses,
    }


def get_adherence_analytics(
    patient,
    *,
    days: int = 30,
    medication_id: int | None = None,
) -> dict:
    """Compute real database-backed adherence analytics (no mock statistics)."""
    days = max(1, min(int(days or 30), 90))
    today = timezone.localdate()
    start_date = today - timedelta(days=days - 1)

    all_meds = list(Medication.objects.filter(patient=patient).order_by("name"))
    target_meds = (
        [m for m in all_meds if m.id == medication_id]
        if medication_id is not None
        else [m for m in all_meds if m.is_active]
    )

    logs_qs = DoseLog.objects.filter(
        patient=patient,
        dose_date__gte=start_date,
        dose_date__lte=today,
    ).select_related("medication")
    if medication_id is not None:
        logs_qs = logs_qs.filter(medication_id=medication_id)
    logs = list(logs_qs)
    log_map = {(l.medication_id, l.dose_date, l.timing): l for l in logs}

    daily_series = []
    med_totals = {
        m.id: {
            "medication_id": m.id,
            "name": m.name,
            "dosage": m.dosage,
            "taken": 0,
            "missed": 0,
            "pending": 0,
            "total": 0,
        }
        for m in target_meds
    }

    total_taken = total_missed = total_pending = total_scheduled = 0
    weekly_taken = weekly_missed = weekly_scheduled = 0

    for offset in range(days - 1, -1, -1):
        d = today - timedelta(days=offset)
        d_taken = d_missed = d_pending = d_total = 0

        for med in target_meds:
            if not med.is_scheduled_on(d):
                continue
            for timing in med.sorted_timings():
                log = log_map.get((med.id, d, timing))
                status = log.status if log else "pending"
                d_total += 1
                med_totals[med.id]["total"] += 1
                if status == DoseLog.STATUS_TAKEN:
                    d_taken += 1
                    med_totals[med.id]["taken"] += 1
                elif status == DoseLog.STATUS_MISSED:
                    d_missed += 1
                    med_totals[med.id]["missed"] += 1
                else:
                    d_pending += 1
                    med_totals[med.id]["pending"] += 1

        total_taken += d_taken
        total_missed += d_missed
        total_pending += d_pending
        total_scheduled += d_total

        if offset < 7:
            weekly_taken += d_taken
            weekly_missed += d_missed
            weekly_scheduled += d_total

        rate = round((d_taken / d_total) * 100) if d_total else 0
        daily_series.append(
            {
                "date": d.isoformat(),
                "label": d.strftime("%a") if days <= 7 else d.strftime("%d %b"),
                "short_label": d.strftime("%d/%m"),
                "taken": d_taken,
                "missed": d_missed,
                "pending": d_pending,
                "total": d_total,
                "adherence_rate": rate,
            }
        )

    per_medication = []
    for item in med_totals.values():
        t = item["total"]
        item["adherence_rate"] = round((item["taken"] / t) * 100) if t else 0
        per_medication.append(item)
    per_medication.sort(key=lambda x: (-x["adherence_rate"], x["name"].lower()))

    history = [
        {
            "id": l.id,
            "medication_id": l.medication_id,
            "medication_name": l.medication.name,
            "dosage": l.medication.dosage,
            "dose_date": l.dose_date.isoformat(),
            "timing": l.timing,
            "status": l.status,
            "logged_at": l.logged_at.isoformat(),
        }
        for l in sorted(logs, key=lambda x: (x.dose_date, x.logged_at), reverse=True)[:50]
    ]

    return {
        "range_days": days,
        "start_date": start_date.isoformat(),
        "end_date": today.isoformat(),
        "selected_medication_id": medication_id,
        "summary": {
            "adherence_rate": round((total_taken / total_scheduled) * 100) if total_scheduled else 0,
            "weekly_adherence_rate": round((weekly_taken / weekly_scheduled) * 100) if weekly_scheduled else 0,
            "weekly_taken": weekly_taken,
            "weekly_missed": weekly_missed,
            "total_scheduled": total_scheduled,
            "taken_count": total_taken,
            "missed_count": total_missed,
            "pending_count": total_pending,
        },
        "daily_series": daily_series,
        "per_medication": per_medication,
        "medications_filter": [
            {"id": m.id, "name": m.name, "dosage": m.dosage, "is_active": m.is_active}
            for m in all_meds
        ],
        "history": history,
    }
