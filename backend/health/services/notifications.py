"""Deduplicated in-app notification & smart caregiver alert service."""

from django.db import IntegrityError
from django.utils import timezone

from ..models import CaregiverLink, DoseLog, Medication, Notification, UserProfile
from .adherence import get_daily_schedule_and_adherence


def create_notification(
    recipient,
    *,
    category: str,
    title: str,
    message: str,
    severity: str = Notification.SEVERITY_INFO,
    related_patient=None,
    dedupe_key: str | None = None,
) -> Notification | None:
    """Create a notification safely, preventing duplicates when dedupe_key is set."""
    if dedupe_key:
        existing = Notification.objects.filter(
            recipient=recipient, dedupe_key=dedupe_key
        ).first()
        if existing:
            return existing
    try:
        return Notification.objects.create(
            recipient=recipient,
            related_patient=related_patient,
            category=category,
            severity=severity,
            title=title[:160],
            message=message,
            dedupe_key=dedupe_key,
        )
    except IntegrityError:
        return Notification.objects.filter(
            recipient=recipient, dedupe_key=dedupe_key
        ).first()


def _display_name(user) -> str:
    profile = getattr(user, "profile", None)
    return (profile.full_name if profile and profile.full_name else user.username)


def notify_caregivers_missed_dose(patient, medication: Medication, dose_date, timing: str) -> None:
    """Alert all active, patient-approved caregivers about a missed dose."""
    patient_name = _display_name(patient)
    # Notify patient gently too (deduplicated)
    create_notification(
        recipient=patient,
        related_patient=patient,
        category=Notification.CAT_MISSED_DOSE,
        severity=Notification.SEVERITY_WARNING,
        title=f"Missed dose: {medication.name} ({timing})",
        message=(
            f"Your {timing} dose of {medication.name} ({medication.dosage}) on "
            f"{dose_date.isoformat()} was marked missed. Do not take a double dose; "
            "consult your doctor or pharmacist if unsure."
        ),
        dedupe_key=f"patient-missed:{medication.id}:{dose_date.isoformat()}:{timing}",
    )

    links = CaregiverLink.objects.filter(
        patient=patient, status=CaregiverLink.STATUS_ACTIVE
    ).select_related("caregiver")
    for link in links:
        create_notification(
            recipient=link.caregiver,
            related_patient=patient,
            category=Notification.CAT_CAREGIVER,
            severity=Notification.SEVERITY_WARNING,
            title=f"Missed dose alert: {patient_name}",
            message=(
                f"{patient_name} marked {medication.name} ({medication.dosage}) — "
                f"{timing} slot on {dose_date.isoformat()} as missed. "
                "Do not advise double-dosing."
            ),
            dedupe_key=f"cg-missed:{link.id}:{medication.id}:{dose_date.isoformat()}:{timing}",
        )


def notify_caregivers_flagged_lab(patient, report, flagged_results: list) -> None:
    """Send deduplicated health update notifications when a lab report has abnormal markers."""
    if not flagged_results:
        return
    has_critical = any(r.status == "Critical" for r in flagged_results)
    severity = (
        Notification.SEVERITY_CRITICAL if has_critical else Notification.SEVERITY_WARNING
    )
    summary_names = ", ".join(f"{r.name} ({r.status})" for r in flagged_results[:5])
    extra = f" +{len(flagged_results) - 5} more" if len(flagged_results) > 5 else ""
    patient_name = _display_name(patient)

    create_notification(
        recipient=patient,
        related_patient=patient,
        category=Notification.CAT_HEALTH,
        severity=severity,
        title=f"Lab report analyzed: {len(flagged_results)} flagged",
        message=(
            f"'{report.title}' ({report.report_date.isoformat()}) flagged: "
            f"{summary_names}{extra}. Share with a qualified physician."
        ),
        dedupe_key=f"patient-lab:{report.id}",
    )

    links = CaregiverLink.objects.filter(
        patient=patient, status=CaregiverLink.STATUS_ACTIVE
    ).select_related("caregiver")
    for link in links:
        create_notification(
            recipient=link.caregiver,
            related_patient=patient,
            category=Notification.CAT_CAREGIVER,
            severity=severity,
            title=f"Lab flag alert: {patient_name}",
            message=(
                f"{patient_name}'s report '{report.title}' has "
                f"{len(flagged_results)} flagged biomarker(s): {summary_names}{extra}."
            ),
            dedupe_key=f"cg-lab:{link.id}:{report.id}",
        )


