import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, HeartPulse, Mail, Send } from "lucide-react";
import MedicalDisclaimer from "../components/MedicalDisclaimer.jsx";
import { apiRequest } from "../lib/api.js";

export default function ForgotCredentialsPage() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(() => (searchParams.get("email") || "").trim());
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setConfirmation("");
    setSubmitting(true);
    try {
      const data = await apiRequest(
        "/auth/forgot-credentials/",
        { method: "POST", body: { email: email.trim() } },
        { auth: false }
      );
      setConfirmation(
        data.detail ||
          "If an account exists for that email, we've sent recovery instructions."
      );
    } catch (err) {
      setError(
        err.status === 429
          ? "Too many recovery requests. Please wait a bit before trying again."
          : err.message || "Could not process your request right now."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/40 to-sky-50/40 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
            <HeartPulse className="h-5 w-5" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight text-slate-900 leading-tight">
              MediTrack Lite
            </p>
            <p className="text-xs text-slate-500">Account Recovery</p>
          </div>
        </div>

        <div className="card p-6 sm:p-8 shadow-md space-y-5">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-slate-900">Can&apos;t Sign In?</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Enter your registered email address. We&apos;ll send your username reminder
              and a one-time password reset link valid for 1 hour.
            </p>
          </div>

          {confirmation && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{confirmation}</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="recovery-email"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="recovery-email"
                  type="email"
                  required
                  autoComplete="email"
                  className="input pl-9"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full">
              <Send className="h-4 w-4" />
              {submitting ? "Sending..." : "Send Recovery Email"}
            </button>
          </form>

          <div className="pt-2 border-t border-slate-100 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign In
            </Link>
          </div>
        </div>

        <MedicalDisclaimer compact />
      </div>
    </div>
  );
}
