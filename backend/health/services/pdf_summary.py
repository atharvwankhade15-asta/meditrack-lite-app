"""Professional PDF Health Summary generator using ReportLab (pure Python, free)."""

import io
from datetime import timedelta

from django.utils import timezone
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from ..models import CaregiverLink, DoseLog, LabReport, Medication, UserProfile
from .adherence import get_daily_schedule_and_adherence
from .lab_analyzer import get_disclaimer

NAVY = colors.HexColor("#0F172A")
TEAL = colors.HexColor("#0D9488")
TEAL_LIGHT = colors.HexColor("#E6F7F5")
SLATE = colors.HexColor("#475569")
BORDER = colors.HexColor("#CBD5E1")
BG_ALT = colors.HexColor("#F8FAFC")
AMBER_BG = colors.HexColor("#FEF3C7")
AMBER_TEXT = colors.HexColor("#92400E")
RED = colors.HexColor("#B91C1C")
GREEN = colors.HexColor("#047857")
ORANGE = colors.HexColor("#C2410C")


class NumberedCanvas(canvas.Canvas):
    """Adds clean footer with page numbers ('Page X of Y') on every page."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_footer(total)
            super().showPage()
        super().save()

    def _draw_footer(self, total_pages: int):
        self.saveState()
        self.setStrokeColor(BORDER)
        self.setLineWidth(0.5)
        self.line(1.6 * cm, 1.45 * cm, A4[0] - 1.6 * cm, 1.45 * cm)
        self.setFont("Helvetica", 8)
        self.setFillColor(SLATE)
        self.drawString(
            1.6 * cm,
            1.0 * cm,
            "MediTrack Lite — Informational health summary (not a medical diagnosis).",
        )
        self.drawRightString(
            A4[0] - 1.6 * cm,
            1.0 * cm,
            f"Page {self._pageNumber} of {total_pages}",
        )
        self.restoreState()


def _adherence_stats_range(patient, days: int) -> dict:
    today = timezone.localdate()
    taken = missed = pending = total = 0
    daily_points = []
    for offset in range(days - 1, -1, -1):
        d = today - timedelta(days=offset)
        day = get_daily_schedule_and_adherence(patient, d)
        taken += day["taken_count"]
        missed += day["missed_count"]
        pending += day["pending_count"]
        total += day["total_doses"]
        daily_points.append((d.strftime("%a" if days == 7 else "%d"), day["adherence_rate"]))
    rate = round((taken / total) * 100) if total else 0
    return {
        "taken": taken,
        "missed": missed,
        "pending": pending,
        "total": total,
        "rate": rate,
        "daily_points": daily_points,
    }


def _make_weekly_chart(points: list[tuple[str, int]]) -> Drawing:
    drawing = Drawing(470, 125)
    chart = VerticalBarChart()
    chart.x = 35
    chart.y = 22
    chart.height = 88
    chart.width = 420
    chart.data = [[p[1] for p in points]]
    chart.categoryAxis.categoryNames = [p[0] for p in points]
    chart.categoryAxis.labels.fontSize = 8
    chart.categoryAxis.labels.fillColor = SLATE
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueMax = 100
    chart.valueAxis.valueStep = 25
    chart.valueAxis.labels.fontSize = 7
    chart.valueAxis.labels.fillColor = SLATE
    chart.bars[0].fillColor = TEAL
    chart.bars[0].strokeColor = None
    chart.barSpacing = 4
    drawing.add(chart)
    return drawing


def generate_health_summary_pdf(patient, include_caregivers: bool = True) -> bytes:
    """Build a downloadable PDF byte stream for the authorized patient."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=1.6 * cm,
        leftMargin=1.6 * cm,
        topMargin=1.6 * cm,
        bottomMargin=1.9 * cm,
        title="MediTrack Lite Health Summary",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "MTTitle", parent=styles["Heading1"], fontSize=18, textColor=colors.white, spaceAfter=2
    )
    subtitle_style = ParagraphStyle(
        "MTSub", parent=styles["Normal"], fontSize=9, textColor=colors.HexColor("#CCFBF1")
    )
    h2_style = ParagraphStyle(
        "MTH2",
        parent=styles["Heading2"],
        fontSize=11.5,
        textColor=NAVY,
        spaceBefore=12,
        spaceAfter=5,
        borderPadding=(0, 0, 2, 0),
    )
    body_style = ParagraphStyle(
        "MTBody", parent=styles["Normal"], fontSize=8.8, textColor=SLATE, leading=12
    )
    cell_style = ParagraphStyle(
        "MTCell", parent=styles["Normal"], fontSize=8.2, textColor=NAVY, leading=10.5
    )

    profile = getattr(patient, "profile", None)
    patient_name = profile.full_name if profile and profile.full_name else patient.username
    gen_date = timezone.localtime(timezone.now()).strftime("%Y-%m-%d %H:%M %Z")

    story = []

    # Header Banner
    banner = Table(
        [
            [
                Paragraph("MediTrack Lite — Personal Health Summary", title_style),
                Paragraph(f"Generated:<br/><b>{gen_date}</b>", subtitle_style),
            ]
        ],
        colWidths=[12.6 * cm, 5.2 * cm],
    )
    banner.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), TEAL),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (1, 0), (1, 0), "RIGHT"),
                ("LEFTPADDING", (0, 0), (-1, -1), 14),
                ("RIGHTPADDING", (0, 0), (-1, -1), 14),
                ("TOPPADDING", (0, 0), (-1, -1), 12),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
                ("ROUNDEDCORNERS", [8, 8, 8, 8]),
            ]
        )
    )
    story.append(banner)
    story.append(Spacer(1, 10))

    # 1. Patient Profile Info
    story.append(Paragraph("1. Patient Profile", h2_style))
    prof_rows = [
        [
            Paragraph("<b>Name:</b> " + patient_name, cell_style),
            Paragraph("<b>Username:</b> " + patient.username, cell_style),
        ],
        [
            Paragraph("<b>Blood Group:</b> " + ((profile.blood_group if profile else "") or "Not specified"), cell_style),
            Paragraph("<b>Emergency Contact:</b> " + ((profile.emergency_contact if profile else "") or "Not specified"), cell_style),
        ],
        [
            Paragraph("<b>Known Allergies:</b> " + ((profile.allergies if profile else "") or "None reported"), cell_style),
            Paragraph("<b>Preferred Language:</b> " + ((profile.preferred_language if profile else "en").upper()), cell_style),
        ],
    ]
    prof_tbl = Table(prof_rows, colWidths=[8.9 * cm, 8.9 * cm])
    prof_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), BG_ALT),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(prof_tbl)

    # 2. Current Medication List & Schedules
    story.append(Paragraph("2. Current Medications & Schedules", h2_style))
    meds = list(Medication.objects.filter(patient=patient, is_active=True))
    if not meds:
        story.append(Paragraph("No active medications recorded.", body_style))
    else:
        med_rows = [["Medication", "Dosage", "Timing", "Meal Cue", "Duration", "Supply / Refill"]]
        for m in meds:
            est = m.get_refill_estimate()
            supply_txt = (
                f"{est['quantity_available']} left (~{est['days_remaining']}d)"
                if est["tracked"]
                else "Not tracked"
            )
            duration_txt = f"{m.start_date} to {m.end_date}" if m.end_date else f"From {m.start_date} (Ongoing)"
            med_rows.append(
                [
                    Paragraph(f"<b>{m.name}</b>", cell_style),
                    m.dosage,
                    ", ".join(m.sorted_timings()),
                    m.get_meal_relation_display(),
                    duration_txt,
                    supply_txt,
                ]
            )
        med_tbl = Table(
            med_rows,
            colWidths=[3.4 * cm, 2.0 * cm, 3.0 * cm, 2.4 * cm, 4.0 * cm, 3.0 * cm],
            repeatRows=1,
        )
        med_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 7.8),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_ALT]),
                    ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(med_tbl)

    # 3. Weekly & Monthly Adherence Statistics + Vector Bar Chart
    story.append(Paragraph("3. Medication Adherence Statistics", h2_style))
    stats_7 = _adherence_stats_range(patient, 7)
    stats_30 = _adherence_stats_range(patient, 30)
    kpi_tbl = Table(
        [
            ["Window", "Adherence Rate", "Taken", "Missed", "Pending", "Scheduled Total"],
            ["Last 7 Days", f"{stats_7['rate']}%", stats_7["taken"], stats_7["missed"], stats_7["pending"], stats_7["total"]],
            ["Last 30 Days", f"{stats_30['rate']}%", stats_30["taken"], stats_30["missed"], stats_30["pending"], stats_30["total"]],
        ],
        colWidths=[3.2 * cm, 3.0 * cm, 2.6 * cm, 2.6 * cm, 2.6 * cm, 3.8 * cm],
    )
    kpi_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), TEAL_LIGHT),
                ("TEXTCOLOR", (0, 0), (-1, 0), NAVY),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTNAME", (1, 1), (1, -1), "Helvetica-Bold"),
                ("TEXTCOLOR", (1, 1), (1, -1), TEAL),
                ("FONTSIZE", (0, 0), (-1, -1), 8.2),
                ("ALIGN", (1, 0), (-1, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(kpi_tbl)
    story.append(Spacer(1, 6))
    story.append(Paragraph("<i>7-Day Daily Adherence Rate (%)</i>", body_style))
    story.append(_make_weekly_chart(stats_7["daily_points"]))

    # 4. Available Lab Report Summaries
    story.append(Paragraph("4. Lab Report Summaries", h2_style))
    reports = list(LabReport.objects.filter(patient=patient).prefetch_related("results")[:3])
    if not reports:
        story.append(Paragraph("No analyzed lab reports recorded.", body_style))
    else:
        for rep in reports:
            story.append(
                Paragraph(
                    f"<b>{rep.title}</b> ({rep.report_date.isoformat()}) — "
                    f"{(rep.ai_summary or {}).get('en', '')}",
                    body_style,
                )
            )
            story.append(Spacer(1, 4))
            res_rows = [["Biomarker", "Value", "Reference Interval", "Status"]]
            for r in rep.results.all():
                res_rows.append([r.name, f"{r.value} {r.unit}", r.ref_display, r.status])
            rtbl = Table(res_rows, colWidths=[6.2 * cm, 3.6 * cm, 5.0 * cm, 3.0 * cm], repeatRows=1)
            style_cmds = [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_ALT]),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
            ]
            for idx, r in enumerate(rep.results.all(), 1):
                clr = (
                    RED if r.status == "Critical"
                    else ORANGE if r.status == "High"
                    else colors.HexColor("#B45309") if r.status == "Low"
                    else GREEN
                )
                style_cmds.append(("TEXTCOLOR", (3, idx), (3, idx), clr))
                style_cmds.append(("FONTNAME", (3, idx), (3, idx), "Helvetica-Bold"))
            rtbl.setStyle(TableStyle(style_cmds))
            story.append(rtbl)
            story.append(Spacer(1, 6))

    # 5. Recent Health Timeline (last 10 logged events)
    story.append(Paragraph("5. Recent Dose Log Activity", h2_style))
    recent_logs = list(
        DoseLog.objects.filter(patient=patient)
        .select_related("medication")
        .order_by("-dose_date", "-logged_at")[:10]
    )
    if not recent_logs:
        story.append(Paragraph("No dose adherence events logged yet.", body_style))
    else:
        t_rows = [["Date", "Slot", "Medication", "Status"]]
        for log in recent_logs:
            t_rows.append(
                [
                    log.dose_date.isoformat(),
                    log.timing,
                    f"{log.medication.name} ({log.medication.dosage})",
                    log.status.capitalize(),
                ]
            )
        ttbl = Table(t_rows, colWidths=[3.2 * cm, 3.0 * cm, 8.6 * cm, 3.0 * cm], repeatRows=1)
        ttbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), TEAL_LIGHT),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_ALT]),
                    ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                ]
            )
        )
        story.append(ttbl)

    # 6. Authorized Caregivers (only when permitted)
    if include_caregivers:
        story.append(Paragraph("6. Authorized Family Caregivers", h2_style))
        links = list(
            CaregiverLink.objects.filter(
                patient=patient, status=CaregiverLink.STATUS_ACTIVE
            ).select_related("caregiver__profile")
        )
        if not links:
            story.append(Paragraph("No active caregivers authorized.", body_style))
        else:
            c_rows = [["Name", "Relationship", "Access", "Approved Date"]]
            for link in links:
                cp = getattr(link.caregiver, "profile", None)
                cname = cp.full_name if cp and cp.full_name else link.caregiver.username
                c_rows.append(
                    [cname, link.relationship, "Read-Only", link.approved_at.strftime("%Y-%m-%d")]
                )
            ctbl = Table(c_rows, colWidths=[5.4 * cm, 5.4 * cm, 3.2 * cm, 3.8 * cm], repeatRows=1)
            ctbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), BG_ALT),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                        ("TOPPADDING", (0, 0), (-1, -1), 4),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            story.append(ctbl)

    # Medical Disclaimer box
    story.append(Spacer(1, 12))
    disc = Table(
        [[Paragraph(f"<b>Medical Disclaimer:</b> {get_disclaimer('en')}", ParagraphStyle("Disc", fontSize=7.8, textColor=AMBER_TEXT, leading=11))]],
        colWidths=[17.8 * cm],
    )
    disc.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), AMBER_BG),
                ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#F59E0B")),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    story.append(disc)

    doc.build(story, canvasmaker=NumberedCanvas)
    return buffer.getvalue()
