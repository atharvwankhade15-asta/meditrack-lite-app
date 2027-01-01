"""Database models for MediTrack Lite."""

import secrets

from django.conf import settings
from django.db import models
from django.utils import timezone

TIMING_CHOICES = ("Morning", "Afternoon", "Night")
TIMING_ORDER = {"Morning": 0, "Afternoon": 1, "Night": 2}


def generate_share_token() -> str:
    """Return a cryptographically random URL-safe share token."""
    return secrets.token_urlsafe(16)


class UserProfile(models.Model):
    ROLE_PATIENT = "patient"
    ROLE_CAREGIVER = "caregiver"
    ROLE_CHOICES = [
        (ROLE_PATIENT, "Patient"),
        (ROLE_CAREGIVER, "Caregiver"),
    ]

    LANG_CHOICES = [
        ("en", "English"),
        ("hi", "Hindi"),
        ("mr", "Marathi"),
    ]

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile"
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_PATIENT)
    full_name = models.CharField(max_length=150, blank=True)
    preferred_language = models.CharField(
        max_length=5, choices=LANG_CHOICES, default="en"
    )
    blood_group = models.CharField(max_length=10, blank=True)
    allergies = models.TextField(blank=True)
    emergency_contact = models.CharField(max_length=120, blank=True)

    # Personal Health Passport token (revocable & regenerable)
    share_token = models.CharField(
        max_length=64, unique=True, null=True, blank=True, db_index=True
    )
    passport_enabled = models.BooleanField(default=True)
    passport_updated_at = models.DateTimeField(default=timezone.now)

    def ensure_share_token(self) -> str:
        if not self.share_token:
            self.share_token = self._unique_token()
            self.passport_enabled = True
            self.passport_updated_at = timezone.now()
            self.save(
                update_fields=[
                    "share_token",
                    "passport_enabled",
                    "passport_updated_at",
                ]
            )
        return self.share_token

    def regenerate_share_token(self) -> str:
        self.share_token = self._unique_token()
        self.passport_enabled = True
        self.passport_updated_at = timezone.now()
        self.save(
            update_fields=["share_token", "passport_enabled", "passport_updated_at"]
        )
        return self.share_token

    def revoke_share_token(self) -> None:
        self.share_token = None
        self.passport_enabled = False
        self.passport_updated_at = timezone.now()
        self.save(
            update_fields=["share_token", "passport_enabled", "passport_updated_at"]
        )

    @classmethod
    def _unique_token(cls) -> str:
        for _ in range(10):
            candidate = generate_share_token()
            if not cls.objects.filter(share_token=candidate).exists():
                return candidate
        return secrets.token_urlsafe(24)

    def __str__(self) -> str:
        return f"{self.full_name or self.user.username} ({self.role})"


class CaregiverLink(models.Model):
    STATUS_ACTIVE = "active"
    STATUS_REVOKED = "revoked"
    STATUS_CHOICES = [
        (STATUS_ACTIVE, "Active"),
        (STATUS_REVOKED, "Revoked"),
    ]

    patient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="caregiver_links",
    )
    caregiver = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="monitored_patients",
    )
    relationship = models.CharField(max_length=60, default="Family Member")
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_ACTIVE
    )
    approved_at = models.DateTimeField(default=timezone.now)

    class Meta:
        unique_together = ("patient", "caregiver")
        ordering = ["-approved_at"]

    def __str__(self) -> str:
        return f"{self.caregiver.username} -> {self.patient.username} ({self.status})"


