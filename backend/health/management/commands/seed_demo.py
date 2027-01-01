"""Seed fictional demo accounts and realistic sample health data."""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from health.models import (
    BiomarkerResult,
    CaregiverLink,
    DoseLog,
    LabReport,
    Medication,
    UserProfile,
)
from health.services.lab_analyzer import SAMPLE_LAB_TEXT, analyze_lab_text

User = get_user_model()


class Command(BaseCommand):
    help = "Create fictional demo patient (aarav_demo) and caregiver (meera_caregiver) accounts."

    def handle(self, *args, **options):
        today = timezone.localdate()

        # 1. Patient demo account
        patient, _ = User.objects.get_or_create(
            username="aarav_demo",
            defaults={"email": "aarav.demo@example.com"},
        )
        patient.set_password("Demo@1234")
        patient.save()

        patient_profile, _ = UserProfile.objects.update_or_create(
            user=patient,
            defaults={
                "role": UserProfile.ROLE_PATIENT,
                "full_name": "Aarav Kulkarni",
                "preferred_language": "en",
                "blood_group": "B+",
                "allergies": "Penicillin (mild rash)",
                "emergency_contact": "Meera Kulkarni (+91 98765 43210)",
            },
        )
        patient_profile.ensure_share_token()

        # 2. Caregiver demo account
        caregiver, _ = User.objects.get_or_create(
            username="meera_caregiver",
            defaults={"email": "meera.demo@example.com"},
        )
        caregiver.set_password("Demo@1234")
        caregiver.save()

        UserProfile.objects.update_or_create(
            user=caregiver,
            defaults={
                "role": UserProfile.ROLE_CAREGIVER,
                "full_name": "Meera Kulkarni",
                "preferred_language": "en",
            },
        )

        # 3. Active read-only Caregiver Link
        CaregiverLink.objects.update_or_create(
            patient=patient,
            caregiver=caregiver,
            defaults={
                "relationship": "Daughter / Primary Caregiver",
                "status": CaregiverLink.STATUS_ACTIVE,
                "approved_at": timezone.now() - timedelta(days=5),
            },
        )

        # 4. Sample medications (idempotent reset for clean demo state)
        if not Medication.objects.filter(patient=patient).exists():
            metformin = Medication.objects.create(
                patient=patient,
                name="Metformin",
                dosage="500mg",
                timings=["Morning", "Night"],
                meal_relation=Medication.MEAL_AFTER,
                start_date=today - timedelta(days=14),
                end_date=today + timedelta(days=45),
                notes="Take with a full glass of water after meals.",
                is_active=True,
                quantity_available=10,
                doses_per_intake=1.0,
                low_stock_threshold_days=7,
            )
            atorvastatin = Medication.objects.create(
                patient=patient,
                name="Atorvastatin",
                dosage="10mg",
                timings=["Night"],
                meal_relation=Medication.MEAL_AFTER,
                start_date=today - timedelta(days=20),
                end_date=today + timedelta(days=60),
                notes="Evening cholesterol support.",
                is_active=True,
                quantity_available=28,
                doses_per_intake=1.0,
                low_stock_threshold_days=7,
            )
            vitamin_d = Medication.objects.create(
                patient=patient,
                name="Vitamin D3",
                dosage="2000 IU",
                timings=["Afternoon"],
                meal_relation=Medication.MEAL_AFTER,
                start_date=today - timedelta(days=10),
                end_date=today + timedelta(days=30),
                notes="Best absorbed with lunch.",
                is_active=True,
                quantity_available=3,
                doses_per_intake=1.0,
                low_stock_threshold_days=7,
            )
            pantoprazole = Medication.objects.create(
                patient=patient,
                name="Pantoprazole",
                dosage="40mg",
                timings=["Morning"],
                meal_relation=Medication.MEAL_BEFORE,
                start_date=today - timedelta(days=7),
                end_date=today + timedelta(days=14),
                notes="Take 30 minutes before breakfast.",
                is_active=True,
                quantity_available=14,
                doses_per_intake=1.0,
                low_stock_threshold_days=7,
            )

            # Seed past 4 days of adherence logs + partial today logs
            med_schedule = [
                (metformin, "Morning"),
                (metformin, "Night"),
                (atorvastatin, "Night"),
                (vitamin_d, "Afternoon"),
                (pantoprazole, "Morning"),
            ]
            for offset in (4, 3, 2, 1):
                d = today - timedelta(days=offset)
                for idx, (med, timing) in enumerate(med_schedule):
                    # Mix of taken and occasional missed for realistic caregiver highlights
                    is_missed = (offset == 1 and timing == "Night" and med == atorvastatin) or (
                        offset == 3 and timing == "Afternoon" and med == vitamin_d
                    )
                    DoseLog.objects.get_or_create(
                        medication=med,
                        dose_date=d,
                        timing=timing,
                        defaults={
                            "patient": patient,
                            "status": DoseLog.STATUS_MISSED if is_missed else DoseLog.STATUS_TAKEN,
                        },
                    )

            # Today: 2 Taken, 1 Missed, 2 Pending -> live interactive demo!
            DoseLog.objects.get_or_create(
                medication=pantoprazole,
                dose_date=today,
                timing="Morning",
                defaults={"patient": patient, "status": DoseLog.STATUS_TAKEN},
            )
            DoseLog.objects.get_or_create(
                medication=metformin,
                dose_date=today,
                timing="Morning",
                defaults={"patient": patient, "status": DoseLog.STATUS_TAKEN},
            )
            DoseLog.objects.get_or_create(
                medication=vitamin_d,
                dose_date=today,
                timing="Afternoon",
                defaults={"patient": patient, "status": DoseLog.STATUS_MISSED},
            )

        # 5. Sample analyzed lab report (always Level 1 deterministic during seeding)
        if not LabReport.objects.filter(patient=patient).exists():
            analysis = analyze_lab_text(SAMPLE_LAB_TEXT, language="en")
            report = LabReport.objects.create(
                patient=patient,
                title="Annual Metabolic & CBC Panel (Sample)",
                source_type=LabReport.SOURCE_PASTE,
                raw_text=SAMPLE_LAB_TEXT,
                analysis_level=LabReport.LEVEL_1,
                llm_provider="",
                ai_summary=analysis["ai_summary"],
                report_date=today - timedelta(days=2),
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

        self.stdout.write(
            self.style.SUCCESS(
                "Seeded MediTrack Lite demo data!\n"
                "  Patient:   aarav_demo / Demo@1234\n"
                "  Caregiver: meera_caregiver / Demo@1234\n"
                f"  Passport Token: {patient_profile.share_token}"
            )
        )
