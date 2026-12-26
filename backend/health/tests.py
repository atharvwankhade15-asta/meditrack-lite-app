"""Automated API and service tests for MediTrack Lite."""

from datetime import timedelta

from django.contrib.auth import get_user_model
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
