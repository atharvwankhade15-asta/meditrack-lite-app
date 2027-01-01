import React, { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Download } from "lucide-react";
import StatusBadge from "../components/StatusBadge.jsx";
import { useI18n } from "../context/I18nContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import { apiRequest, downloadHealthSummaryPdf } from "../lib/api.js";

export default function AnalyticsPage() {
  const { t } = useI18n();
  const { isDark } = useTheme();
  const [range, setRange] = useState("30d");
  const [medicationId, setMedicationId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range });
      if (medicationId) qs.set("medication_id", medicationId);
      const resp = await apiRequest(`/analytics/adherence/?${qs.toString()}`);
      setData(resp);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load analytics.");
    } finally {
      setLoading(false);
    }
  }, [range, medicationId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleDownloadPdf = async () => {
    setDownloading(true);
    setError("");
    try {
      await downloadHealthSummaryPdf();
    } catch (err) {
      setError(err.message || "Could not download PDF.");
    } finally {
      setDownloading(false);
    }
  };

  const axisColor = isDark ? "#94a3b8" : "#64748b";
  const gridColor = isDark ? "#1e293b" : "#e2e8f0";
  const tooltipStyle = {
    backgroundColor: isDark ? "#0f172a" : "#ffffff",
    borderColor: isDark ? "#334155" : "#cbd5e1",
    color: isDark ? "#f8fafc" : "#0f172a",
    borderRadius: "12px",
    fontSize: "12px",
  };

  const summary = data?.summary || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-teal-600 dark:text-teal-400" />
            {t("analytics.title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("analytics.subtitle")}
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={downloading}
          className="btn-secondary text-xs shrink-0"
        >
          <Download className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          {downloading ? t("common.downloading") : t("common.downloadPdf")}
        </button>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { value: "7d", label: t("analytics.range7") },
            { value: "14d", label: t("analytics.range14") },
            { value: "30d", label: t("analytics.range30") },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setRange(opt.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                range === opt.value
                  ? "bg-teal-600 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950"
                  : "text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <select
          className="input sm:max-w-xs text-xs py-2"
          value={medicationId}
          onChange={(e) => setMedicationId(e.target.value)}
          aria-label="Filter by medication"
        >
          <option value="">{t("analytics.allMeds")}</option>
          {(data?.medications_filter || []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.dosage})
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("analytics.overallRate")}
          </p>
          <p className="mt-2 text-3xl font-bold text-teal-600 dark:text-teal-400">
            {summary.adherence_rate ?? 0}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.taken_count ?? 0}/{summary.total_scheduled ?? 0} scheduled
          </p>
        </div>

        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("analytics.weeklyRate")}
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
            {summary.weekly_adherence_rate ?? 0}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.weekly_taken ?? 0} taken • {summary.weekly_missed ?? 0} missed
          </p>
        </div>

        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("analytics.takenVsMissed")}
          </p>
          <p className="mt-2 text-3xl font-bold text-emerald-600 dark:text-emerald-400">
            {summary.taken_count ?? 0}
            <span className="mx-1.5 text-lg text-slate-400">/</span>
            <span className="text-red-500 dark:text-red-400">{summary.missed_count ?? 0}</span>
          </p>
        </div>

        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("analytics.pendingCount")}
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-700 dark:text-slate-200">
            {summary.pending_count ?? 0}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="card p-5 space-y-3 min-w-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {t("analytics.dailyChart")}
          </h2>
          <div className="h-64 w-full min-w-0">
            {loading ? (
              <div className="h-full rounded-xl bg-slate-100 animate-pulse dark:bg-slate-800" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.daily_series || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="short_label" stroke={axisColor} tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} stroke={axisColor} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line
                    type="monotone"
                    dataKey="adherence_rate"
                    name="Adherence %"
                    stroke="#0d9488"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="card p-5 space-y-3 min-w-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {t("analytics.breakdownChart")}
          </h2>
          <div className="h-64 w-full min-w-0">
            {loading ? (
              <div className="h-full rounded-xl bg-slate-100 animate-pulse dark:bg-slate-800" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.daily_series || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="short_label" stroke={axisColor} tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} stroke={axisColor} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="taken" name={t("common.taken")} fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="missed" name={t("common.missed")} fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Per-Medication Breakdown */}
      <section className="card p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {t("analytics.perMed")}
        </h2>
        {(data?.per_medication || []).length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("common.noData")}</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {data.per_medication.map((m) => (
              <div
                key={m.medication_id}
                className="rounded-xl border border-slate-200 p-4 space-y-2 dark:border-slate-700"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {m.name}{" "}
                      <span className="text-xs font-medium text-teal-600 dark:text-teal-400">
                        {m.dosage}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {m.taken} taken · {m.missed} missed · {m.pending} pending
                    </p>
                  </div>
                  <span className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    {m.adherence_rate}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all"
                    style={{ width: `${m.adherence_rate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Dose History Table (responsive scroll) */}
      <section className="card p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {t("analytics.recentHistory")}
        </h2>
        {(data?.history || []).length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("common.noData")}</p>
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left text-xs min-w-[480px]">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Date</th>
                  <th className="py-2 pr-3 font-semibold">Medication</th>
                  <th className="py-2 pr-3 font-semibold">Slot</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 tabular-nums">
                      {h.dose_date}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">
                      {h.medication_name} <span className="font-normal text-slate-500">({h.dosage})</span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{h.timing}</td>
                    <td className="py-2.5">
                      <StatusBadge status={h.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
