import React, { useCallback, useEffect, useState } from "react";
import {
  FileText,
  FlaskConical,
  Lock,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import LanguageSwitcher from "../components/LanguageSwitcher.jsx";
import MedicalDisclaimer, { DEFAULT_DISCLAIMERS } from "../components/MedicalDisclaimer.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest } from "../lib/api.js";

const UI_LABELS = {
  en: {
    summaryHeading: "Plain-Language Summary",
    measures: "What it indicates",
    consult: "Why a doctor should review this",
    ref: "Reference",
  },
  hi: {
    summaryHeading: "सरल भाषा में सारांश",
    measures: "यह क्या दर्शाता है",
    consult: "डॉक्टर की सलाह क्यों ज़रूरी है",
    ref: "मानक सीमा",
  },
  mr: {
    summaryHeading: "सोप्या भाषेत सारांश",
    measures: "हे काय दर्शवते",
    consult: "डॉक्टरांचा सल्ला का महत्त्वाचा आहे",
    ref: "सामान्य मर्यादा",
  },
};

export default function LabAnalyzerPage() {
  const { user } = useAuth();
  const isCaregiver = user?.role === "caregiver";

  const [language, setLanguage] = useState(user?.preferred_language || "en");
  const [title, setTitle] = useState("");
  const [rawText, setRawText] = useState("");
  const [file, setFile] = useState(null);
  const [meta, setMeta] = useState({ disclaimers: DEFAULT_DISCLAIMERS, sample_report: "", llm_configured: false });
  const [reports, setReports] = useState([]);
  const [selectedReport, setSelectedReport] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    try {
      const [metaResp, listResp] = await Promise.all([
        apiRequest("/lab-reports/meta/"),
        apiRequest("/lab-reports/"),
      ]);
      setMeta(metaResp);
      setReports(listResp);
      if (listResp.length > 0) {
        setSelectedReport((prev) => prev || listResp[0]);
      }
    } catch (err) {
      setError(err.message || "Could not load lab reports.");
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAnalyze = async (e) => {
    e.preventDefault();
    setError("");
    setAnalyzing(true);
    try {
      let resp;
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("language", language);
        if (title.trim()) fd.append("title", title.trim());
        resp = await apiRequest("/lab-reports/analyze/", {
          method: "POST",
          body: fd,
          isFormData: true,
        });
      } else {
        resp = await apiRequest("/lab-reports/analyze/", {
          method: "POST",
          body: {
            raw_text: rawText,
            title: title.trim(),
            language,
          },
        });
      }
      const created = resp.report;
      setReports((prev) => [created, ...prev]);
      setSelectedReport(created);
      setFile(null);
      setTitle("");
    } catch (err) {
      setError(err.message || "Failed to analyze report.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDelete = async (reportId) => {
    if (!window.confirm("Delete this analyzed lab report?")) return;
    try {
      await apiRequest(`/lab-reports/${reportId}/`, { method: "DELETE" });
      setReports((prev) => {
        const next = prev.filter((r) => r.id !== reportId);
        if (selectedReport?.id === reportId) {
          setSelectedReport(next[0] || null);
        }
        return next;
      });
    } catch (err) {
      setError(err.message || "Could not delete report.");
    }
  };

  const handleEnhance = async () => {
    if (!selectedReport || isCaregiver) return;
    setEnhancing(true);
    setError("");
    try {
      const updated = await apiRequest(`/lab-reports/${selectedReport.id}/enhance/`, {
        method: "POST",
        body: { language },
      });
      setSelectedReport(updated);
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch (err) {
      setError(err.message || "Could not enhance summary.");
    } finally {
      setEnhancing(false);
    }
  };

  const labels = UI_LABELS[language] || UI_LABELS.en;
  const activeDisclaimer = meta.disclaimers?.[language] || DEFAULT_DISCLAIMERS[language];

  return (
    <div className="space-y-6">
      {/* Header with Multilingual Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Lab Report Analyzer
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Paste text or upload a `.txt` / `.pdf` report for instant, multilingual plain-language explanations.
          </p>
        </div>
        <LanguageSwitcher value={language} onChange={setLanguage} />
      </div>

      {/* Persistent Medical Disclaimer */}
      <MedicalDisclaimer language={language} text={activeDisclaimer} />

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Input Panel (hidden/read-only notice for caregivers) */}
      {isCaregiver ? (
        <div className="flex items-center gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          <Lock className="h-4 w-4 text-sky-600 shrink-0" />
          Caregiver Mode is read-only. You can inspect analyzed reports and switch explanation languages below.
        </div>
      ) : (
        <form onSubmit={handleAnalyze} className="card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-5 w-5 text-teal-600" />
              <h2 className="text-base font-bold text-slate-900">Analyze Lab Report</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  meta.llm_configured
                    ? "bg-violet-50 text-violet-700 border border-violet-200"
                    : "bg-slate-100 text-slate-600 border border-slate-200"
                }`}
              >
                {meta.llm_configured
                  ? `Level 2 Ready (${meta.llm_provider})`
                  : "Level 1 Rule-Based Engine"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setRawText(meta.sample_report || "");
                setFile(null);
                setTitle("Sample Metabolic & CBC Panel");
              }}
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Load Sample Report
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Report Title (optional)
              </label>
              <input
                className="input"
                placeholder="e.g., Annual Checkup Lab Report"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Upload `.txt` or `.pdf` Report (optional)
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 transition hover:border-teal-400 hover:bg-teal-50/30">
                <span className="truncate flex items-center gap-2">
                  <Upload className="h-4 w-4 text-teal-600 shrink-0" />
                  {file ? file.name : "Choose .txt or .pdf file"}
                </span>
                {file && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setFile(null);
                    }}
                    className="ml-2 text-red-600 font-semibold"
                  >
                    Clear
                  </button>
                )}
                <input
                  type="file"
                  accept=".txt,.pdf"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Or Paste Raw Lab Report Text
            </label>
            <textarea
              rows={6}
              disabled={Boolean(file)}
              className="input font-mono text-xs disabled:bg-slate-100"
              placeholder={
                "Fasting Glucose: 118 mg/dL (Ref: 70-99)\nHbA1c: 6.1 %\nTotal Cholesterol: 228 mg/dL\nHemoglobin: 13.8 g/dL\nVitamin D: 19 ng/mL"
              }
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Supports Fasting Glucose, HbA1c, Total Cholesterol, Hemoglobin, Platelets, Vitamin D, TSH, Creatinine, WBC, Vitamin B12.
            </p>
            <button
              type="submit"
              disabled={analyzing || (!file && !rawText.trim())}
              className="btn-primary"
            >
              <Sparkles className="h-4 w-4" />
              {analyzing ? "Analyzing..." : "Analyze Lab Report"}
            </button>
          </div>
        </form>
      )}

      {/* Results + Saved Reports Split View */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Saved Reports List */}
        <aside className="lg:col-span-4 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 px-1">
            Analyzed Reports ({reports.length})
          </h2>
          {reports.length === 0 ? (
            <div className="card p-6 text-center text-xs text-slate-500">
              No reports analyzed yet. Paste sample text above and click Analyze!
            </div>
          ) : (
            <div className="space-y-2.5">
              {reports.map((report) => {
                const active = selectedReport?.id === report.id;
                return (
                  <button
                    key={report.id}
                    type="button"
                    onClick={() => setSelectedReport(report)}
                    className={`w-full text-left card p-4 transition ${
                      active
                        ? "border-teal-500 ring-2 ring-teal-500/15 bg-teal-50/30"
                        : "hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {report.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {report.report_date} • {report.results.length} markers
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          report.flagged_count > 0
                            ? "bg-orange-50 text-orange-700 border border-orange-200"
                            : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        }`}
                      >
                        {report.flagged_count > 0
                          ? `${report.flagged_count} flagged`
                          : "All normal"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Active Report Details */}
        <section className="lg:col-span-8 space-y-4">
          {!selectedReport ? (
            <div className="card p-10 text-center space-y-2">
              <FileText className="mx-auto h-10 w-10 text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">
                Select or analyze a report to view plain-language explanations.
              </p>
            </div>
          ) : (
            <>
              <div className="card p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900">
                        {selectedReport.title}
                      </h2>
                      <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        {selectedReport.analysis_level === "level2"
                          ? `Level 2 • ${selectedReport.llm_provider}`
                          : "Level 1 • Rules"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Report date: {selectedReport.report_date} • Source: {selectedReport.source_type.toUpperCase()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isCaregiver && meta.llm_configured && (
                      <button
                        type="button"
                        disabled={enhancing}
                        onClick={handleEnhance}
                        className="btn-secondary text-xs px-3 py-1.5"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-violet-600" />
                        {enhancing ? "Synthesizing..." : "Enhance with AI"}
                      </button>
                    )}
                    {!isCaregiver && (
                      <button
                        type="button"
                        onClick={() => handleDelete(selectedReport.id)}
                        className="btn-danger text-xs px-3 py-1.5"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-teal-100 bg-teal-50/50 p-4 space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
                    {labels.summaryHeading}
                  </p>
                  <p className="text-sm leading-relaxed text-slate-800">
                    {selectedReport.ai_summary?.[language] ||
                      selectedReport.ai_summary?.en}
                  </p>
                </div>
              </div>

              {/* Biomarker Cards */}
              <div className="space-y-3">
                {selectedReport.results.map((bio) => {
                  const exp = bio.explanations?.[language] || bio.explanations?.en || {};
                  const borderAccent =
                    bio.status === "Critical"
                      ? "border-l-red-500"
                      : bio.status === "High"
                      ? "border-l-orange-500"
                      : bio.status === "Low"
                      ? "border-l-amber-500"
                      : "border-l-emerald-500";
                  return (
                    <div
                      key={bio.id}
                      className={`card p-5 border-l-4 ${borderAccent} space-y-2.5`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-slate-900">{bio.name}</h3>
                          <p className="text-xs text-slate-500">
                            {labels.ref}: {bio.ref_display}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-lg font-bold text-slate-900 tabular-nums">
                            {bio.value}{" "}
                            <span className="text-xs font-medium text-slate-500">{bio.unit}</span>
                          </span>
                          <StatusBadge status={bio.status} />
                        </div>
                      </div>

                      <p className="text-sm font-medium text-slate-800 leading-relaxed">
                        {exp.summary}
                      </p>

                      <div className="grid sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                        <div className="rounded-xl bg-slate-50 p-3">
                          <p className="font-semibold text-slate-700 mb-0.5">{labels.measures}</p>
                          <p className="text-slate-600 leading-relaxed">{exp.what_it_measures}</p>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-3">
                          <p className="font-semibold text-slate-700 mb-0.5">{labels.consult}</p>
                          <p className="text-slate-600 leading-relaxed">{exp.why_consult}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