class Medication(models.Model):
    MEAL_BEFORE = "before_food"
    MEAL_AFTER = "after_food"
    MEAL_CHOICES = [
        (MEAL_BEFORE, "Before food"),
        (MEAL_AFTER, "After food"),
    ]

    patient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="medications",
    )
    name = models.CharField(max_length=120)
    dosage = models.CharField(max_length=80)
    timings = models.JSONField(default=list)
    meal_relation = models.CharField(
        max_length=20, choices=MEAL_CHOICES, default=MEAL_AFTER
    )
    start_date = models.DateField(default=timezone.localdate)
    end_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    # Medicine supply & refill tracking (optional, nullable for backward compatibility)
    quantity_available = models.FloatField(null=True, blank=True)
    doses_per_intake = models.FloatField(default=1.0)
    low_stock_threshold_days = models.PositiveIntegerField(default=7)
    quantity_updated_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-is_active", "name"]

    @property
    def duration_days(self):
        if self.end_date:
            return (self.end_date - self.start_date).days + 1
        return None

    def is_scheduled_on(self, target_date) -> bool:
        if not self.is_active:
            return False
        if target_date < self.start_date:
            return False
        if self.end_date and target_date > self.end_date:
            return False
        return True

    def sorted_timings(self):
        return sorted(
            [t for t in (self.timings or []) if t in TIMING_ORDER],
            key=lambda t: TIMING_ORDER[t],
        )

    def get_refill_estimate(self) -> dict:
        """Transparent refill prediction from recorded supply & schedule (no dosing advice)."""
        from datetime import timedelta

        timings_count = len(self.sorted_timings())
        per_intake = self.doses_per_intake if self.doses_per_intake and self.doses_per_intake > 0 else 1.0
        daily_usage = round(timings_count * per_intake, 2)

        if self.quantity_available is None:
            return {
                "tracked": False,
                "quantity_available": None,
                "doses_per_intake": per_intake,
                "daily_usage": daily_usage,
                "days_remaining": None,
                "estimated_refill_date": None,
                "low_stock_threshold_days": self.low_stock_threshold_days,
                "stock_status": "untracked",
                "quantity_updated_at": None,
            }

        remaining = max(0.0, float(self.quantity_available))
        if daily_usage <= 0 or not self.is_active:
            days_remaining = None
            refill_date = None
            stock_status = "ok" if remaining > 0 else "empty"
        else:
            days_remaining = round(remaining / daily_usage, 1)
            whole_days = int(remaining // daily_usage)
            refill_date = (timezone.localdate() + timedelta(days=whole_days)).isoformat()
            if remaining <= 0:
                stock_status = "empty"
            elif days_remaining <= 3:
                stock_status = "critical"
            elif days_remaining <= self.low_stock_threshold_days:
                stock_status = "low"
            else:
                stock_status = "ok"

        return {
            "tracked": True,
            "quantity_available": round(remaining, 2),
            "doses_per_intake": per_intake,
            "daily_usage": daily_usage,
            "days_remaining": days_remaining,
            "estimated_refill_date": refill_date,
            "low_stock_threshold_days": self.low_stock_threshold_days,
            "stock_status": stock_status,
            "quantity_updated_at": (
                self.quantity_updated_at.isoformat() if self.quantity_updated_at else None
            ),
        }

    def __str__(self) -> str:
        return f"{self.name} ({self.dosage})"


class DoseLog(models.Model):
    STATUS_TAKEN = "taken"
    STATUS_MISSED = "missed"
    STATUS_CHOICES = [
        (STATUS_TAKEN, "Taken"),
        (STATUS_MISSED, "Missed"),
    ]

    patient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="dose_logs",
    )
    medication = models.ForeignKey(
        Medication,
        on_delete=models.CASCADE,
        related_name="dose_logs",
    )
    dose_date = models.DateField(default=timezone.localdate)
    timing = models.CharField(max_length=20)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES)
    note = models.CharField(max_length=240, blank=True)
    logged_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("medication", "dose_date", "timing")
        ordering = ["-dose_date", "-logged_at"]

    def __str__(self) -> str:
        return f"{self.medication.name} {self.dose_date} {self.timing}: {self.status}"


