import React, { useCallback, useEffect, useState } from "react";
import { Calendar, Clock, Edit3, Lock, Pill, Plus, Trash2, Utensils, X } from "lucide-react";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest } from "../lib/api.js";

const TIMING_OPTIONS = ["Morning", "Afternoon", "Night"];

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

const EMPTY_FORM = {
  name: "",
  dosage: "",
  timings: ["Morning"],
  meal_relation: "after_food",
  start_date: todayIso(),
  duration_mode: "days",
  duration_days: 30,
  end_date: "",
  notes: "",
  is_active: true,
};

export default function SchedulePage() {
  const { user } = useAuth();
  const isCaregiver = user?.role === "caregiver";

  const [medications, setMedications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadMedications = useCallback(async () => {
    try {
      const data = await apiRequest("/medications/");
      setMedications(data);
      setError("");
    } catch (err) {
      setError(err.message || "Failed to load medications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMedications();
  }, [loadMedications]);

  const toggleTiming = (timing) => {
    setForm((prev) => {
      const exists = prev.timings.includes(timing);
      const next = exists
        ? prev.timings.filter((t) => t !== timing)
        : [...prev.timings, timing];
      return { ...prev, timings: next };
    });
  };

  const openNew = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, start_date: todayIso() });
    setShowForm(true);
    setError("");
  };

  const openEdit = (med) => {
    setEditingId(med.id);
    setForm({
      name: med.name,
      dosage: med.dosage,
      timings: med.timings || ["Morning"],
      meal_relation: med.meal_relation,
      start_date: med.start_date,
      duration_mode: med.end_date ? "range" : "days",
      duration_days: med.duration_days || 30,
      end_date: med.end_date || "",
      notes: med.notes || "",
      is_active: med.is_active,
    });
    setShowForm(true);
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.timings.length === 0) {
      setError("Please select at least one timing (Morning, Afternoon, or Night).");
      return;
    }
    setSaving(true);
    setError("");

    const payload = {
      name: form.name.trim(),
      dosage: form.dosage.trim(),
      timings: form.timings,
      meal_relation: form.meal_relation,
      start_date: form.start_date,
      notes: form.notes.trim(),
      is_active: form.is_active,
    };

    if (form.duration_mode === "days" && form.duration_days) {
      payload.duration_days = Number(form.duration_days);
      payload.end_date = null;
    } else if (form.duration_mode === "range") {
      payload.end_date = form.end_date || null;
    }

    try {
      if (editingId) {
        await apiRequest(`/medications/${editingId}/`, {
          method: "PATCH",
          body: payload,
        });
      } else {
        await apiRequest("/medications/", {
          method: "POST",
          body: payload,
        });
      }
      setShowForm(false);
      setEditingId(null);
      await loadMedications();
    } catch (err) {
      setError(err.message || "Could not save medication.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (med) => {
    if (!window.confirm(`Delete ${med.name} (${med.dosage}) from your schedule?`)) return;
    try {
      await apiRequest(`/medications/${med.id}/`, { method: "DELETE" });
      await loadMedications();
    } catch (err) {
      setError(err.message || "Could not delete medication.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Prescription Schedule Builder
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Add medicines with dosage, daily timing slots, meal instructions, and duration.
          </p>
        </div>
        {!isCaregiver && (
          <button type="button" onClick={openNew} className="btn-primary">
            <Plus className="h-4 w-4" />
            Add Medication
          </button>
        )}
      </div>

      {isCaregiver && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          <Lock className="h-4 w-4 text-sky-600 shrink-0" />
          Caregiver Mode is strictly read-only. Only the patient can add, edit, or delete prescriptions.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Add / Edit Modal Card */}
      {showForm && !isCaregiver && (
        <form onSubmit={handleSubmit} className="card p-6 space-y-5 border-teal-200">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              {editingId ? "Edit Medication" : "Add New Medication"}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Medication Name *
              </label>
              <input
                className="input"
                required
                placeholder="e.g., Metformin"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Dosage *
              </label>
              <input
                className="input"
                required
                placeholder="e.g., 500mg or 1 tablet"
                value={form.dosage}
                onChange={(e) => setForm({ ...form, dosage: e.target.value })}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Schedule Timing *
              </label>
              <div className="flex flex-wrap gap-2">
                {TIMING_OPTIONS.map((slot) => {
                  const selected = form.timings.includes(slot);
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => toggleTiming(slot)}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                        selected
                          ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {slot}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Meal Relationship *
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: "before_food", label: "Before food" },
                  { value: "after_food", label: "After food" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setForm({ ...form, meal_relation: opt.value })}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      form.meal_relation === opt.value
                        ? "border-teal-600 bg-teal-50 text-teal-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Start Date *
              </label>
              <input
                type="date"
                required
                className="input"
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Duration Input
              </label>
              <select
                className="input"
                value={form.duration_mode}
                onChange={(e) => setForm({ ...form, duration_mode: e.target.value })}
              >
                <option value="days">Number of Days</option>
                <option value="range">End Date</option>
              </select>
            </div>

            {form.duration_mode === "days" ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Duration (days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  className="input"
                  value={form.duration_days}
                  onChange={(e) => setForm({ ...form, duration_days: e.target.value })}
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  className="input"
                  min={form.start_date}
                  value={form.end_date}
                  onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Doctor&apos;s Note / Instructions (optional)
            </label>
            <textarea
              rows={2}
              className="input"
              placeholder="e.g., Take with a full glass of water"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              Active prescription
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? "Saving..." : editingId ? "Save Changes" : "Save Prescription"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Medication Cards */}
      {loading ? (
        <div className="grid sm:grid-cols-2 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-2xl bg-slate-200/70" />
          ))}
        </div>
      ) : medications.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <Pill className="mx-auto h-10 w-10 text-slate-300" />
          <p className="text-base font-semibold text-slate-800">No medications added yet</p>
          <p className="text-sm text-slate-500">
            Start building your schedule to enable daily dose tracking and your QR Health Passport.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {medications.map((med) => (
            <div key={med.id} className="card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{med.name}</h3>
                      <span className="rounded-lg bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-700">
                        {med.dosage}
                      </span>
                    </div>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <Utensils className="h-3.5 w-3.5 text-slate-400" />
                      {med.meal_label}
                    </p>
                  </div>
                  <StatusBadge status={med.is_active ? "Active" : "Revoked"} />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-slate-400 mr-0.5" />
                  {(med.timings || []).map((slot) => (
                    <span
                      key={slot}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700"
                    >
                      {slot}
                    </span>
                  ))}
                </div>

                <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  {med.start_date}
                  {med.end_date
                    ? ` → ${med.end_date} (${med.duration_days} days)`
                    : " (Ongoing)"}
                </p>

                {med.notes && (
                  <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    {med.notes}
                  </p>
                )}
              </div>

              {!isCaregiver && (
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEdit(med)}
                    className="btn-secondary text-xs px-3 py-1.5"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(med)}
                    className="btn-danger text-xs px-3 py-1.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
