import React, { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, HeartPulse, QrCode, ShieldCheck, Users } from "lucide-react";
import MedicalDisclaimer from "../components/MedicalDisclaimer.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function AuthPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({
    username: "",
    password: "",
    full_name: "",
    email: "",
    role: "patient",
  });
  const [error, setError] = useState("");
  const [accountExists, setAccountExists] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={user.role === "caregiver" ? "/caregiver" : "/"} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setAccountExists(null);
    setSubmitting(true);
    try {
      const account =
        mode === "login"
          ? await login(form.username, form.password)
          : await register(form);
      navigate(account.role === "caregiver" ? "/caregiver" : "/");
    } catch (err) {
      if (mode === "register" && err.data?.code === "account_exists") {
        setAccountExists({
          field: err.data.field,
          detail:
            err.data.detail ||
            "An account already exists with these details. Please sign in or recover your account.",
        });
      } else {
        setError(err.message || "Authentication failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (username, password) => {
    setForm((prev) => ({ ...prev, username, password }));
    setMode("login");
    setError("");
    setSubmitting(true);
    try {
      const account = await login(username, password);
      navigate(account.role === "caregiver" ? "/caregiver" : "/");
    } catch (err) {
      setError(err.message || "Demo sign-in failed. Run seed_demo on the backend.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/40 to-sky-50/40 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-8 items-center">
        {/* Hero / value prop */}
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-teal-200 bg-teal-50 px-3.5 py-1.5 text-xs font-semibold text-teal-800">
            <HeartPulse className="h-4 w-4 text-teal-600" />
            Personal Health &amp; Med Companion
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
            Stay on top of daily medicines &amp; understand lab reports clearly.
          </h1>

          <p className="text-base text-slate-600 leading-relaxed">
            MediTrack Lite turns prescriptions into simple daily checklists, translates
            lab biomarkers into English, Hindi, and Marathi, connects trusted caregivers
            safely, and generates a revocable QR Health Passport.
          </p>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="card p-3.5">
              <QrCode className="h-5 w-5 text-teal-600 mb-2" />
              <p className="text-sm font-semibold text-slate-900">QR Passport</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Revocable read-only link for doctors
              </p>
            </div>
            <div className="card p-3.5">
              <ShieldCheck className="h-5 w-5 text-emerald-600 mb-2" />
              <p className="text-sm font-semibold text-slate-900">EN · हिं · मर</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Safe, non-diagnostic lab explanations
              </p>
            </div>
            <div className="card p-3.5">
              <Users className="h-5 w-5 text-sky-600 mb-2" />
              <p className="text-sm font-semibold text-slate-900">Caregiver Mode</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Read-only alerts for missed doses
              </p>
            </div>
          </div>

          <MedicalDisclaimer compact />
        </div>

        {/* Auth Card */}
        <div className="lg:col-span-6">
          <div className="card p-6 sm:p-8 shadow-md">
            <div className="flex rounded-xl bg-slate-100 p-1 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError("");
                  setAccountExists(null);
                }}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                  mode === "login"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError("");
                  setAccountExists(null);
                }}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                  mode === "register"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      className="input"
                      placeholder="e.g., Priya Sharma"
                      value={form.full_name}
                      onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Account Type
                    </label>
                    <select
                      className="input"
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                    >
                      <option value="patient">Patient (manage my schedule &amp; reports)</option>
                      <option value="caregiver">Caregiver (read-only family access)</option>
                    </select>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Username
                </label>
                <input
                  className="input"
                  required
                  placeholder="Enter username"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>

              {mode === "register" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email (optional)
                  </label>
                  <input
                    type="email"
                    className="input"
                    placeholder="you@example.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  className="input"
                  required
                  minLength={6}
                  placeholder="Enter password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                {mode === "login" && (
                  <div className="mt-1.5 text-right">
                    <Link
                      to="/forgot-credentials"
                      className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline"
                    >
                      Forgot username or password?
                    </Link>
                  </div>
                )}
              </div>

              {accountExists && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-950 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="space-y-0.5">
                      <p className="font-semibold">
                        An account already exists with these details.
                      </p>
                      <p className="text-amber-900">{accountExists.detail}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pl-6">
                    <button
                      type="button"
                      onClick={() => {
                        setMode("login");
                        setAccountExists(null);
                        setError("");
                      }}
                      className="font-semibold text-teal-700 hover:text-teal-800 hover:underline"
                    >
                      Sign In
                    </button>
                    <Link
                      to={
                        form.email.trim()
                          ? `/forgot-credentials?email=${encodeURIComponent(form.email.trim())}`
                          : "/forgot-credentials"
                      }
                      className="font-semibold text-teal-700 hover:text-teal-800 hover:underline"
                    >
                      Forgot username or password?
                    </Link>
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              <button type="submit" disabled={submitting} className="btn-primary w-full">
                {submitting
                  ? "Please wait..."
                  : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* One-click Demo Login */}
            <div className="mt-6 pt-5 border-t border-slate-100 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 text-center">
                Quick Demo Access
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => quickLogin("aarav_demo", "Demo@1234")}
                  className="btn-secondary text-xs py-2"
                >
                  Patient: <span className="font-bold text-teal-700">aarav_demo</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => quickLogin("meera_caregiver", "Demo@1234")}
                  className="btn-secondary text-xs py-2"
                >
                  Caregiver: <span className="font-bold text-sky-700">meera_caregiver</span>
                </button>
              </div>
              <p className="text-[11px] text-center text-slate-400">
                Both demo accounts use password <code className="font-mono text-slate-600">Demo@1234</code>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
