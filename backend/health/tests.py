"""Automated API and service tests for MediTrack Lite."""

from datetime import timedelta
import re

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from health.models import CaregiverLink, Medication, UserProfile
from health.services.lab_analyzer import SAMPLE_LAB_TEXT, parse_biomarkers_level1

User = get_user_model()


class MediTrackLiteApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.patient = User.objects.create_user("alice", password="Password123!")
        self.patient_profile = UserProfile.objects.create(
            user=self.patient, role=UserProfile.ROLE_PATIENT, full_name="Alice Patel"
        )
        self.patient_profile.ensure_share_token()

        self.caregiver = User.objects.create_user("bob", password="Password123!")
        UserProfile.objects.create(
            user=self.caregiver, role=UserProfile.ROLE_CAREGIVER, full_name="Bob Patel"
        )
        CaregiverLink.objects.create(
            patient=self.patient,
            caregiver=self.caregiver,
            relationship="Brother",
            status=CaregiverLink.STATUS_ACTIVE,
        )

    def _auth_as(self, username, password="Password123!"):
        resp = self.client.post(
            reverse("auth-login"),
            {"username": username, "password": password},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")

    def test_medication_crud_and_dose_adherence(self):
        self._auth_as("alice")
        today = timezone.localdate().isoformat()
        create = self.client.post(
            "/api/medications/",
            {
                "name": "Metformin",
                "dosage": "500mg",
                "timings": ["Morning", "Night"],
                "meal_relation": "after_food",
                "start_date": today,
                "duration_days": 10,
            },
            format="json",
        )
        self.assertEqual(create.status_code, status.HTTP_201_CREATED)
        med_id = create.data["id"]

        # Log 1 of 2 doses as taken -> 50%
        log1 = self.client.post(
            reverse("doses-log"),
            {"medication_id": med_id, "timing": "Morning", "status": "taken"},
            format="json",
        )
        self.assertEqual(log1.status_code, status.HTTP_200_OK)
        self.assertEqual(log1.data["daily"]["adherence_rate"], 50)

        # Log 2nd dose as missed -> still 50%, missed_count=1
        log2 = self.client.post(
            reverse("doses-log"),
            {"medication_id": med_id, "timing": "Night", "status": "missed"},
            format="json",
        )
        self.assertEqual(log2.data["daily"]["adherence_rate"], 50)
        self.assertEqual(log2.data["daily"]["missed_count"], 1)

        # Toggle 2nd dose to taken -> 100%
        log3 = self.client.post(
            reverse("doses-log"),
            {"medication_id": med_id, "timing": "Night", "status": "taken"},
            format="json",
        )
        self.assertEqual(log3.data["daily"]["adherence_rate"], 100)

    def test_caregiver_is_strictly_read_only(self):
        med = Medication.objects.create(
            patient=self.patient,
            name="Vitamin D3",
            dosage="2000 IU",
            timings=["Afternoon"],
            meal_relation="after_food",
            start_date=timezone.localdate() - timedelta(days=1),
        )
        self._auth_as("bob")

        # Caregiver can view linked patient dashboard
        dash = self.client.get(reverse("caregiver-dashboard"))
        self.assertEqual(dash.status_code, status.HTTP_200_OK)
        self.assertEqual(len(dash.data["patients"]), 1)
        self.assertTrue(dash.data["patients"][0]["read_only"])

        # Caregiver CANNOT create/edit/delete medications
        create_attempt = self.client.post(
            "/api/medications/",
            {"name": "Hack", "dosage": "1mg", "timings": ["Morning"]},
            format="json",
        )
        self.assertEqual(create_attempt.status_code, status.HTTP_403_FORBIDDEN)

        delete_attempt = self.client.delete(f"/api/medications/{med.id}/")
        self.assertEqual(delete_attempt.status_code, status.HTTP_403_FORBIDDEN)

    def test_level1_lab_analyzer_and_multilingual_explanations(self):
        results = parse_biomarkers_level1(SAMPLE_LAB_TEXT)
        self.assertGreaterEqual(len(results), 8)
        by_code = {r["code"]: r for r in results}
        self.assertEqual(by_code["fasting_glucose"]["status"], "High")
        self.assertEqual(by_code["vitamin_d"]["status"], "Low")
        self.assertEqual(by_code["hemoglobin"]["status"], "Normal")
        for lang in ("en", "hi", "mr"):
            self.assertTrue(by_code["fasting_glucose"]["explanations"][lang]["summary"])

        self._auth_as("alice")
        resp = self.client.post(
            reverse("lab-analyze"),
            {"raw_text": SAMPLE_LAB_TEXT, "language": "hi", "title": "Checkup"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data["report"]["analysis_level"], "level1")
        self.assertIn("ai_summary", resp.data["report"])

    def test_passport_token_public_access_regenerate_and_revoke(self):
        self._auth_as("alice")
        old_token = self.client.get(reverse("passport-me")).data["share_token"]
        self.assertTrue(old_token)

        # Public unauthenticated read succeeds
        anon = APIClient()
        pub_ok = anon.get(reverse("public-passport", args=[old_token]))
        self.assertEqual(pub_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(pub_ok["X-Robots-Tag"], "noindex, nofollow")

        # Regenerate invalidates old token
        regen = self.client.post(reverse("passport-regenerate"))
        new_token = regen.data["share_token"]
        self.assertNotEqual(old_token, new_token)
        self.assertEqual(
            anon.get(reverse("public-passport", args=[old_token])).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            anon.get(reverse("public-passport", args=[new_token])).status_code,
            status.HTTP_200_OK,
        )

        # Revoke disables access immediately
        self.client.post(reverse("passport-revoke"))
        self.assertEqual(
            anon.get(reverse("public-passport", args=[new_token])).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_unified_timeline_endpoint(self):
        self._auth_as("alice")
        Medication.objects.create(
            patient=self.patient,
            name="Pantoprazole",
            dosage="40mg",
            timings=["Morning"],
            meal_relation="before_food",
            start_date=timezone.localdate(),
        )
        self.client.post(
            reverse("lab-analyze"),
            {"raw_text": SAMPLE_LAB_TEXT, "language": "en"},
            format="json",
        )
        resp = self.client.get(reverse("timeline"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        types = {e["type"] for e in resp.data["events"]}
        self.assertIn("scheduled_dose", types)
        self.assertIn("lab_report", types)


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    FRONTEND_URL="https://meditrack-lite-app-1.onrender.com",
)
class AccountRecoveryTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(
            "recover_me",
            email="recover@example.com",
            password="OldStrongPassword1!",
        )

    def tearDown(self):
        cache.clear()

    def test_forgot_credentials_valid_email_sends_username_and_reset_link(self):
        resp = self.client.post(
            reverse("auth-forgot-credentials"),
            {"email": "RECOVER@example.com"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            resp.data["detail"],
            "If an account exists for that email, we've sent recovery instructions.",
        )
        self.assertEqual(resp["Cache-Control"], "no-store")
        self.assertEqual(len(mail.outbox), 1)
        body = mail.outbox[0].body
        self.assertIn("recover_me", body)
        self.assertIn("https://meditrack-lite-app-1.onrender.com/reset-password?uid=", body)
        self.assertIn("&token=", body)

    def test_forgot_credentials_unknown_email_does_not_enumerate(self):
        resp = self.client.post(
            reverse("auth-forgot-credentials"),
            {"email": "nobody@example.com"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            resp.data["detail"],
            "If an account exists for that email, we've sent recovery instructions.",
        )
        self.assertEqual(len(mail.outbox), 0)

    def test_reset_password_confirm_valid_and_single_use(self):
        self.client.post(
            reverse("auth-forgot-credentials"),
            {"email": "recover@example.com"},
            format="json",
        )
        body = mail.outbox[0].body
        match = re.search(r"uid=([^&\s]+)&token=([^\s]+)", body)
        self.assertIsNotNone(match)
        uid, token = match.group(1), match.group(2)

        # Reject weak password
        weak = self.client.post(
            reverse("auth-reset-password-confirm"),
            {"uid": uid, "token": token, "new_password": "123"},
            format="json",
        )
        self.assertEqual(weak.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid reset succeeds
        ok = self.client.post(
            reverse("auth-reset-password-confirm"),
            {"uid": uid, "token": token, "new_password": "NewStrongPassword9!"},
            format="json",
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)

        # Can now login with new password
        login_ok = self.client.post(
            reverse("auth-login"),
            {"username": "recover_me", "password": "NewStrongPassword9!"},
            format="json",
        )
        self.assertEqual(login_ok.status_code, status.HTTP_200_OK)

        # Token is single-use: replaying it returns 400
        replay = self.client.post(
            reverse("auth-reset-password-confirm"),
            {"uid": uid, "token": token, "new_password": "AnotherPassword8!"},
            format="json",
        )
        self.assertEqual(replay.status_code, status.HTTP_400_BAD_REQUEST)

    def test_reset_password_confirm_invalid_or_expired_token(self):
        resp = self.client.post(
            reverse("auth-reset-password-confirm"),
            {"uid": "invalid", "token": "bad-token", "new_password": "NewStrongPassword9!"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_forgot_credentials_rate_limit(self):
        for _ in range(5):
            r = self.client.post(
                reverse("auth-forgot-credentials"),
                {"email": "nobody@example.com"},
                format="json",
            )
            self.assertEqual(r.status_code, status.HTTP_200_OK)
        blocked = self.client.post(
            reverse("auth-forgot-credentials"),
            {"email": "nobody@example.com"},
            format="json",
        )
        self.assertEqual(blocked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_forgot_credentials_returns_generic_200_on_email_failure(self):
        from unittest.mock import patch

        with patch(
            "health.views.send_recovery_email",
            side_effect=RuntimeError("Simulated transport error"),
        ):
            resp = self.client.post(
                reverse("auth-forgot-credentials"),
                {"email": "recover@example.com"},
                format="json",
            )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            resp.data["detail"],
            "If an account exists for that email, we've sent recovery instructions.",
        )

    def test_duplicate_username_and_email_on_signup_return_account_exists(self):
        # Case-insensitive duplicate username
        dup_user = self.client.post(
            reverse("auth-register"),
            {
                "username": "RECOVER_ME",
                "email": "new@example.com",
                "password": "StrongPassword1!",
            },
            format="json",
        )
        self.assertEqual(dup_user.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(dup_user.data["code"], "account_exists")
        self.assertEqual(dup_user.data["field"], "username")

        # Case-insensitive duplicate email
        dup_email = self.client.post(
            reverse("auth-register"),
            {
                "username": "brand_new_user",
                "email": "RECOVER@Example.com",
                "password": "StrongPassword1!",
            },
            format="json",
        )
        self.assertEqual(dup_email.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(dup_email.data["code"], "account_exists")
        self.assertEqual(dup_email.data["field"], "email")

    def test_db_enforces_case_insensitive_uniqueness(self):
        from django.db import IntegrityError, transaction

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                User.objects.create_user("RECOVER_ME", email="u1@example.com", password="x")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                User.objects.create_user("unique_user_2", email="RECOVER@EXAMPLE.COM", password="x")

    def test_register_integrity_error_maps_to_account_exists(self):
        from unittest.mock import patch
        from django.db import IntegrityError

        with patch(
            "health.serializers.RegisterSerializer.save",
            side_effect=IntegrityError("UNIQUE constraint failed: auth_user.email"),
        ):
            resp = self.client.post(
                reverse("auth-register"),
                {
                    "username": "race_user",
                    "email": "race@example.com",
                    "password": "StrongPassword1!",
                },
                format="json",
            )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp.data["code"], "account_exists")
        self.assertEqual(resp.data["field"], "email")
