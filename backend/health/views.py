"""DRF views for MediTrack Lite."""

from datetime import date, datetime, time, timedelta
import logging

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email as django_validate_email
from django.db import IntegrityError
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import permissions, status, viewsets
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

logger = logging.getLogger(__name__)

from .models import (
    BiomarkerResult,
    CaregiverLink,
    DoseLog,
    LabReport,
    Medication,
    UserProfile,
)
from .serializers import (
    CaregiverLinkSerializer,
    DoseLogSerializer,
    LabReportSerializer,
    MedicationSerializer,
    RegisterSerializer,
    UserProfileSerializer,
)
from .services.adherence import get_daily_schedule_and_adherence
from .services.email_service import send_recovery_email
from .services.lab_analyzer import (
    DISCLAIMERS,
    SAMPLE_LAB_TEXT,
    analyze_lab_text,
    extract_text_from_upload,
    get_disclaimer,
    synthesize_level2_summary,
)

User = get_user_model()


def _get_or_create_profile(user) -> UserProfile:
    profile, _ = UserProfile.objects.get_or_create(
        user=user,
        defaults={"full_name": user.get_full_name() or user.username},
    )
    if profile.role == UserProfile.ROLE_PATIENT and not profile.share_token and profile.passport_enabled:
        profile.ensure_share_token()
    return profile


def _ensure_patient(user):
    profile = _get_or_create_profile(user)
    if profile.role != UserProfile.ROLE_PATIENT:
        raise PermissionDenied(
            "Caregiver accounts have read-only access and cannot modify patient records."
        )
    return profile


def _parse_date_param(raw: str | None) -> date:
    if not raw:
        return timezone.localdate()
    try:
        return date.fromisoformat(raw)
    except ValueError as exc:
        raise ValidationError({"date": "Use YYYY-MM-DD format."}) from exc


def _build_passport_payload(profile: UserProfile, include_url: bool = False) -> dict:
    patient = profile.user
    active_meds = Medication.objects.filter(patient=patient, is_active=True)
    today = timezone.localdate()
    med_items = [
        {
            "id": m.id,
            "name": m.name,
            "dosage": m.dosage,
            "timings": m.sorted_timings(),
            "meal_relation": m.meal_relation,
            "meal_label": m.get_meal_relation_display(),
            "notes": m.notes,
            "start_date": m.start_date.isoformat(),
            "end_date": m.end_date.isoformat() if m.end_date else None,
        }
        for m in active_meds
        if m.is_scheduled_on(today) or not m.end_date or m.end_date >= today
    ]

    flagged_results = (
        BiomarkerResult.objects.filter(report__patient=patient)
        .exclude(status=BiomarkerResult.STATUS_NORMAL)
        .select_related("report")
        .order_by("-report__report_date", "-report__created_at")[:12]
    )
    flagged_items = [
        {
            "id": r.id,
            "report_id": r.report_id,
            "report_title": r.report.title,
            "report_date": r.report.report_date.isoformat(),
            "name": r.name,
            "value": r.value,
            "unit": r.unit,
            "ref_display": r.ref_display,
            "status": r.status,
            "explanations": r.explanations,
        }
        for r in flagged_results
    ]

    payload = {
        "patient_name": profile.full_name or patient.username,
        "blood_group": profile.blood_group,
        "allergies": profile.allergies,
        "emergency_contact": profile.emergency_contact,
        "updated_at": profile.passport_updated_at.isoformat(),
        "active_medications": med_items,
        "flagged_results": flagged_items,
        "disclaimer": get_disclaimer("en"),
        "disclaimers": DISCLAIMERS,
    }
    if include_url:
        share_url = (
            f"{settings.PUBLIC_APP_URL}/passport/{profile.share_token}"
            if profile.share_token and profile.passport_enabled
            else None
        )
        payload["passport_enabled"] = bool(profile.passport_enabled and profile.share_token)
        payload["share_token"] = profile.share_token if profile.passport_enabled else None
        payload["share_url"] = share_url
    return payload


def _account_exists_response(field: str) -> Response:
    label = "email" if field == "email" else "username"
    return Response(
        {
            "code": "account_exists",
            "field": label,
            "detail": (
                f"An account with this {label} already exists. "
                "Please sign in or recover your username/password."
            ),
        },
        status=status.HTTP_400_BAD_REQUEST,
    )