class LabReport(models.Model):
    SOURCE_PASTE = "paste"
    SOURCE_TXT = "txt"
    SOURCE_PDF = "pdf"
    SOURCE_CHOICES = [
        (SOURCE_PASTE, "Pasted Text"),
        (SOURCE_TXT, "TXT Upload"),
        (SOURCE_PDF, "PDF Upload"),
    ]

    LEVEL_1 = "level1"
    LEVEL_2 = "level2"
    LEVEL_CHOICES = [
        (LEVEL_1, "Level 1 (Deterministic Rules)"),
        (LEVEL_2, "Level 2 (Rules + LLM Synthesis)"),
    ]

    patient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="lab_reports",
    )
    title = models.CharField(max_length=180, default="Diagnostic Lab Report")
    source_type = models.CharField(
        max_length=16, choices=SOURCE_CHOICES, default=SOURCE_PASTE
    )
    raw_text = models.TextField()
    analysis_level = models.CharField(
        max_length=16, choices=LEVEL_CHOICES, default=LEVEL_1
    )
    llm_provider = models.CharField(max_length=40, blank=True)
    ai_summary = models.JSONField(default=dict, blank=True)
    report_date = models.DateField(default=timezone.localdate)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-report_date", "-created_at"]

    def __str__(self) -> str:
        return f"{self.title} ({self.report_date})"


class BiomarkerResult(models.Model):
    STATUS_NORMAL = "Normal"
    STATUS_LOW = "Low"
    STATUS_HIGH = "High"
    STATUS_CRITICAL = "Critical"
    STATUS_CHOICES = [
        (STATUS_NORMAL, "Normal"),
        (STATUS_LOW, "Low"),
        (STATUS_HIGH, "High"),
        (STATUS_CRITICAL, "Critical"),
    ]

    report = models.ForeignKey(
        LabReport, on_delete=models.CASCADE, related_name="results"
    )
    code = models.CharField(max_length=60)
    name = models.CharField(max_length=120)
    value = models.FloatField()
    unit = models.CharField(max_length=40)
    ref_low = models.FloatField(null=True, blank=True)
    ref_high = models.FloatField(null=True, blank=True)
    ref_display = models.CharField(max_length=80)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES)
    explanations = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return f"{self.name}: {self.value} {self.unit} ({self.status})"


class Notification(models.Model):
    """Centralized, deduplicated in-app notification for patients & caregivers."""

    CAT_REMINDER = "reminder"
    CAT_MISSED_DOSE = "missed_dose"
    CAT_CAREGIVER = "caregiver_alert"
    CAT_REFILL = "refill"
    CAT_HEALTH = "health_update"
    CATEGORY_CHOICES = [
        (CAT_REMINDER, "Medication Reminder"),
        (CAT_MISSED_DOSE, "Missed Dose"),
        (CAT_CAREGIVER, "Caregiver Alert"),
        (CAT_REFILL, "Refill Reminder"),
        (CAT_HEALTH, "Health Update"),
    ]

    SEVERITY_INFO = "info"
    SEVERITY_WARNING = "warning"
    SEVERITY_CRITICAL = "critical"
    SEVERITY_CHOICES = [
        (SEVERITY_INFO, "Info"),
        (SEVERITY_WARNING, "Warning"),
        (SEVERITY_CRITICAL, "Critical"),
    ]

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    related_patient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="related_notifications",
    )
    category = models.CharField(
        max_length=24, choices=CATEGORY_CHOICES, default=CAT_HEALTH
    )
    severity = models.CharField(
        max_length=16, choices=SEVERITY_CHOICES, default=SEVERITY_INFO
    )
    title = models.CharField(max_length=160)
    message = models.TextField()
    dedupe_key = models.CharField(max_length=160, null=True, blank=True)
    is_read = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["recipient", "dedupe_key"],
                condition=models.Q(dedupe_key__isnull=False),
                name="unique_notification_recipient_dedupe_key",
            )
        ]

    def __str__(self) -> str:
        return f"[{self.category}] {self.recipient.username}: {self.title}"
