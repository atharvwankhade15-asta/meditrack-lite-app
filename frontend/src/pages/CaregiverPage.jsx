import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Download,
  Lock,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import MedicalDisclaimer from "../components/MedicalDisclaimer.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useI18n } from "../context/I18nContext.jsx";
import { apiRequest, downloadHealthSummaryPdf } from "../lib/api.js";

export default function CaregiverPage() {
  const { user } = useAuth();
  const { language, t } = useI18n();
  const isCaregiver = user?.role === "caregiver";

  const [data, setData] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [caregiverUsername, setCaregiverUsername] = useState("");
  const [relationship, setRelationship] = useState("Family Member");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadDashboard = useCallback(async () => {
    try {
      const [resp, notifResp] = await Promise.all([
        apiRequest("/caregiver/dashboard/"),
        isCaregiver
          ? apiRequest("/notifications/?category=caregiver_alert&limit=12")
          : Promise.resolve({ results: [] }),
      ]);
      setData(resp);
      setAlerts(notifResp.results || []);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load caregiver dashboard.");
    } finally {
      setLoading(false);
    }
  }, [isCaregiver]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleLink = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      await apiRequest("/caregiver/links/", {
        method: "POST",
        body: { caregiver_username: caregiverUsername.trim(), relationship: relationship.trim() },
      });
      setCaregiverUsername("");
      setMessage("Caregiver approved with read-only access.");
      await loadDashboard();
    } catch (err) {
      setError(err.message || "Could not link caregiver.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (linkId) => {
    if (!window.confirm("Revoke this caregiver's read-only access immediately?")) return;
    try {
      await apiRequest(`/caregiver/links/${linkId}/`, { method: "DELETE" });
      setMessage("Caregiver access revoked.");
      await loadDashboard();
    } catch (err) {
      setError(err.message || "Failed to revoke caregiver.");
    }
  };

  const markAlertRead = async (id) => {
    try {
      await apiRequest(`/notifications/${id}/read/`, { method: "POST" });
      setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, is_read: true } : a)));
    } catch {
      // ignore
    }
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
        <div className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
        <div className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Family Caregiver Mode
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isCaregiver
              ? "Read-only view of linked family members' daily adherence, alerts, missed doses, and lab flags."
              : "Approve trusted family caregivers to monitor your adherence and flagged labs in read-only mode."}
          </p>
        </div>

        {isCaregiver && (data?.patients || []).length > 0 && (
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPdf}
            className="btn-secondary text-xs shrink-0"
          >
            <Download className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            {downloading ? t("common.downloading") : t("common.downloadPdf")}
          </button>
        )}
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

      {/* Patient View */}
      {!isCaregiver && (
        <>
          <form onSubmit={handleLink} className="card p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-teal-600 dark:text-teal-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Authorize a Family Caregiver
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Caregivers can ONLY view your daily adherence %, missed-dose alerts, and abnormal lab flags. They can never edit or delete your prescriptions.
            </p>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                className="input"
                required
                placeholder="Caregiver username (e.g., meera_caregiver)"
                value={caregiverUsername}
                onChange={(e) => setCaregiverUsername(e.target.value)}
              />
              <input
                className="input"
                placeholder="Relationship (e.g., Daughter)"
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
              />
              <button type="submit" disabled={submitting} className="btn-primary">
                <ShieldCheck className="h-4 w-4" />
                {submitting ? "Approving..." : "Grant Read-Only Access"}
              </button>
            </div>
          </form>

          <section className="card p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Approved Caregivers
            </h2>
            {(data?.links || []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                No caregivers linked yet.
              </div>
            ) : (
              <div className="space-y-3">
                {data.links.map((link) => (
                  <div
                    key={link.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-50 text-sky-700 font-bold text-sm dark:bg-sky-950/60 dark:text-sky-300 shrink-0">
                        {(link.caregiver_name || "C").charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {link.caregiver_name}
                          </p>
                          <span className="text-xs text-slate-400">@{link.caregiver_username}</span>
                          <StatusBadge status={link.status} />
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {link.relationship} • Read-only access
                        </p>
                      </div>
                    </div>
                    {link.status === "active" && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(link.id)}
                        className="btn-danger text-xs px-3 py-1.5"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        Revoke Access
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Caregiver View */}
      {isCaregiver && (
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200">
            <Lock className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
            Read-only Caregiver Access: you cannot modify or delete patient prescriptions.
          </div>

          {/* Smart Caregiver Alerts Feed */}
          {alerts.length > 0 && (
            <section className="card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                  <Bell className="h-5 w-5 text-orange-500" />
                  Smart Caregiver Alerts
                </h2>
                <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-bold text-orange-700 dark:bg-orange-950/50 dark:text-orange-300">
                  {alerts.filter((a) => !a.is_read).length} {t("notifications.unread")}
                </span>
              </div>
              <div className="space-y-2">
                {alerts.map((a) => (
                  <div
                    key={a.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border p-3 ${
                      !a.is_read
                        ? "border-orange-200 bg-orange-50/50 dark:border-orange-800/60 dark:bg-orange-950/25"
                        : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/40"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{a.title}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{a.message}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {new Date(a.created_at).toLocaleString()}
                      </p>
                    </div>
                    {!a.is_read && (
                      <button
                        type="button"
                        onClick={() => markAlertRead(a.id)}
                        className="btn-secondary text-[11px] px-2.5 py-1 shrink-0"
                      >
                        <CheckCheck className="h-3 w-3" />
                        {t("notifications.markRead")}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {(data?.patients || []).length === 0 ? (
            <div className="card p-10 text-center space-y-2">
              <Users className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No linked patients yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ask the patient to enter your username (<code className="font-mono">{user?.username}</code>) inside their Caregiver Mode page.
              </p>
            </div>
          ) : (
            data.patients.map((patient) => (
              <div key={patient.link_id} className="space-y-4">
                <div className="card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                        {patient.patient_name}
                      </h2>
                      <StatusBadge status="Active" />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      @{patient.patient_username} • {patient.relationship}
                    </p>
                  </div>

                  <div className="sm:text-right">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Today&apos;s Adherence
                    </p>
                    <p className="text-3xl font-bold text-teal-700 dark:text-teal-400">
                      {patient.today.adherence_rate}%
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {patient.today.taken_count} taken / {patient.today.total_doses} due
                    </p>
                  </div>
                </div>

                <div className="grid lg:grid-cols-2 gap-4">
                  <section className="card p-5 space-y-3 border-red-200/80 dark:border-red-900/60">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-base font-bold text-red-700 dark:text-red-400">
                        <XCircle className="h-5 w-5" />
                        Missed Doses (Last 7 Days)
                      </h3>
                      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                        {patient.missed_doses.length}
                      </span>
                    </div>

                    {patient.missed_doses.length === 0 ? (
                      <p className="rounded-xl bg-emerald-50 p-4 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        No missed doses recorded in the last 7 days.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {patient.missed_doses.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/60 px-3.5 py-2.5 dark:border-red-900/60 dark:bg-red-950/30"
                          >
                            <div>
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {m.medication_name} ({m.dosage})
                              </p>
                              <p className="text-xs text-red-700 dark:text-red-300">
                                {m.dose_date} • {m.timing} slot
                              </p>
                            </div>
                            <StatusBadge status="Missed" />
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Safety reminder: Never advise taking a double dose to make up for a missed dose.
                    </p>
                  </section>

                  <section className="card p-5 space-y-3 border-orange-200/80 dark:border-orange-900/60">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-base font-bold text-orange-700 dark:text-orange-400">
                        <AlertTriangle className="h-5 w-5" />
                        Flagged Lab Biomarkers
                      </h3>
                      <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-bold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                        {patient.flagged_labs.length}
                      </span>
                    </div>

                    {patient.flagged_labs.length === 0 ? (
                      <p className="rounded-xl bg-emerald-50 p-4 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        No High, Low, or Critical biomarkers flagged.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {patient.flagged_labs.map((lab) => (
                          <div
                            key={lab.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/50"
                          >
                            <div>
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {lab.name}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {lab.value} {lab.unit} (Ref: {lab.ref_display}) • {lab.report_date}
                              </p>
                            </div>
                            <StatusBadge status={lab.status} />
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <MedicalDisclaimer language={language} compact text={data?.disclaimer} />
    </div>
  );
}