def check_and_notify_refill(medication: Medication) -> None:
    """Create deduplicated refill alerts for patient & caregivers when supply is low/empty."""
    estimate = medication.get_refill_estimate()
    if not estimate["tracked"] or estimate["stock_status"] not in ("low", "critical", "empty"):
        return

    today_str = timezone.localdate().isoformat()
    patient = medication.patient
    patient_name = _display_name(patient)
    status = estimate["stock_status"]
    severity = (
        Notification.SEVERITY_CRITICAL
        if status in ("critical", "empty")
        else Notification.SEVERITY_WARNING
    )
    qty = estimate["quantity_available"]
    days = estimate["days_remaining"]
    refill_date = estimate["estimated_refill_date"]

    if status == "empty":
        msg = f"{medication.name} ({medication.dosage}) has 0 units recorded. Check refill availability with your pharmacy/doctor."
    else:
        msg = (
            f"{medication.name} ({medication.dosage}) has {qty} units remaining "
            f"(~{days} days at {estimate['daily_usage']}/day). "
            f"Estimated refill date: {refill_date}."
        )

    create_notification(
        recipient=patient,
        related_patient=patient,
        category=Notification.CAT_REFILL,
        severity=severity,
        title=f"Refill reminder: {medication.name}",
        message=msg,
        dedupe_key=f"refill:{medication.id}:{status}:{today_str}",
    )

    links = CaregiverLink.objects.filter(
        patient=patient, status=CaregiverLink.STATUS_ACTIVE
    ).select_related("caregiver")
    for link in links:
        create_notification(
            recipient=link.caregiver,
            related_patient=patient,
            category=Notification.CAT_CAREGIVER,
            severity=severity,
            title=f"Low supply alert: {patient_name} — {medication.name}",
            message=msg,
            dedupe_key=f"cg-refill:{link.id}:{medication.id}:{status}:{today_str}",
        )


def sync_notifications_for_user(user) -> None:
    """Idempotently refresh today's pending reminders, low-stock notices, and missed caregiver alerts."""
    profile = getattr(user, "profile", None)
    if not profile:
        return
    today = timezone.localdate()

    if profile.role == UserProfile.ROLE_PATIENT:
        # 1. Pending doses scheduled for today (one compact reminder per slot)
        daily = get_daily_schedule_and_adherence(user, today)
        pending_by_slot = {}
        for d in daily["doses"]:
            if d["status"] == "pending":
                pending_by_slot.setdefault(d["timing"], []).append(
                    f"{d['medication_name']} ({d['dosage']})"
                )
        for timing, names in pending_by_slot.items():
            create_notification(
                recipient=user,
                related_patient=user,
                category=Notification.CAT_REMINDER,
                severity=Notification.SEVERITY_INFO,
                title=f"{timing} doses due today ({len(names)})",
                message=f"Scheduled for {timing}: {', '.join(names)}.",
                dedupe_key=f"due:{user.id}:{today.isoformat()}:{timing}",
            )

        # 2. Check active tracked medications for low supply
        for med in Medication.objects.filter(
            patient=user, is_active=True, quantity_available__isnull=False
        ):
            check_and_notify_refill(med)
    else:
        # Caregiver: ensure today's missed doses from active linked patients exist as alerts
        links = CaregiverLink.objects.filter(
            caregiver=user, status=CaregiverLink.STATUS_ACTIVE
        ).select_related("patient")
        for link in links:
            missed_today = DoseLog.objects.filter(
                patient=link.patient,
                dose_date=today,
                status=DoseLog.STATUS_MISSED,
            ).select_related("medication")
            patient_name = _display_name(link.patient)
            for log in missed_today:
                create_notification(
                    recipient=user,
                    related_patient=link.patient,
                    category=Notification.CAT_CAREGIVER,
                    severity=Notification.SEVERITY_WARNING,
                    title=f"Missed dose alert: {patient_name}",
                    message=(
                        f"{patient_name} marked {log.medication.name} ({log.medication.dosage}) "
                        f"— {log.timing} slot on {today.isoformat()} as missed. "
                        "Do not advise double-dosing."
                    ),
                    dedupe_key=f"cg-missed:{link.id}:{log.medication_id}:{today.isoformat()}:{log.timing}",
                )
