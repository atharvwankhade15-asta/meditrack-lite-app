import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FlaskConical,
  Moon,
  Package,
  Pill,
  QrCode,
  Sparkles,
  Sun,
  Sunset,
  XCircle,
} from "lucide-react";
import MedicalDisclaimer from "../components/MedicalDisclaimer.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useI18n } from "../context/I18nContext.jsx";
import { apiRequest, downloadHealthSummaryPdf } from "../lib/api.js";

const TIMING_ICON = {
  Morning: Sun,
  Afternoon: Sunset,
  Night: Moon,
};

export default function DashboardPage() {
  const { user } = useAuth();
  const { language, t } = useI18n();
  const [data, setData] = useState(null);
  const [meds, setMeds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingKey, setUpdatingKey] = useState("");
  const [downloading, setDownloading] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const [resp, medsResp] = await Promise.all([
        apiRequest("/dashboard/summary/"),
        user?.role === "caregiver" ? Promise.resolve([]) : apiRequest("/medications/"),
      ]);
      setData(resp);
      setMeds(Array.isArray(medsResp) ? medsResp : []);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load dashboard.");
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const logDose = async (dose, status) => {
    const key = `${dose.medication_id}-${dose.timing}`;
    setUpdatingKey(key);
    try {
      const resp = await apiRequest("/doses/log/", {
        method: "POST",
        body: {
          medication_id: dose.medication_id,
          timing: dose.timing,
          status,
          date: dose.dose_date,
        },
      });
      setData((prev) => ({
        ...prev,
        today: resp.daily,
        weekly_trend: (prev.weekly_trend || []).map((point) =>
          point.date === resp.daily.date
            ? {
                ...point,
                adherence_rate: resp.daily.adherence_rate,
                taken: resp.daily.taken_count,
                missed: resp.daily.missed_count,
                total: resp.daily.total_doses,
              }
            : point
        ),
      }));
    } catch (err) {
      setError(err.message || "Failed to update dose.");
    } finally {
      setUpdatingKey("");
    }
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    setError("");
    try {
      await downloadHealthSummaryPdf();
    } catch (err) {
      setError(err.message || "Could not download PDF summary.");
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  if (user?.role === "caregiver" || data?.role === "caregiver") {
    return (
      <div className="space-y-6">
        <div className="card p-6 sm:p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {t("dashboard.caregiverBannerTitle")}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {t("dashboard.caregiverBannerDesc")}
          </p>
          <Link to="/caregiver" className="btn-primary">
            {t("dashboard.openCaregiver")}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <MedicalDisclaimer language={language} compact />
      </div>
    );
  }

  const today = data?.today || {
    adherence_rate: 0,
    total_doses: 0,
    taken_count: 0,
    missed_count: 0,
    pending_count: 0,
    doses: [],
  };

  const lowStockMeds = meds.filter(
    (m) =>
      m.is_active &&
      m.refill?.tracked &&
      ["low", "critical", "empty"].includes(m.refill.stock_status)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("dashboard.welcome")}, {user?.full_name?.split(" ")[0] || user?.username}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("dashboard.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="btn-secondary text-xs px-3 py-2"
          >
            <Download className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            {downloading ? t("common.downloading") : t("common.downloadPdf")}
          </button>
          <Link to="/insights" className="btn-secondary text-xs px-3 py-2">
            <Sparkles className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            {t("dashboard.openInsights")}
          </Link>
          <Link to="/passport" className="btn-primary text-xs px-3.5 py-2">
            <QrCode className="h-4 w-4" />
            {t("dashboard.healthPassport")}
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="card p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("dashboard.dailyAdherence")}
          </p>
          <div className="mt-2 flex flex-wrap items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-teal-700 dark:text-teal-400">
              {today.adherence_rate}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {today.taken_count}/{today.total_doses}
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
              style={{ width: `${today.adherence_rate}%` }}
            />
          </div>
        </div>

        <div className="card p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("dashboard.activeMedicines")}
          </p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {data?.active_medications ?? 0}
          </p>
          <Link
            to="/schedule"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
          >
            {t("dashboard.manageSchedule")} <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="card p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("dashboard.flaggedLabs")}
          </p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-orange-600 dark:text-orange-400">
            {data?.flagged_biomarkers_count ?? 0}
          </p>
          <Link
            to="/lab-analyzer"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
          >
            {t("dashboard.analyzeLab")} <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="card p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("dashboard.lowStock")}
          </p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-amber-600 dark:text-amber-400">
            {lowStockMeds.length}
          </p>
          <Link
            to="/passport"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
          >
            {t("dashboard.viewQr")} <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Interactive Dose Adherence */}
        <section className="lg:col-span-7 card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {t("dashboard.todaysDoses")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("dashboard.todaysDosesHint")}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                {today.taken_count} {t("common.taken")}
              </span>
              <span className="rounded-full bg-red-50 px-2.5 py-1 text-red-700 dark:bg-red-950/50 dark:text-red-300">
                {today.missed_count} {t("common.missed")}
              </span>
            </div>
          </div>

          {today.doses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center dark:border-slate-700">
              <Pill className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {t("dashboard.noDoses")}
              </p>
              <Link to="/schedule" className="mt-3 btn-secondary text-xs">
                {t("dashboard.addPrescription")}
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {today.doses.map((dose) => {
                const key = `${dose.medication_id}-${dose.timing}`;
                const SlotIcon = TIMING_ICON[dose.timing] || Sun;
                const busy = updatingKey === key;
                return (
                  <div
                    key={key}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border p-4 transition ${
                      dose.status === "taken"
                        ? "border-emerald-200 bg-emerald-50/40 dark:border-emerald-800/60 dark:bg-emerald-950/25"
                        : dose.status === "missed"
                        ? "border-red-200 bg-red-50/40 dark:border-red-800/60 dark:bg-red-950/25"
                        : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/40"
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800">
                        <SlotIcon className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {dose.medication_name}
                          </p>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {dose.dosage}
                          </span>
                          <StatusBadge status={dose.status} />
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {dose.timing} • {dose.meal_label}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => logDose(dose, "taken")}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          dose.status === "taken"
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t("common.taken")}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => logDose(dose, "missed")}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          dose.status === "missed"
                            ? "border-red-600 bg-red-600 text-white"
                            : "border-red-200 bg-white text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/50"
                        }`}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        {t("common.missed")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column */}
        <div className="lg:col-span-5 space-y-6">
          <section className="card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t("dashboard.weeklyTrend")}
              </h2>
              <Link
                to="/analytics"
                className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
              >
                {t("nav.analytics")}
              </Link>
            </div>
            <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
              {(data?.weekly_trend || []).map((day) => (
                <div key={day.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {day.total > 0 ? `${day.adherence_rate}%` : "–"}
                  </span>
                  <div className="w-full max-w-[28px] h-16 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-end overflow-hidden">
                    <div
                      className={`w-full rounded-lg transition-all duration-300 ${
                        day.adherence_rate >= 80
                          ? "bg-teal-600 dark:bg-teal-400"
                          : day.adherence_rate >= 50
                          ? "bg-amber-400"
                          : day.total > 0
                          ? "bg-red-400"
                          : "bg-slate-200 dark:bg-slate-700"
                      }`}
                      style={{ height: `${Math.max(day.adherence_rate, day.total > 0 ? 8 : 0)}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {day.label}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Refill Watchlist */}
          <section className="card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                <Package className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                {t("dashboard.refillAlerts")}
              </h2>
              <Link
                to="/schedule"
                className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
              >
                {t("schedule.updateQty")}
              </Link>
            </div>
            {lowStockMeds.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                {t("dashboard.noRefillAlerts")}
              </p>
            ) : (
              <div className="space-y-2">
                {lowStockMeds.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 dark:border-amber-800/50 dark:bg-amber-950/30"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {m.name} ({m.dosage})
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {m.refill.quantity_available} left • ~{m.refill.days_remaining} {t("schedule.daysRemaining")}
                      </p>
                    </div>
                    <StatusBadge status={m.refill.stock_status} />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Lab Flags */}
          <section className="card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                <FlaskConical className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                {t("dashboard.recentLabFlags")}
              </h2>
              <Link
                to="/lab-analyzer"
                className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
              >
                {t("dashboard.viewAll")}
              </Link>
            </div>
            {(data?.flagged_results || []).length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center">
                {t("dashboard.noLabFlags")}
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.flagged_results.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {item.value} {item.unit} • Ref {item.ref_display}
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <MedicalDisclaimer language={language} compact text={data?.disclaimer} />
    </div>
  );
}
