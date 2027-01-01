"""Automated API and service tests for MediTrack Lite."""

from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import TestCase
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


class RegistrationAndUniquenessTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.existing = User.objects.create_user(
            "existing_user",
            email="existing@example.com",
            password="ExistingPassword1!",
        )

    def test_register_and_login_success(self):
        reg = self.client.post(
            reverse("auth-register"),
            {
                "username": "new_patient",
                "email": "New.Patient@Example.com",
                "password": "StrongPassword1!",
                "full_name": "New Patient",
                "role": "patient",
            },
            format="json",
        )
        self.assertEqual(reg.status_code, status.HTTP_201_CREATED)
        self.assertEqual(reg.data["user"]["email"], "new.patient@example.com")

        login = self.client.post(
            reverse("auth-login"),
            {"username": "new_patient", "password": "StrongPassword1!"},
            format="json",
        )
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        self.assertIn("access", login.data)

    def test_duplicate_username_and_email_on_signup_return_account_exists(self):
        # Case-insensitive duplicate username
        dup_user = self.client.post(
            reverse("auth-register"),
            {
                "username": "EXISTING_USER",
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
                "email": "EXISTING@Example.com",
                "password": "StrongPassword1!",
            },
            format="json",
        )
        self.assertEqual(dup_email.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(dup_email.data["code"], "account_exists")
        self.assertEqual(dup_email.data["field"], "email")

    def test_db_enforces_case_insensitive_uniqueness(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                User.objects.create_user("EXISTING_USER", email="u1@example.com", password="x")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                User.objects.create_user("unique_user_2", email="EXISTING@EXAMPLE.COM", password="x")

    def test_register_integrity_error_maps_to_account_exists(self):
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

    def test_removed_recovery_endpoints_return_404(self):
        r1 = self.client.post(
            "/api/auth/forgot-credentials/",
            {"email": "existing@example.com"},
            format="json",
        )
        r2 = self.client.post(
            "/api/auth/reset-password-confirm/",
            {"uid": "abc", "token": "xyz", "new_password": "StrongPassword1!"},
            format="json",
        )
        self.assertEqual(r1.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(r2.status_code, status.HTTP_404_NOT_FOUND)


class AIUpgradeFeatureTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.patient = User.objects.create_user(
            "upgrade_patient", email="up@example.com", password="Password123!"
        )
        UserProfile.objects.create(
            user=self.patient,
            role=UserProfile.ROLE_PATIENT,
            full_name="Upgrade Patient",
            blood_group="O+",
        ).ensure_share_token()

        self.other_patient = User.objects.create_user(
            "other_patient", email="other@example.com", password="Password123!"
        )
        UserProfile.objects.create(
            user=self.other_patient,
            role=UserProfile.ROLE_PATIENT,
            full_name="Other Patient",
        ).ensure_share_token()

        self.caregiver = User.objects.create_user(
            "upgrade_cg", email="cg@example.com", password="Password123!"
        )
        UserProfile.objects.create(
            user=self.caregiver,
            role=UserProfile.ROLE_CAREGIVER,
            full_name="Upgrade Caregiver",
        )
        CaregiverLink.objects.create(
            patient=self.patient,
            caregiver=self.caregiver,
            relationship="Sister",
            status=CaregiverLink.STATUS_ACTIVE,
        )

    def _auth_as(self, username):
        resp = self.client.post(
            reverse("auth-login"),
            {"username": username, "password": "Password123!"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")

    def test_refill_prediction_and_supply_update(self):
        self._auth_as("upgrade_patient")
        today = timezone.localdate().isoformat()
        create = self.client.post(
            "/api/medications/",
            {
                "name": "Metformin",
                "dosage": "500mg",
                "timings": ["Morning", "Night"],
                "meal_relation": "after_food",
                "start_date": today,
                "quantity_available": 6,
                "doses_per_intake": 1,
                "low_stock_threshold_days": 7,
            },
            format="json",
        )
        self.assertEqual(create.status_code, status.HTTP_201_CREATED)
        med_id = create.data["id"]
        self.assertEqual(create.data["refill"]["daily_usage"], 2.0)
        self.assertEqual(create.data["refill"]["days_remaining"], 3.0)
        self.assertEqual(create.data["refill"]["stock_status"], "critical")

        # Update supply to healthy level
        upd = self.client.patch(
            reverse("medication-supply", args=[med_id]),
            {"quantity_available": 40},
            format="json",
        )
        self.assertEqual(upd.status_code, status.HTTP_200_OK)
        self.assertEqual(upd.data["refill"]["days_remaining"], 20.0)
        self.assertEqual(upd.data["refill"]["stock_status"], "ok")

    def test_adherence_analytics_uses_real_data_and_filters(self):
        today = timezone.localdate()
        med = Medication.objects.create(
            patient=self.patient,
            name="Atorvastatin",
            dosage="10mg",
            timings=["Night"],
            meal_relation="after_food",
            start_date=today - timedelta(days=3),
        )
        self._auth_as("upgrade_patient")
        self.client.post(
            reverse("doses-log"),
            {
                "medication_id": med.id,
                "timing": "Night",
                "status": "taken",
                "date": today.isoformat(),
            },
            format="json",
        )
        resp = self.client.get(f"{reverse('analytics-adherence')}?range=7d&medication_id={med.id}")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["summary"]["taken_count"], 1)
        self.assertEqual(resp.data["summary"]["total_scheduled"], 4)
        self.assertEqual(resp.data["summary"]["adherence_rate"], 25)
        self.assertEqual(len(resp.data["daily_series"]), 7)

    def test_smart_caregiver_alerts_deduplication_and_notifications(self):
        from health.models import Notification

        today = timezone.localdate()
        med = Medication.objects.create(
            patient=self.patient,
            name="Vitamin D3",
            dosage="2000 IU",
            timings=["Afternoon"],
            meal_relation="after_food",
            start_date=today,
        )
        self._auth_as("upgrade_patient")
        # Log missed TWICE -> must not duplicate alerts
        for _ in range(2):
            self.client.post(
                reverse("doses-log"),
                {
                    "medication_id": med.id,
                    "timing": "Afternoon",
                    "status": "missed",
                    "date": today.isoformat(),
                },
                format="json",
            )
        cg_alerts = Notification.objects.filter(
            recipient=self.caregiver, category=Notification.CAT_CAREGIVER
        )
        self.assertEqual(cg_alerts.count(), 1)

        # Caregiver marks alert read and clears read notifications
        self._auth_as("upgrade_cg")
        list_resp = self.client.get(reverse("notifications-list"))
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.data["unread_count"], 1)
        notif_id = list_resp.data["results"][0]["id"]

        read_resp = self.client.post(reverse("notifications-read", args=[notif_id]))
        self.assertEqual(read_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(read_resp.data["unread_count"], 0)

        # Unrelated patient cannot read caregiver's notification
        self._auth_as("other_patient")
        forbidden = self.client.post(reverse("notifications-read", args=[notif_id]))
        self.assertEqual(forbidden.status_code, status.HTTP_404_NOT_FOUND)

    def test_ai_insights_fallback_and_isolation(self):
        self._auth_as("upgrade_patient")
        self.client.post(
            reverse("lab-analyze"),
            {"raw_text": SAMPLE_LAB_TEXT, "language": "en", "title": "Panel 1"},
            format="json",
        )
        # Verify local fallback when no AI keys configured
        with patch.dict("os.environ", {}, clear=False):
            with self.settings(GEMINI_API_KEY="", OPENAI_API_KEY=""):
                summary = self.client.get(f"{reverse('insights-summary')}?lang=en")
                self.assertEqual(summary.status_code, status.HTTP_200_OK)
                self.assertEqual(summary.data["mode"], "local_fallback")
                self.assertGreaterEqual(summary.data["recorded_facts"]["reports_count"], 1)
                self.assertTrue(len(summary.data["doctor_questions"]) >= 1)

                ask = self.client.post(
                    reverse("insights-ask"),
                    {"question": "How is my Vitamin D?", "language": "en"},
                    format="json",
                )
                self.assertEqual(ask.status_code, status.HTTP_200_OK)
                self.assertEqual(ask.data["mode"], "local_fallback")
                self.assertIn("Vitamin D", ask.data["answer"])

        # Other patient must NOT see upgrade_patient's lab data
        self._auth_as("other_patient")
        other_summary = self.client.get(reverse("insights-summary"))
        self.assertEqual(other_summary.status_code, status.HTTP_200_OK)
        self.assertEqual(other_summary.data["recorded_facts"]["reports_count"], 0)

    def test_health_summary_pdf_download_and_auth(self):
        Medication.objects.create(
            patient=self.patient,
            name="Pantoprazole",
            dosage="40mg",
            timings=["Morning"],
            meal_relation="before_food",
            start_date=timezone.localdate(),
            quantity_available=5,
        )
        self._auth_as("upgrade_patient")
        pdf_resp = self.client.get(reverse("health-summary-pdf"))
        self.assertEqual(pdf_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(pdf_resp["Content-Type"], "application/pdf")
        self.assertTrue(pdf_resp.content.startswith(b"%PDF-"))
        self.assertEqual(pdf_resp["Cache-Control"], "no-store")

        # Authorized caregiver can download linked patient's PDF
        self._auth_as("upgrade_cg")
        cg_pdf = self.client.get(reverse("health-summary-pdf"))
        self.assertEqual(cg_pdf.status_code, status.HTTP_200_OK)
        self.assertTrue(cg_pdf.content.startswith(b"%PDF-"))
