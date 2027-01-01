import React, { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import MedicalDisclaimer from "../components/MedicalDisclaimer.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useI18n } from "../context/I18nContext.jsx";
import { apiRequest, downloadHealthSummaryPdf, PUBLIC_APP_URL } from "../lib/api.js";

export default function PassportPage() {
  const { user } = useAuth();
  const { language, t } = useI18n();
  const isCaregiver = user?.role === "caregiver";

  const [passport, setPassport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadPassport = useCallback(async () => {
    if (isCaregiver) {
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest("/passport/me/");
      setPassport(data);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load Health Passport.");
    } finally {
      setLoading(false);
    }
  }, [isCaregiver]);

  useEffect(() => {
    loadPassport();
  }, [loadPassport]);

  if (isCaregiver) {
    return (
      <div className="card p-8 text-center space-y-3">
        <Lock className="mx-auto h-10 w-10 text-sky-600 dark:text-sky-400" />
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Patient-Only Control</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Only the patient can view, regenerate, or revoke their Personal Health Passport QR link.
        </p>
      </div>
    );
  }

  const shareUrl =
    passport?.passport_enabled && passport?.share_token
      ? `${PUBLIC_APP_URL}/passport/${passport.share_token}`
      : "";

  const handleRegenerate = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await apiRequest("/passport/regenerate/", { method: "POST" });
      setPassport(data);
      setMessage("New Health Passport link generated. Previous QR links no longer work.");
    } catch (err) {
      setError(err.message || "Failed to regenerate link.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!window.confirm("Revoke your public QR Health Passport link immediately?")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await apiRequest("/passport/revoke/", { method: "POST" });
      setPassport(data);
      setMessage("Health Passport link revoked. Anyone scanning old QR codes will see an access revoked screen.");
    } catch (err) {
      setError(err.message || "Failed to revoke link.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadHealthSummaryPdf();
    } catch (err) {
      setError(err.message || "Could not download PDF.");
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-32 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
        <div className="h-64 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 border border-teal-200 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-teal-800 mb-1.5 dark:bg-teal-950/60 dark:border-teal-800 dark:text-teal-300">
            Signature Feature
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("nav.passport")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Show this revocable QR code to doctors or clinics for a clean, read-only health snapshot.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPdf}
            className="btn-secondary text-xs px-3 py-2"
          >
            <Download className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            {downloading ? t("common.downloading") : t("common.downloadPdf")}
          </button>
          <StatusBadge status={passport?.passport_enabled ? "Active" : "Revoked"} />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 card p-6 text-center space-y-5">
          {shareUrl ? (
            <>
              <div className="mx-auto inline-flex rounded-2xl border-4 border-teal-50 bg-white p-4 shadow-sm dark:border-teal-900/60">
                <QRCodeSVG value={shareUrl} size={208} level="M" includeMargin />
              </div>

              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Short Share Link (No Medical JSON Embedded)
                </p>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-700 break-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {shareUrl}
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" onClick={handleCopy} className="btn-secondary text-xs">
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? "Copied" : "Copy Link"}
                </button>
                <a
                  href={`/passport/${passport.share_token}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary text-xs"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Public View
                </a>
              </div>
            </>
          ) : (
            <div className="py-10 space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
                <ShieldOff className="h-7 w-7" />
              </div>
              <p className="text-base font-bold text-slate-800 dark:text-slate-200">
                Passport Link Revoked
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                Public access is turned off. Generate a new link whenever you want to share your snapshot again.
              </p>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleRegenerate}
              className="btn-primary text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {shareUrl ? "Regenerate Link" : "Enable & Generate Link"}
            </button>
            {shareUrl && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRevoke}
                className="btn-danger text-xs"
              >
                <ShieldOff className="h-3.5 w-3.5" />
                Revoke Link
              </button>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
            QR encodes only a random URL token — never raw medical data.
          </p>
        </section>

        <section className="lg:col-span-7 card p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                What Doctors Will See
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live preview of your read-only Passport page
              </p>
            </div>
            <QrCode className="h-5 w-5 text-teal-600 dark:text-teal-400" />
          </div>

          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <p className="text-slate-400 font-semibold">Patient</p>
              <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {passport?.patient_name}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <p className="text-slate-400 font-semibold">Blood Group</p>
              <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {passport?.blood_group || "Not specified"}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <p className="text-slate-400 font-semibold">Allergies</p>
              <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {passport?.allergies || "None listed"}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Medications ({passport?.active_medications?.length || 0})
            </h3>
            {(passport?.active_medications || []).length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No active medications listed.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2.5">
                {passport.active_medications.map((med) => (
                  <div
                    key={med.id}
                    className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"
                  >
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {med.name}{" "}
                      <span className="text-teal-700 dark:text-teal-400 font-semibold">
                        {med.dosage}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {med.timings.join(", ")} • {med.meal_label}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Recent Flagged Lab Results ({passport?.flagged_results?.length || 0})
            </h3>
            {(passport?.flagged_results || []).length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No abnormal lab flags.</p>
            ) : (
              <div className="space-y-2">
                {passport.flagged_results.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {item.value} {item.unit} • Ref {item.ref_display} ({item.report_date})
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <MedicalDisclaimer language={language} compact />
    </div>
  );
}
