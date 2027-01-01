from django.contrib import admin

from .models import (
    BiomarkerResult,
    CaregiverLink,
    DoseLog,
    LabReport,
    Medication,
    Notification,
    UserProfile,
)


@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "full_name", "role", "preferred_language", "passport_enabled")
    search_fields = ("user__username", "full_name")


@admin.register(CaregiverLink)
class CaregiverLinkAdmin(admin.ModelAdmin):
    list_display = ("patient", "caregiver", "relationship", "status", "approved_at")
    list_filter = ("status",)


@admin.register(Medication)
class MedicationAdmin(admin.ModelAdmin):
    list_display = ("name", "dosage", "patient", "meal_relation", "is_active", "start_date", "end_date")
    list_filter = ("meal_relation", "is_active")


@admin.register(DoseLog)
class DoseLogAdmin(admin.ModelAdmin):
    list_display = ("medication", "patient", "dose_date", "timing", "status", "logged_at")
    list_filter = ("status", "dose_date", "timing")


class BiomarkerInline(admin.TabularInline):
    model = BiomarkerResult
    extra = 0


@admin.register(LabReport)
class LabReportAdmin(admin.ModelAdmin):
    list_display = ("title", "patient", "report_date", "analysis_level", "llm_provider")
    inlines = [BiomarkerInline]


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("title", "recipient", "category", "severity", "is_read", "created_at")
    list_filter = ("category", "severity", "is_read")
    search_fields = ("title", "recipient__username")
