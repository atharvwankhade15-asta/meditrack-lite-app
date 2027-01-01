import React, { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  Camera,
  Clock,
  Edit3,
  Lock,
  Package,
  Pill,
  Plus,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import MedicineScannerModal from "../components/MedicineScannerModal.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useI18n } from "../context/I18nContext.jsx";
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
  quantity_available: "",
  doses_per_intake: 1,
  low_stock_threshold_days: 7,
  notes: "",
  is_active: true,
};

export default function SchedulePage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const isCaregiver = user?.role === "caregiver";

  const [medications, setMedications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [quickStockId, setQuickStockId] = useState(null);
  const [quickQty, setQuickQty] = useState("");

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
      const next = exists ? prev.timings.filter((s) => s !== timing) : [...prev.timings, timing];
      return { ...prev, timings: next };
    });
  };

  const openNew = (prefill = {}) => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, start_date: todayIso(), ...prefill });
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
      quantity_available: med.quantity_available ?? "",
      doses_per_intake: med.doses_per_intake ?? 1,
      low_stock_threshold_days: med.low_stock_threshold_days ?? 7,
      notes: med.notes || "",
      is_active: med.is_active,
    });
    setShowForm(true);
    setError("");
  };

  const handleScanConfirm = (scanned) => {
    setShowScanner(false);
    openNew({
      name: scanned.name,
      dosage: scanned.dosage,
      notes: scanned.notes || "",
    });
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
      quantity_available: form.quantity_available === "" ? null : Number(form.quantity_available),
      doses_per_intake: Number(form.doses_per_intake) || 1,
      low_stock_threshold_days: Number(form.low_stock_threshold_days) || 7,
    };

    if (form.duration_mode === "days" && form.duration_days) {
      payload.duration_days = Number(form.duration_days);
      payload.end_date = null;
    } else if (form.duration_mode === "range") {
      payload.end_date = form.end_date || null;
    }

    try {
      if (editingId) {
        await apiRequest(`/medications/${editingId}/`, { method: "PATCH", body: payload });
      } else {
        await apiRequest("/medications/", { method: "POST", body: payload });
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

  const handleQuickStockSave = async (medId) => {
    try {
      const updated = await apiRequest(`/medications/${medId}/supply/`, {
        method: "PATCH",
        body: { quantity_available: quickQty === "" ? null : Number(quickQty) },
      });
      setMedications((prev) => prev.map((m) => (m.id === medId ? updated : m)));
      setQuickStockId(null);
      setQuickQty("");
    } catch (err) {
      setError(err.message || "Could not update stock.");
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t("schedule.title")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("schedule.subtitle")}
          </p>
        </div>
        {!isCaregiver && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="btn-secondary text-xs sm:text-sm"
            >
              <Camera className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              {t("schedule.scanMedicine")}
            </button>
            <button type="button" onClick={() => openNew()} className="btn-primary text-xs sm:text-sm">
              <Plus className="h-4 w-4" />
              {t("schedule.addMedication")}
            </button>
          </div>
        )}
      </div>

      {isCaregiver && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200">
          <Lock className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
          {t("schedule.readOnlyNotice")}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {showScanner && (
        <MedicineScannerModal
          onClose={() => setShowScanner(false)}
          onConfirm={handleScanConfirm}
        />
      )}

      {/* Add / Edit Form Card */}
      {showForm && !isCaregiver && (
        <form onSubmit={handleSubmit} className="card p-5 sm:p-6 space-y-5 border-teal-300 dark:border-teal-700">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {editingId ? t("schedule.editMedication") : t("schedule.newMedication")}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t("schedule.name")} *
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
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t("schedule.dosage")} *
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
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {t("schedule.timings")} *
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
                          ? "border-teal-600 bg-teal-600 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {t(`common.${slot.toLowerCase()}`)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {t("schedule.mealRelation")} *
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: "before_food", label: t("common.beforeFood") },
                  { value: "after_food", label: t("common.afterFood") },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setForm({ ...form, meal_relation: opt.value })}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      form.meal_relation === opt.value
                        ? "border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-300"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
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
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t("schedule.startDate")} *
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
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t("schedule.durationInput")}
              </label>
              <select
                className="input"
                value={form.duration_mode}
                onChange={(e) => setForm({ ...form, duration_mode: e.target.value })}
              >
                <option value="days">{t("schedule.days")}</option>
                <option value="range">{t("schedule.endDate")}</option>
              </select>
            </div>

            {form.duration_mode === "days" ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("schedule.days")}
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
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("schedule.endDate")}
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

          {/* Supply & Refill Prediction Fields */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-700 dark:bg-slate-800/50">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <Package className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              {t("schedule.supplyLabel")}
            </p>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("schedule.quantityAvailable")}
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  className="input"
                  placeholder="e.g., 30"
                  value={form.quantity_available}
                  onChange={(e) => setForm({ ...form, quantity_available: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("schedule.dosesPerIntake")}
                </label>
                <input
                  type="number"
                  min={0.1}
                  step="any"
                  className="input"
                  value={form.doses_per_intake}
                  onChange={(e) => setForm({ ...form, doses_per_intake: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("schedule.lowStockDays")}
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  className="input"
                  value={form.low_stock_threshold_days}
                  onChange={(e) => setForm({ ...form, low_stock_threshold_days: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t("schedule.notes")}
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
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              {t("schedule.activePrescription")}
            </label>

            <div className="flex gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">
                {t("common.cancel")}
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving
                  ? t("common.loading")
                  : editingId
                  ? t("schedule.saveChanges")
                  : t("schedule.savePrescription")}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Medication Cards */}
      {loading ? (
        <div className="grid sm:grid-cols-2 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
          ))}
        </div>
      ) : medications.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <Pill className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
            {t("schedule.noMeds")}
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {medications.map((med) => {
            const refill = med.refill || { tracked: false, stock_status: "untracked" };
            const editingStock = quickStockId === med.id;
            return (
              <div key={med.id} className="card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {med.name}
                        </h3>
                        <span className="rounded-lg bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                          {med.dosage}
                        </span>
                      </div>
                      <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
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
                        className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {slot}
                      </span>
                    ))}
                  </div>

                  <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    {med.start_date}
                    {med.end_date
                      ? ` → ${med.end_date} (${med.duration_days} days)`
                      : " (Ongoing)"}
                  </p>

                  {/* Refill Prediction Box */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2 dark:border-slate-700 dark:bg-slate-800/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <Package className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                        {refill.tracked
                          ? `${refill.quantity_available} units • ~${refill.days_remaining} ${t("schedule.daysRemaining")}`
                          : t("schedule.untracked")}
                      </span>
                      <StatusBadge status={refill.stock_status} />
                    </div>
                    {refill.tracked && refill.estimated_refill_date && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t("schedule.estRefill")}: <span className="font-semibold">{refill.estimated_refill_date}</span> ({refill.daily_usage}/day)
                      </p>
                    )}

                    {!isCaregiver && editingStock && (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          className="input py-1.5 text-xs"
                          placeholder="Qty"
                          value={quickQty}
                          onChange={(e) => setQuickQty(e.target.value)}
                        />
                        <button
                          type="button"
                          onClick={() => handleQuickStockSave(med.id)}
                          className="btn-primary text-xs px-3 py-1.5"
                        >
                          {t("common.save")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickStockId(null)}
                          className="btn-secondary text-xs px-2.5 py-1.5"
                        >
                          {t("common.cancel")}
                        </button>
                      </div>
                    )}
                  </div>

                  {med.notes && (
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                      {med.notes}
                    </p>
                  )}
                </div>

                {!isCaregiver && (
                  <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickStockId(med.id);
                        setQuickQty(med.quantity_available ?? "");
                      }}
                      className="btn-secondary text-xs px-3 py-1.5"
                    >
                      <Package className="h-3.5 w-3.5" />
                      {t("schedule.updateQty")}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(med)}
                      className="btn-secondary text-xs px-3 py-1.5"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      {t("common.edit")}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(med)}
                      className="btn-danger text-xs px-3 py-1.5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t("common.delete")}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
