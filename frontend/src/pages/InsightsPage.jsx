import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  ClipboardList,
  Lock,
  MessageSquare,
  Minus,
  Send,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import MedicalDisclaimer from "../components/MedicalDisclaimer.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useI18n } from "../context/I18nContext.jsx";
import { apiRequest } from "../lib/api.js";

const QUICK_QUESTIONS = [
  "How is my adherence this week?",
  "Which lab markers are outside range?",
  "What questions should I ask my doctor?",
  "Do any medicines need a refill soon?",
];

export default function InsightsPage() {
  const { user } = useAuth();
  const { language, t } = useI18n();
  const isCaregiver = user?.role === "caregiver";

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [messages, setMessages] = useState([]);

  const loadInsights = useCallback(async () => {
    if (isCaregiver) {
      setLoading(false);
      return;
    }
    try {
      const resp = await apiRequest(`/insights/summary/?lang=${language}`);
      setData(resp);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load health insights.");
    } finally {
      setLoading(false);
    }
  }, [isCaregiver, language]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const askQuestion = async (textToAsk) => {
    const q = (textToAsk ?? question).trim();
    if (!q || asking) return;
    setAsking(true);
    setError("");
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    if (!textToAsk) setQuestion("");
    try {
      const resp = await apiRequest("/insights/ask/", {
        method: "POST",
        body: { question: q, language },
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: resp.answer,
          mode: resp.mode,
          provider: resp.provider,
        },
      ]);
    } catch (err) {
      setError(err.message || "Could not answer right now.");
    } finally {
      setAsking(false);
    }
  };

  if (isCaregiver) {
    return (
      <div className="card p-8 text-center space-y-3">
        <Lock className="mx-auto h-10 w-10 text-sky-600 dark:text-sky-400" />
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Patient-Only Feature</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          The AI Health Insights Assistant is restricted to the patient&apos;s own private records.
        </p>
        <Link to="/caregiver" className="btn-primary text-xs">
          {t("dashboard.openCaregiver")}
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  const facts = data?.recorded_facts || {};
  const isAi = data?.mode === "ai_enhanced";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
              <Sparkles className="h-3.5 w-3.5" />
              {isAi ? `${t("insights.aiMode")} (${data.provider})` : t("insights.localMode")}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("insights.title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("insights.subtitle")}
          </p>
        </div>
      </div>

      {!isAi && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200">
          {t("insights.localNote")}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Recorded Facts KPI Strip */}
      <section className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {t("insights.recordedFacts")}
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="card p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("dashboard.activeMedicines")}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
              {facts.active_medications_count ?? 0}
            </p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Lab Reports</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
              {facts.reports_count ?? 0}
            </p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">7-Day Adherence</p>
            <p className="mt-1 text-2xl font-bold text-teal-600 dark:text-teal-400">
              {facts.adherence_7d != null ? `${facts.adherence_7d}%` : "–"}
            </p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("dashboard.flaggedLabs")}</p>
            <p className="mt-1 text-2xl font-bold text-orange-600 dark:text-orange-400">
              {facts.flagged_count ?? 0}
            </p>
          </div>
          <div className="card p-4 col-span-2 lg:col-span-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("dashboard.lowStock")}</p>
            <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {facts.low_stock_count ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Main Observations + Contextual Q&A */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {/* Summary Card */}
          <section className="card p-5 sm:p-6 space-y-3 border-l-4 border-l-teal-500">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-teal-600 dark:text-teal-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t("insights.observations")}
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {data?.overview}
            </p>
          </section>

          {/* Doctor Questions */}
          <section className="card p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Stethoscope className="h-5 w-5 text-sky-600 dark:text-sky-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t("insights.doctorQuestions")}
              </h2>
            </div>
            <div className="space-y-2.5">
              {(data?.doctor_questions || []).map((q, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {q.topic}
                    </span>
                    <StatusBadge status={q.status} />
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300">{q.question}</p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Contextual Q&A Assistant */}
        <section className="lg:col-span-5 card p-5 flex flex-col gap-4 h-fit">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-teal-600 dark:text-teal-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {t("insights.askTitle")}
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={asking}
                onClick={() => askQuestion(q)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-700 transition hover:border-teal-400 hover:bg-teal-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-teal-500"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {messages.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Ask about your biomarkers, missed doses, refill status, or doctor visit questions.
              </p>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl p-3 text-xs leading-relaxed whitespace-pre-line ${
                    m.role === "user"
                      ? "ml-6 bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950 font-medium"
                      : "mr-4 border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  }`}
                >
                  {m.text}
                  {m.mode && (
                    <span className="mt-1.5 block text-[10px] opacity-70">
                      {m.mode === "ai_enhanced" ? `AI (${m.provider})` : "Local rule-based"}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askQuestion();
            }}
            className="flex gap-2"
          >
            <input
              className="input text-xs"
              placeholder={t("insights.askPlaceholder")}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button type="submit" disabled={asking || !question.trim()} className="btn-primary px-3 shrink-0">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      </div>

      {/* Biomarker Trends Over Time */}
      {(data?.trends || []).length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {t("insights.trends")}
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.trends.map((item) => {
              const Icon =
                item.direction === "increased"
                  ? ArrowUpRight
                  : item.direction === "decreased"
                  ? ArrowDownRight
                  : Minus;
              return (
                <div key={item.code} className="card p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Ref: {item.ref_display}
                      </p>
                    </div>
                    <StatusBadge status={item.latest_status} />
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {item.latest_value}{" "}
                      <span className="text-xs font-medium text-slate-500">{item.unit}</span>
                    </p>
                    <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <Icon className="h-3.5 w-3.5" />
                      {item.delta != null ? `${item.delta > 0 ? "+" : ""}${item.delta}` : "1 reading"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Latest: {item.latest_date}
                    {item.previous_date ? ` • Prev: ${item.previous_value} (${item.previous_date})` : ""}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Plain-Language Terminology Cards */}
      {(data?.glossary_cards || []).length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-teal-600 dark:text-teal-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {t("insights.terminology")}
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {data.glossary_cards.map((card) => (
              <div key={card.code} className="card p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{card.name}</p>
                  <StatusBadge status={card.status} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{card.plain_meaning}</p>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">{card.observation}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <MedicalDisclaimer language={language} text={data?.disclaimer} compact />
    </div>
  );
}
