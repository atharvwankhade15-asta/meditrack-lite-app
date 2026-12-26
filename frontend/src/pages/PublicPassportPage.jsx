import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { AlertTriangle, HeartPulse, Pill, ShieldOff, Utensils } from "lucide-react";
import LanguageSwitcher from "../components/LanguageSwitcher.jsx";
import MedicalDisclaimer from "../components/MedicalDisclaimer.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { apiRequest } from "../lib/api.js";

export default function PublicPassportPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [language, setLanguage] = useState("en");
  const [loading, setLoading] = useState(true);
  const [revokedError, setRevokedError] = useState("");

  useEffect(() => {
    let active = true;
    async function fetchPassport() {
      try {
        const resp = await apiRequest(`/public/passport/${token}/`, {}, { auth: false });
        if (active) setData(resp);
      } catch (err) {
        if (active) {
          setRevokedError(
            err.message || "This Health Passport link is invalid or has been revoked."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchPassport();
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
      </div>
    );
  }

  if (revokedError || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="card max-w-md w-full p-8 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <ShieldOff className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Passport Unavailable</h1>
          <p className="text-sm text-slate-600">{revokedError}</p>
          <p className="text-xs text-slate-400">
            Ask the patient to generate a fresh QR link inside MediTrack Lite.
          </p>
          <Link to="/login" className="btn-secondary text-xs">
            Go to MediTrack Lite
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-6 px-4 sm:py-10">
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Top brand bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white">
              <HeartPulse className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 leading-tight">
                MediTrack Lite Health Passport
              </p>
              <p className="text-[11px] text-slate-500">Read-only patient-authorized summary</p>
            </div>
          </div>
          <LanguageSwitcher value={language} onChange={setLanguage} />
        </div>

        {/* Patient Header */}
        <div className="card p-5 sm:p-6 space-y-4 border-t-4 border-t-teal-600">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                Patient Profile
              </p>
              <h1 className="text-2xl font-bold text-slate-900 mt-0.5">{data.patient_name}</h1>
            </div>
            {data.blood_group && (
              <span className="rounded-xl bg-red-50 border border-red-200 px-3 py-1.5 text-sm font-bold text-red-700">
                Blood Group: {data.blood_group}
              </span>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="font-semibold text-slate-400">Known Allergies</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {data.allergies || "None reported"}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="font-semibold text-slate-400">Emergency Contact</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {data.emergency_contact || "Not provided"}
              </p>
            </div>
          </div>
        </div>

        {/* Active Medications */}
        <section className="card p-5 sm:p-6 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Pill className="h-5 w-5 text-teal-600" />
            Active Medications ({data.active_medications.length})
          </h2>

          {data.active_medications.length === 0 ? (
            <p className="text-sm text-slate-500">No active medications listed.</p>
          ) : (
            <div className="space-y-3">
              {data.active_medications.map((med) => (
                <div
                  key={med.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-bold text-slate-900">{med.name}</p>
                    <span className="rounded-lg bg-teal-100/80 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                      {med.dosage}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="font-semibold">{med.timings.join(" · ")}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <Utensils className="h-3.5 w-3.5 text-slate-400" />
                      {med.meal_label}
                    </span>
                  </div>
                  {med.notes && <p className="text-xs text-slate-500">{med.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Flagged Lab Results */}
        <section className="card p-5 sm:p-6 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <AlertTriangle className="h-5 w-5 text-orange-600" />
            Recent Flagged Lab Results ({data.flagged_results.length})
          </h2>

          {data.flagged_results.length === 0 ? (
            <p className="text-sm text-emerald-700 bg-emerald-50 rounded-xl p-3">
              No High, Low, or Critical biomarkers flagged in recent reports.
            </p>
          ) : (
            <div className="space-y-3">
              {data.flagged_results.map((item) => {
                const exp = item.explanations?.[language] || item.explanations?.en;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 p-4 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {item.report_date} • Ref: {item.ref_display}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 tabular-nums">
                          {item.value} {item.unit}
                        </span>
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                    {exp?.summary && (
                      <p className="text-xs text-slate-600 leading-relaxed pt-1">
                        {exp.summary}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Medical Disclaimer */}
        <MedicalDisclaimer
          language={language}
          text={data.disclaimers?.[language] || data.disclaimer}
        />

        <p className="text-center text-[11px] text-slate-400">
          Generated via MediTrack Lite • Read-only, revocable share link
        </p>
      </div>
    </div>
  );
}
