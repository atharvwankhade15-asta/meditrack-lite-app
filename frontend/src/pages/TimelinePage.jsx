import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, FlaskConical, XCircle } from "lucide-react";
import MedicalDisclaimer from "../components/MedicalDisclaimer.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useI18n } from "../context/I18nContext.jsx";
import { apiRequest } from "../lib/api.js";

const FILTERS = [
  { key: "all", label: "All Events" },
  { key: "dose_log", label: "Adherence Logs" },
  { key: "scheduled_dose", label: "Scheduled Today" },
  { key: "lab_report", label: "Lab Reports" },
];

const EVENT_ICON = {
  dose_log: CheckCircle2,
  scheduled_dose: CalendarClock,
  lab_report: FlaskConical,
};

export default function TimelinePage() {
  const { language, t } = useI18n();
  const [events, setEvents] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTimeline = useCallback(async () => {
    try {
      const data = await apiRequest("/timeline/");
      setEvents(data.events || []);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load health timeline.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  const filtered = filter === "all" ? events : events.filter((e) => e.type === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("nav.timeline")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Scheduled doses, logged adherence events, and diagnostic lab reports in reverse-chronological order.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filter === f.key
                  ? "bg-teal-600 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No events match this filter yet.
        </div>
      ) : (
        <div className="relative pl-6 sm:pl-8 space-y-4">
          <div className="absolute left-2.5 sm:left-3.5 top-2 bottom-2 w-0.5 bg-slate-200 dark:bg-slate-800" />

          {filtered.map((event) => {
            const isMissed = event.status === "Missed";
            const Icon = isMissed ? XCircle : EVENT_ICON[event.type] || CalendarClock;
            const dotClass =
              event.status === "Taken" || event.status === "Normal"
                ? "bg-emerald-500 text-white"
                : event.status === "Missed" || event.status === "Critical"
                ? "bg-red-500 text-white"
                : event.status === "Attention"
                ? "bg-orange-500 text-white"
                : "bg-sky-500 text-white";

            return (
              <div key={event.id} className="relative">
                <div
                  className={`absolute -left-6 sm:-left-8 top-4 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-slate-50 dark:ring-slate-950 ${dotClass}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>

                <div className="card p-4 sm:p-5 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {event.title}
                        </h3>
                        <StatusBadge status={event.status} />
                      </div>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                        {event.subtitle}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-slate-400 dark:text-slate-500 tabular-nums">
                      {event.event_date}
                    </span>
                  </div>

                  {event.description && (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {event.description}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <MedicalDisclaimer language={language} compact />
    </div>
  );
}
