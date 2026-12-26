"""Schedule generation and adherence calculations."""

from datetime import date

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
