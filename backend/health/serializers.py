"""DRF serializers for MediTrack Lite."""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers

from .models import (
    BiomarkerResult,
    CaregiverLink,
    DoseLog,
    LabReport,
    Medication,
    Notification,
    TIMING_CHOICES,
    UserProfile,
)

User = get_user_model()


class UserProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = UserProfile
        fields = [
            "username",
            "email",
            "role",
            "full_name",
            "preferred_language",
            "blood_group",
            "allergies",
            "emergency_contact",
            "passport_enabled",
        ]
        read_only_fields = ["username", "email", "role", "passport_enabled"]


class RegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(required=False, allow_blank=True)
    password = serializers.CharField(min_length=6, write_only=True)
    full_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    role = serializers.ChoiceField(
        choices=[UserProfile.ROLE_PATIENT, UserProfile.ROLE_CAREGIVER],
        default=UserProfile.ROLE_PATIENT,
    )

    def validate_username(self, value):
        return value.strip()

    def validate_email(self, value):
        return value.strip().lower()

    def create(self, validated_data):
        with transaction.atomic():
            user = User.objects.create_user(
                username=validated_data["username"],
                email=validated_data.get("email", ""),
                password=validated_data["password"],
            )
            profile = UserProfile.objects.create(
                user=user,
                role=validated_data["role"],
                full_name=validated_data.get("full_name") or user.username,
            )
            if profile.role == UserProfile.ROLE_PATIENT:
                profile.ensure_share_token()
        return user


class MedicationSerializer(serializers.ModelSerializer):
    duration_days = serializers.IntegerField(
        required=False, allow_null=True, min_value=1, max_value=3650
    )
    quantity_available = serializers.FloatField(
        required=False, allow_null=True, min_value=0, max_value=100000
    )
    doses_per_intake = serializers.FloatField(
        required=False, min_value=0.1, max_value=100
    )
    low_stock_threshold_days = serializers.IntegerField(
        required=False, min_value=1, max_value=90
    )
    meal_label = serializers.CharField(
        source="get_meal_relation_display", read_only=True
    )

    class Meta:
        model = Medication
        fields = [
            "id",
            "name",
            "dosage",
            "timings",
            "meal_relation",
            "meal_label",
            "start_date",
            "end_date",
            "duration_days",
            "notes",
            "is_active",
            "quantity_available",
            "doses_per_intake",
            "low_stock_threshold_days",
            "quantity_updated_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "meal_label", "quantity_updated_at", "created_at", "updated_at"]

    def validate_timings(self, value):
        if not isinstance(value, list) or not value:
            raise serializers.ValidationError(
                "Select at least one schedule timing (Morning, Afternoon, or Night)."
            )
        cleaned = []
        for item in value:
            if item not in TIMING_CHOICES:
                raise serializers.ValidationError(
                    f"Invalid timing '{item}'. Allowed: {', '.join(TIMING_CHOICES)}."
                )
            if item not in cleaned:
                cleaned.append(item)
        return cleaned

    def validate(self, attrs):
        start_date = attrs.get(
            "start_date",
            getattr(self.instance, "start_date", timezone.localdate()),
        )
        duration_days = attrs.pop("duration_days", None)
        end_date = attrs.get(
            "end_date", getattr(self.instance, "end_date", None)
        )

        if duration_days is not None and "end_date" not in self.initial_data:
            attrs["end_date"] = start_date + timedelta(days=duration_days - 1)
        elif duration_days is not None and not self.initial_data.get("end_date"):
            attrs["end_date"] = start_date + timedelta(days=duration_days - 1)
        elif end_date is not None and end_date < start_date:
            raise serializers.ValidationError(
                {"end_date": "End date cannot be earlier than start date."}
            )
        return attrs

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["duration_days"] = instance.duration_days
        data["timings"] = instance.sorted_timings()
        data["refill"] = instance.get_refill_estimate()
        return data


class DoseLogSerializer(serializers.ModelSerializer):
    medication_name = serializers.CharField(source="medication.name", read_only=True)
    dosage = serializers.CharField(source="medication.dosage", read_only=True)

    class Meta:
        model = DoseLog
        fields = [
            "id",
            "medication",
            "medication_name",
            "dosage",
            "dose_date",
            "timing",
            "status",
            "note",
            "logged_at",
        ]
        read_only_fields = ["id", "medication_name", "dosage", "logged_at"]


class BiomarkerResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = BiomarkerResult
        fields = [
            "id",
            "code",
            "name",
            "value",
            "unit",
            "ref_low",
            "ref_high",
            "ref_display",
            "status",
            "explanations",
        ]


class LabReportSerializer(serializers.ModelSerializer):
    results = BiomarkerResultSerializer(many=True, read_only=True)
    flagged_count = serializers.SerializerMethodField()

    class Meta:
        model = LabReport
        fields = [
            "id",
            "title",
            "source_type",
            "raw_text",
            "analysis_level",
            "llm_provider",
            "ai_summary",
            "report_date",
            "created_at",
            "flagged_count",
            "results",
        ]

    def get_flagged_count(self, obj):
        return sum(1 for r in obj.results.all() if r.status != "Normal")


class CaregiverLinkSerializer(serializers.ModelSerializer):
    caregiver_username = serializers.CharField(
        source="caregiver.username", read_only=True
    )
    caregiver_name = serializers.SerializerMethodField()
    patient_username = serializers.CharField(source="patient.username", read_only=True)
    patient_name = serializers.SerializerMethodField()

    class Meta:
        model = CaregiverLink
        fields = [
            "id",
            "patient_username",
            "patient_name",
            "caregiver_username",
            "caregiver_name",
            "relationship",
            "status",
            "approved_at",
        ]

    def get_caregiver_name(self, obj):
        profile = getattr(obj.caregiver, "profile", None)
        return profile.full_name if profile and profile.full_name else obj.caregiver.username

    def get_patient_name(self, obj):
        profile = getattr(obj.patient, "profile", None)
        return profile.full_name if profile and profile.full_name else obj.patient.username


class NotificationSerializer(serializers.ModelSerializer):
    related_patient_name = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = [
            "id",
            "category",
            "severity",
            "title",
            "message",
            "is_read",
            "related_patient_name",
            "created_at",
        ]
        read_only_fields = fields

    def get_related_patient_name(self, obj):
        if not obj.related_patient:
            return None
        profile = getattr(obj.related_patient, "profile", None)
        return (
            profile.full_name
            if profile and profile.full_name
            else obj.related_patient.username
        )