class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        username = serializer.validated_data["username"]
        email = serializer.validated_data.get("email", "")

        if User.objects.filter(username__iexact=username).exists():
            return _account_exists_response("username")
        if email and User.objects.filter(email__iexact=email).exists():
            return _account_exists_response("email")

        try:
            user = serializer.save()
        except IntegrityError as exc:
            err_msg = str(exc).lower()
            if "email" in err_msg:
                return _account_exists_response("email")
            return _account_exists_response("username")

        refresh = RefreshToken.for_user(user)
        profile = _get_or_create_profile(user)
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": UserProfileSerializer(profile).data,
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        username = (request.data.get("username") or "").strip()
        password = request.data.get("password") or ""
        if not username or not password:
            return Response(
                {"detail": "Username and password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = authenticate(username=username, password=password)
        if not user:
            return Response(
                {"detail": "Invalid username or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        refresh = RefreshToken.for_user(user)
        profile = _get_or_create_profile(user)
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": UserProfileSerializer(profile).data,
            }
        )


class MeView(APIView):
    def get(self, request):
        profile = _get_or_create_profile(request.user)
        return Response(UserProfileSerializer(profile).data)

    def patch(self, request):
        profile = _get_or_create_profile(request.user)
        serializer = UserProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


RECOVERY_GENERIC_MESSAGE = (
    "If an account exists for that email, we've sent recovery instructions."
)


class ForgotCredentialsView(APIView):
    """Combined username reminder + one-time password reset link (enumeration-safe)."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "forgot_credentials"

    def post(self, request):
        email = (request.data.get("email") or "").strip().lower()
        if not email:
            return Response(
                {"detail": "Please enter an email address."},
                status=status.HTTP_400_BAD_REQUEST,
                headers={"Cache-Control": "no-store"},
            )

        # Always return the same generic 200 response for validly formatted or unknown emails
        try:
            django_validate_email(email)
        except DjangoValidationError:
            return Response(
                {"detail": RECOVERY_GENERIC_MESSAGE},
                status=status.HTTP_200_OK,
                headers={"Cache-Control": "no-store"},
            )

        matching_users = User.objects.filter(email__iexact=email, is_active=True)
        frontend_url = getattr(
            settings, "FRONTEND_URL", "https://meditrack-lite-app-1.onrender.com"
        ).rstrip("/")

        for user in matching_users:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            reset_link = f"{frontend_url}/reset-password?uid={uid}&token={token}"
            subject = "MediTrack Lite — Account Recovery Instructions"
            body = (
                "Hello,\n\n"
                "We received a request to help you sign in to MediTrack Lite.\n\n"
                f"Your username: {user.username}\n\n"
                "To reset your password, open this one-time link (valid for 1 hour):\n"
                f"{reset_link}\n\n"
                "If you did not request this email, you can safely ignore it — "
                "your password will not change.\n\n"
                "— MediTrack Lite"
            )
            try:
                send_recovery_email(
                    recipient=user.email,
                    subject=subject,
                    body=body,
                )
            except Exception as exc:  # pragma: no cover - logged safely without leaking enumeration
                logger.warning(
                    "Recovery email delivery failed (type=%s)", type(exc).__name__
                )

        return Response(
            {"detail": RECOVERY_GENERIC_MESSAGE},
            status=status.HTTP_200_OK,
            headers={"Cache-Control": "no-store"},
        )


class ResetPasswordConfirmView(APIView):
    """Validate single-use uid/token and set a strong new password."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "reset_password"

    def post(self, request):
        uid = (request.data.get("uid") or "").strip()
        token = (request.data.get("token") or "").strip()
        new_password = request.data.get("new_password") or ""

        if not uid or not token or not new_password:
            return Response(
                {"detail": "Reset link parameters and a new password are required."},
                status=status.HTTP_400_BAD_REQUEST,
                headers={"Cache-Control": "no-store"},
            )

        try:
            user_id = force_str(urlsafe_base64_decode(uid))
            user = User.objects.get(pk=user_id, is_active=True)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            return Response(
                {"detail": "This password reset link is invalid or has expired."},
                status=status.HTTP_400_BAD_REQUEST,
                headers={"Cache-Control": "no-store"},
            )

        if not default_token_generator.check_token(user, token):
            return Response(
                {"detail": "This password reset link is invalid or has expired."},
                status=status.HTTP_400_BAD_REQUEST,
                headers={"Cache-Control": "no-store"},
            )

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            return Response(
                {"detail": " ".join(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
                headers={"Cache-Control": "no-store"},
            )

        # Updating the password hash automatically invalidates the single-use token
        user.set_password(new_password)
        user.save(update_fields=["password"])

        return Response(
            {"detail": "Your password has been reset successfully. You can now sign in."},
            status=status.HTTP_200_OK,
            headers={"Cache-Control": "no-store"},
        )


class MedicationViewSet(viewsets.ModelViewSet):
    serializer_class = MedicationSerializer

    def get_queryset(self):
        profile = _get_or_create_profile(self.request.user)
        if profile.role == UserProfile.ROLE_PATIENT:
            return Medication.objects.filter(patient=self.request.user)
        # Caregiver can read linked patients' medications
        linked_ids = CaregiverLink.objects.filter(
            caregiver=self.request.user, status=CaregiverLink.STATUS_ACTIVE
        ).values_list("patient_id", flat=True)
        return Medication.objects.filter(patient_id__in=linked_ids)

    def perform_create(self, serializer):
        _ensure_patient(self.request.user)
        serializer.save(patient=self.request.user)

    def perform_update(self, serializer):
        _ensure_patient(self.request.user)
        if serializer.instance.patient != self.request.user:
            raise PermissionDenied("You cannot edit another user's medication.")
        serializer.save()

    def perform_destroy(self, instance):
        _ensure_patient(self.request.user)
        if instance.patient != self.request.user:
            raise PermissionDenied("You cannot delete another user's medication.")
        instance.delete()


class TodayDosesView(APIView):
    def get(self, request):
        _ensure_patient(request.user)
        target_date = _parse_date_param(request.query_params.get("date"))
        data = get_daily_schedule_and_adherence(request.user, target_date)
        return Response(data)


class LogDoseView(APIView):
    def post(self, request):
        _ensure_patient(request.user)
        medication_id = request.data.get("medication_id")
        timing = request.data.get("timing")
        dose_status = request.data.get("status")
        dose_date = _parse_date_param(request.data.get("date"))
        note = (request.data.get("note") or "").strip()[:240]

        if dose_status not in (DoseLog.STATUS_TAKEN, DoseLog.STATUS_MISSED):
            return Response(
                {"detail": "Status must be 'taken' or 'missed'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        medication = get_object_or_404(
            Medication, id=medication_id, patient=request.user
        )
        if timing not in (medication.timings or []):
            return Response(
                {"detail": f"'{timing}' is not a scheduled timing for {medication.name}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        log, _ = DoseLog.objects.update_or_create(
            medication=medication,
            dose_date=dose_date,
            timing=timing,
            defaults={
                "patient": request.user,
                "status": dose_status,
                "note": note,
            },
        )
        daily = get_daily_schedule_and_adherence(request.user, dose_date)
        return Response(
            {
                "log": DoseLogSerializer(log).data,
                "daily": daily,
            }
        )


class DashboardSummaryView(APIView):
    def get(self, request):
        profile = _get_or_create_profile(request.user)
        if profile.role == UserProfile.ROLE_CAREGIVER:
            return CaregiverDashboardView().get(request)

        today = timezone.localdate()
        daily = get_daily_schedule_and_adherence(request.user, today)
        active_meds_count = Medication.objects.filter(
            patient=request.user, is_active=True
        ).count()
        reports_qs = LabReport.objects.filter(patient=request.user).prefetch_related(
            "results"
        )
        latest_report = reports_qs.first()
        flagged_results = (
            BiomarkerResult.objects.filter(report__patient=request.user)
            .exclude(status=BiomarkerResult.STATUS_NORMAL)
            .select_related("report")
            .order_by("-report__report_date", "-report__created_at")[:6]
        )

        # Last 7-day trend
        weekly_trend = []
        for offset in range(6, -1, -1):
            d = today - timedelta(days=offset)
            day_data = get_daily_schedule_and_adherence(request.user, d)
            weekly_trend.append(
                {
                    "date": d.isoformat(),
                    "label": d.strftime("%a"),
                    "adherence_rate": day_data["adherence_rate"],
                    "taken": day_data["taken_count"],
                    "missed": day_data["missed_count"],
                    "total": day_data["total_doses"],
                }
            )

        caregivers_count = CaregiverLink.objects.filter(
            patient=request.user, status=CaregiverLink.STATUS_ACTIVE
        ).count()

        return Response(
            {
                "role": "patient",
                "user": UserProfileSerializer(profile).data,
                "active_medications": active_meds_count,
                "total_reports": reports_qs.count(),
                "flagged_biomarkers_count": len(flagged_results),
                "active_caregivers": caregivers_count,
                "passport_enabled": bool(profile.passport_enabled and profile.share_token),
                "today": daily,
                "weekly_trend": weekly_trend,
                "latest_report": (
                    LabReportSerializer(latest_report).data if latest_report else None
                ),
                "flagged_results": [
                    {
                        "id": r.id,
                        "report_id": r.report_id,
                        "report_date": r.report.report_date.isoformat(),
                        "name": r.name,
                        "value": r.value,
                        "unit": r.unit,
                        "ref_display": r.ref_display,
                        "status": r.status,
                    }
                    for r in flagged_results
                ],
                "disclaimer": get_disclaimer(profile.preferred_language),
            }
        )


class LabMetaView(APIView):
    def get(self, request):
        return Response(
            {
                "disclaimers": DISCLAIMERS,
                "sample_report": SAMPLE_LAB_TEXT,
                "llm_configured": bool(settings.GEMINI_API_KEY or settings.OPENAI_API_KEY),
                "llm_provider": (
                    "gemini"
                    if settings.GEMINI_API_KEY
                    else "openai"
                    if settings.OPENAI_API_KEY
                    else None
                ),
            }
        )


class LabReportListView(APIView):
    def get(self, request):
        profile = _get_or_create_profile(request.user)
        if profile.role == UserProfile.ROLE_PATIENT:
            reports = LabReport.objects.filter(patient=request.user).prefetch_related(
                "results"
            )
        else:
            linked_ids = CaregiverLink.objects.filter(
                caregiver=request.user, status=CaregiverLink.STATUS_ACTIVE
            ).values_list("patient_id", flat=True)
            reports = LabReport.objects.filter(patient_id__in=linked_ids).prefetch_related(
                "results"
            )
        return Response(LabReportSerializer(reports, many=True).data)


class LabReportDetailView(APIView):
    def get(self, request, pk):
        profile = _get_or_create_profile(request.user)
        if profile.role == UserProfile.ROLE_PATIENT:
            report = get_object_or_404(LabReport, id=pk, patient=request.user)
        else:
            linked_ids = CaregiverLink.objects.filter(
                caregiver=request.user, status=CaregiverLink.STATUS_ACTIVE
            ).values_list("patient_id", flat=True)
            report = get_object_or_404(LabReport, id=pk, patient_id__in=linked_ids)
        return Response(LabReportSerializer(report).data)

    def delete(self, request, pk):
        _ensure_patient(request.user)
        report = get_object_or_404(LabReport, id=pk, patient=request.user)
        report.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AnalyzeLabReportView(APIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        _ensure_patient(request.user)
        language = (request.data.get("language") or "en").strip().lower()
        if language not in ("en", "hi", "mr"):
            language = "en"

        title = (request.data.get("title") or "").strip()[:180]
        raw_text = (request.data.get("raw_text") or "").strip()
        source_type = LabReport.SOURCE_PASTE
        report_date = _parse_date_param(request.data.get("report_date"))

        uploaded_file = request.FILES.get("file")
        if uploaded_file:
            try:
                raw_text, source_type = extract_text_from_upload(uploaded_file)
            except ValueError as exc:
                return Response(
                    {"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST
                )
            if not title:
                title = uploaded_file.name.rsplit(".", 1)[0][:180]

        if not raw_text:
            return Response(
                {"detail": "Please paste lab report text or upload a .txt / .pdf file."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not title:
            title = f"Diagnostic Lab Report ({report_date.isoformat()})"

        analysis = analyze_lab_text(raw_text, language=language)
        if not analysis["results"]:
            return Response(
                {
                    "detail": (
                        "No supported biomarkers were recognized. Include values like "
                        "Fasting Glucose, HbA1c, Total Cholesterol, Hemoglobin, Platelets, "
                        "Vitamin D, TSH, Creatinine, WBC, or Vitamin B12."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        report = LabReport.objects.create(
            patient=request.user,
            title=title,
            source_type=source_type,
            raw_text=raw_text,
            analysis_level=analysis["analysis_level"],
            llm_provider=analysis["llm_provider"],
            ai_summary=analysis["ai_summary"],
            report_date=report_date,
        )

        BiomarkerResult.objects.bulk_create(
            [
                BiomarkerResult(
                    report=report,
                    code=item["code"],
                    name=item["name"],
                    value=item["value"],
                    unit=item["unit"],
                    ref_low=item["ref_low"],
                    ref_high=item["ref_high"],
                    ref_display=item["ref_display"],
                    status=item["status"],
                    explanations=item["explanations"],
                )
                for item in analysis["results"]
            ]
        )

        report = LabReport.objects.prefetch_related("results").get(id=report.id)
        return Response(
            {
                "report": LabReportSerializer(report).data,
                "disclaimer": analysis["disclaimer"],
                "disclaimers": DISCLAIMERS,
            },
            status=status.HTTP_201_CREATED,
        )


class EnhanceLabReportLanguageView(APIView):
    """Optionally call Level 2 LLM for a specific language on an already-saved report."""

    def post(self, request, pk):
        _ensure_patient(request.user)
        report = get_object_or_404(
            LabReport.objects.prefetch_related("results"), id=pk, patient=request.user
        )
        lang = (request.data.get("language") or "en").strip().lower()
        if lang not in ("en", "hi", "mr"):
            lang = "en"

        result_dicts = [
            {
                "name": r.name,
                "value": r.value,
                "unit": r.unit,
                "ref_display": r.ref_display,
                "status": r.status,
            }
            for r in report.results.all()
        ]
        enhanced, provider = synthesize_level2_summary(result_dicts, language=lang)
        if enhanced:
            summary = dict(report.ai_summary or {})
            summary[lang] = enhanced
            report.ai_summary = summary
            report.analysis_level = LabReport.LEVEL_2
            report.llm_provider = provider
            report.save(update_fields=["ai_summary", "analysis_level", "llm_provider"])

        return Response(LabReportSerializer(report).data)


class TimelineView(APIView):
    def get(self, request):
        profile = _get_or_create_profile(request.user)
        if profile.role == UserProfile.ROLE_PATIENT:
            target_patient = request.user
        else:
            link = (
                CaregiverLink.objects.filter(
                    caregiver=request.user, status=CaregiverLink.STATUS_ACTIVE
                )
                .select_related("patient")
                .first()
            )
            if not link:
                return Response({"events": []})
            target_patient = link.patient

        events = []
        today = timezone.localdate()
        slot_times = {
            "Morning": time(8, 0),
            "Afternoon": time(13, 30),
            "Night": time(20, 30),
        }

        # 1. Recent logged adherence events
        logs = DoseLog.objects.filter(patient=target_patient).select_related("medication")[:60]
        logged_keys = set()
        for log in logs:
            logged_keys.add((log.medication_id, log.dose_date, log.timing))
            events.append(
                {
                    "id": f"log-{log.id}",
                    "type": "dose_log",
                    "status": "Taken" if log.status == DoseLog.STATUS_TAKEN else "Missed",
                    "title": f"{log.medication.name} ({log.medication.dosage})",
                    "subtitle": f"{log.timing} dose • {log.medication.get_meal_relation_display()}",
                    "description": (
                        "Dose confirmed as taken."
                        if log.status == DoseLog.STATUS_TAKEN
                        else "Dose marked as missed. Do not double-dose; consult your doctor if unsure."
                    ),
                    "event_date": log.dose_date.isoformat(),
                    "timestamp": timezone.localtime(log.logged_at).isoformat(),
                    "meta": {"timing": log.timing, "medication_id": log.medication_id},
                }
            )

        # 2. Unlogged scheduled doses for today (so timeline unifies scheduled + logged + reports)
        meds = Medication.objects.filter(patient=target_patient, is_active=True)
        for med in meds:
            if not med.is_scheduled_on(today):
                continue
            for timing in med.sorted_timings():
                if (med.id, today, timing) in logged_keys:
                    continue
                dt = timezone.make_aware(
                    datetime.combine(today, slot_times.get(timing, time(9, 0)))
                )
                events.append(
                    {
                        "id": f"sched-{med.id}-{today.isoformat()}-{timing}",
                        "type": "scheduled_dose",
                        "status": "Scheduled",
                        "title": f"{med.name} ({med.dosage})",
                        "subtitle": f"{timing} • {med.get_meal_relation_display()}",
                        "description": "Upcoming scheduled dose for today.",
                        "event_date": today.isoformat(),
                        "timestamp": dt.isoformat(),
                        "meta": {"timing": timing, "medication_id": med.id},
                    }
                )

        # 3. Analyzed diagnostic lab reports
        reports = LabReport.objects.filter(patient=target_patient).prefetch_related("results")
        for report in reports:
            results = list(report.results.all())
            flagged = [r for r in results if r.status != "Normal"]
            critical = [r for r in results if r.status == "Critical"]
            if critical:
                badge = "Critical"
            elif flagged:
                badge = "Attention"
            else:
                badge = "Normal"
            events.append(
                {
                    "id": f"report-{report.id}",
                    "type": "lab_report",
                    "status": badge,
                    "title": report.title,
                    "subtitle": f"{len(results)} biomarkers analyzed • {len(flagged)} flagged",
                    "description": (report.ai_summary or {}).get(
                        profile.preferred_language
                    )
                    or (report.ai_summary or {}).get("en", ""),
                    "event_date": report.report_date.isoformat(),
                    "timestamp": timezone.localtime(report.created_at).isoformat(),
                    "meta": {
                        "report_id": report.id,
                        "analysis_level": report.analysis_level,
                        "flagged_count": len(flagged),
                    },
                }
            )

        events.sort(key=lambda e: (e["event_date"], e["timestamp"]), reverse=True)
        return Response({"events": events})


class PassportMeView(APIView):
    def get(self, request):
        profile = _ensure_patient(request.user)
        return Response(_build_passport_payload(profile, include_url=True))


class PassportRegenerateView(APIView):
    def post(self, request):
        profile = _ensure_patient(request.user)
        profile.regenerate_share_token()
        return Response(_build_passport_payload(profile, include_url=True))


class PassportRevokeView(APIView):
    def post(self, request):
        profile = _ensure_patient(request.user)
        profile.revoke_share_token()
        return Response(_build_passport_payload(profile, include_url=True))


class PublicPassportView(APIView):
    """Read-only, publicly accessible ONLY via a valid unrevoked share_token."""

    permission_classes = [permissions.AllowAny]

    def get(self, _request, token: str):
        profile = UserProfile.objects.filter(
            share_token=token, passport_enabled=True
        ).select_related("user").first()
        if not profile:
            return Response(
                {"detail": "This Health Passport link is invalid or has been revoked."},
                status=status.HTTP_404_NOT_FOUND,
                headers={"X-Robots-Tag": "noindex, nofollow"},
            )
        payload = _build_passport_payload(profile, include_url=False)
        return Response(
            payload,
            headers={
                "X-Robots-Tag": "noindex, nofollow",
                "Cache-Control": "no-store",
            },
        )


class CaregiverLinksView(APIView):
    def get(self, request):
        profile = _get_or_create_profile(request.user)
        if profile.role == UserProfile.ROLE_PATIENT:
            links = CaregiverLink.objects.filter(patient=request.user).select_related(
                "patient__profile", "caregiver__profile"
            )
        else:
            links = CaregiverLink.objects.filter(caregiver=request.user).select_related(
                "patient__profile", "caregiver__profile"
            )
        return Response(CaregiverLinkSerializer(links, many=True).data)

    def post(self, request):
        _ensure_patient(request.user)
        username = (request.data.get("caregiver_username") or "").strip()
        relationship = (request.data.get("relationship") or "Family Member").strip()[:60]
        if not username:
            return Response(
                {"detail": "Enter a caregiver username."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        caregiver = User.objects.filter(username__iexact=username).first()
        if not caregiver:
            return Response(
                {"detail": f"No user found with username '{username}'."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if caregiver == request.user:
            return Response(
                {"detail": "You cannot link yourself as a caregiver."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        _get_or_create_profile(caregiver)

        link, _ = CaregiverLink.objects.update_or_create(
            patient=request.user,
            caregiver=caregiver,
            defaults={
                "relationship": relationship,
                "status": CaregiverLink.STATUS_ACTIVE,
                "approved_at": timezone.now(),
            },
        )
        return Response(
            CaregiverLinkSerializer(link).data, status=status.HTTP_201_CREATED
        )


class CaregiverLinkDetailView(APIView):
    def delete(self, request, pk):
        _ensure_patient(request.user)
        link = get_object_or_404(CaregiverLink, id=pk, patient=request.user)
        link.status = CaregiverLink.STATUS_REVOKED
        link.save(update_fields=["status"])
        return Response(CaregiverLinkSerializer(link).data)


class CaregiverDashboardView(APIView):
    def get(self, request):
        profile = _get_or_create_profile(request.user)
        today = timezone.localdate()

        if profile.role == UserProfile.ROLE_PATIENT:
            # Show patient their own caregiver-view preview + list of caregivers
            links = CaregiverLink.objects.filter(patient=request.user).select_related(
                "caregiver__profile", "patient__profile"
            )
            return Response(
                {
                    "role": "patient",
                    "links": CaregiverLinkSerializer(links, many=True).data,
                    "patients": [],
                    "disclaimer": get_disclaimer(profile.preferred_language),
                }
            )

        active_links = CaregiverLink.objects.filter(
            caregiver=request.user, status=CaregiverLink.STATUS_ACTIVE
        ).select_related("patient__profile")

        patient_cards = []
        for link in active_links:
            patient = link.patient
            p_profile = _get_or_create_profile(patient)
            daily = get_daily_schedule_and_adherence(patient, today)

            # Highlight missed doses from last 7 days
            week_ago = today - timedelta(days=6)
            missed_logs = (
                DoseLog.objects.filter(
                    patient=patient,
                    status=DoseLog.STATUS_MISSED,
                    dose_date__gte=week_ago,
                )
                .select_related("medication")
                .order_by("-dose_date", "-logged_at")[:15]
            )
            missed_items = [
                {
                    "id": log.id,
                    "medication_name": log.medication.name,
                    "dosage": log.medication.dosage,
                    "timing": log.timing,
                    "dose_date": log.dose_date.isoformat(),
                    "logged_at": log.logged_at.isoformat(),
                }
                for log in missed_logs
            ]

            flagged_labs = (
                BiomarkerResult.objects.filter(report__patient=patient)
                .exclude(status=BiomarkerResult.STATUS_NORMAL)
                .select_related("report")
                .order_by("-report__report_date", "-report__created_at")[:12]
            )
            flagged_items = [
                {
                    "id": r.id,
                    "report_id": r.report_id,
                    "report_title": r.report.title,
                    "report_date": r.report.report_date.isoformat(),
                    "name": r.name,
                    "value": r.value,
                    "unit": r.unit,
                    "ref_display": r.ref_display,
                    "status": r.status,
                }
                for r in flagged_labs
            ]

            patient_cards.append(
                {
                    "link_id": link.id,
                    "patient_username": patient.username,
                    "patient_name": p_profile.full_name or patient.username,
                    "relationship": link.relationship,
                    "approved_at": link.approved_at.isoformat(),
                    "read_only": True,
                    "today": daily,
                    "missed_doses": missed_items,
                    "flagged_labs": flagged_items,
                }
            )

        return Response(
            {
                "role": "caregiver",
                "links": CaregiverLinkSerializer(active_links, many=True).data,
                "patients": patient_cards,
                "disclaimer": get_disclaimer(profile.preferred_language),
            }
        )
