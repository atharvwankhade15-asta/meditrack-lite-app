import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Package,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import { useI18n } from "../context/I18nContext.jsx";
import { apiRequest } from "../lib/api.js";

const CAT_ICON = {
  reminder: Bell,
  missed_dose: XCircle,
  caregiver_alert: Users,
  refill: Package,
  health_update: AlertTriangle,
};

const CAT_STYLE = {
  reminder: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-300",
  missed_dose: "bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300",
  caregiver_alert: "bg-orange-50 text-orange-600 dark:bg-orange-950/50 dark:text-orange-300",
  refill: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300",
  health_update: "bg-teal-50 text-teal-600 dark:bg-teal-950/50 dark:text-teal-300",
};

const CATEGORIES = [
  "all",
  "reminder",
  "missed_dose",
  "caregiver_alert",
  "refill",
  "health_update",
];

export default function NotificationsPage() {
  const { t } = useI18n();
  const [category, setCategory] = useState("all");
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: "60" });
      if (category !== "all") qs.set("category", category);
      const data = await apiRequest(`/notifications/?${qs.toString()}`);
      setItems(data.results || []);
      setUnreadCount(data.unread_count || 0);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const markRead = async (id) => {
    try {
      const resp = await apiRequest(`/notifications/${id}/read/`, { method: "POST" });
      setUnreadCount(resp.unread_count);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch (err) {
      setError(err.message);
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest("/notifications/read-all/", { method: "POST" });
      setUnreadCount(0);
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteOne = async (id) => {
    try {
      const resp = await apiRequest(`/notifications/${id}/`, { method: "DELETE" });
      setUnreadCount(resp.unread_count);
      setItems((prev) => prev.filter((n) => n.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const clearRead = async () => {
    try {
      const resp = await apiRequest("/notifications/clear/", { method: "DELETE" });
      setUnreadCount(resp.unread_count);
      setItems((prev) => prev.filter((n) => !n.is_read));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Bell className="h-6 w-6 text-teal-600 dark:text-teal-400" />
            {t("notifications.title")}
            {unreadCount > 0 && (
              <span className="rounded-full bg-red-500 px-2.5 py-0.5 text-xs font-bold text-white">
                {unreadCount}
              </span>
            )}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t("notifications.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={markAllRead} className="btn-secondary text-xs px-3 py-2">
            <CheckCheck className="h-3.5 w-3.5" />
            {t("notifications.markAllRead")}
          </button>
          <button type="button" onClick={clearRead} className="btn-danger text-xs px-3 py-2">
            <Trash2 className="h-3.5 w-3.5" />
            {t("notifications.clearRead")}
          </button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              category === cat
                ? "bg-teal-600 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            {t(`notifications.${cat}`)}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <Bell className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            {t("notifications.empty")}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => {
            const Icon = CAT_ICON[n.category] || Bell;
            const iconStyle = CAT_STYLE[n.category] || CAT_STYLE.reminder;
            return (
              <div
                key={n.id}
                className={`card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                  !n.is_read ? "border-teal-300 bg-teal-50/30 dark:border-teal-700 dark:bg-teal-950/20" : ""
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconStyle}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</p>
                      {!n.is_read && (
                        <span className="h-2 w-2 rounded-full bg-teal-500 shrink-0" />
                      )}
                    </div>
                    <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {n.message}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                      {new Date(n.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 sm:pt-0.5">
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => markRead(n.id)}
                      className="btn-secondary text-xs px-2.5 py-1.5"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      {t("notifications.markRead")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteOne(n.id)}
                    aria-label={t("common.delete")}
                    className="btn-danger text-xs px-2.5 py-1.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
