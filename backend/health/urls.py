from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    AdherenceAnalyticsView,
    AnalyzeLabReportView,
    CaregiverDashboardView,
    CaregiverLinkDetailView,
    CaregiverLinksView,
    DashboardSummaryView,
    EnhanceLabReportLanguageView,
    HealthSummaryPdfView,
    InsightsAskView,
    InsightsSummaryView,
    LabMetaView,
    LabReportDetailView,
    LabReportListView,
    LogDoseView,
    LoginView,
    MeView,
    MedicationSupplyView,
    MedicationViewSet,
    NotificationClearView,
    NotificationDeleteView,
    NotificationListView,
    NotificationReadAllView,
    NotificationReadView,
    PassportMeView,
    PassportRegenerateView,
    PassportRevokeView,
    PublicPassportView,
    RegisterView,
    TimelineView,
    TodayDosesView,
)

router = DefaultRouter()
router.register("medications", MedicationViewSet, basename="medication")

urlpatterns = [
    # Auth
    path("auth/register/", RegisterView.as_view(), name="auth-register"),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="auth-refresh"),
    path("auth/me/", MeView.as_view(), name="auth-me"),
    # Dashboard & Doses
    path("dashboard/summary/", DashboardSummaryView.as_view(), name="dashboard-summary"),
    path("doses/today/", TodayDosesView.as_view(), name="doses-today"),
    path("doses/log/", LogDoseView.as_view(), name="doses-log"),
    # Lab Analyzer
    path("lab-reports/meta/", LabMetaView.as_view(), name="lab-meta"),
    path("lab-reports/analyze/", AnalyzeLabReportView.as_view(), name="lab-analyze"),
    path("lab-reports/", LabReportListView.as_view(), name="lab-list"),
    path("lab-reports/<int:pk>/", LabReportDetailView.as_view(), name="lab-detail"),
    path(
        "lab-reports/<int:pk>/enhance/",
        EnhanceLabReportLanguageView.as_view(),
        name="lab-enhance",
    ),
    # Timeline
    path("timeline/", TimelineView.as_view(), name="timeline"),
    # Personal Health Passport (QR)
    path("passport/me/", PassportMeView.as_view(), name="passport-me"),
    path(
        "passport/regenerate/",
        PassportRegenerateView.as_view(),
        name="passport-regenerate",
    ),
    path("passport/revoke/", PassportRevokeView.as_view(), name="passport-revoke"),
    path(
        "public/passport/<str:token>/",
        PublicPassportView.as_view(),
        name="public-passport",
    ),
    # Family Caregiver Mode
    path("caregiver/links/", CaregiverLinksView.as_view(), name="caregiver-links"),
    path(
        "caregiver/links/<int:pk>/",
        CaregiverLinkDetailView.as_view(),
        name="caregiver-link-detail",
    ),
    path(
        "caregiver/dashboard/",
        CaregiverDashboardView.as_view(),
        name="caregiver-dashboard",
    ),
    # Medication supply / refill prediction
    path(
        "medications/<int:pk>/supply/",
        MedicationSupplyView.as_view(),
        name="medication-supply",
    ),
    # Adherence Analytics
    path(
        "analytics/adherence/",
        AdherenceAnalyticsView.as_view(),
        name="analytics-adherence",
    ),
    # AI Health Insights Assistant
    path("insights/summary/", InsightsSummaryView.as_view(), name="insights-summary"),
    path("insights/ask/", InsightsAskView.as_view(), name="insights-ask"),
    # Downloadable PDF Health Summary
    path(
        "reports/health-summary.pdf/",
        HealthSummaryPdfView.as_view(),
        name="health-summary-pdf",
    ),
    # Notification Center & Smart Caregiver Alerts
    path("notifications/", NotificationListView.as_view(), name="notifications-list"),
    path(
        "notifications/read-all/",
        NotificationReadAllView.as_view(),
        name="notifications-read-all",
    ),
    path(
        "notifications/clear/",
        NotificationClearView.as_view(),
        name="notifications-clear",
    ),
    path(
        "notifications/<int:pk>/read/",
        NotificationReadView.as_view(),
        name="notifications-read",
    ),
    path(
        "notifications/<int:pk>/",
        NotificationDeleteView.as_view(),
        name="notifications-delete",
    ),
    # Medication CRUD router
    path("", include(router.urls)),
]
