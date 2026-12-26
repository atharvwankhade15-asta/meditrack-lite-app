import React from "react";

const STYLES = {
  Normal: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Taken: "bg-emerald-50 text-emerald-700 border-emerald-200",
  taken: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Low: "bg-amber-50 text-amber-700 border-amber-200",
  High: "bg-orange-50 text-orange-700 border-orange-200",
  Attention: "bg-orange-50 text-orange-700 border-orange-200",
  Critical: "bg-red-50 text-red-700 border-red-200",
  Missed: "bg-red-50 text-red-700 border-red-200",
  missed: "bg-red-50 text-red-700 border-red-200",
  Scheduled: "bg-sky-50 text-sky-700 border-sky-200",
  pending: "bg-slate-100 text-slate-600 border-slate-200",
  Pending: "bg-slate-100 text-slate-600 border-slate-200",
  Active: "bg-teal-50 text-teal-700 border-teal-200",
  active: "bg-teal-50 text-teal-700 border-teal-200",
  revoked: "bg-slate-100 text-slate-500 border-slate-200",
  Revoked: "bg-slate-100 text-slate-500 border-slate-200",
};

const LABELS = {
  taken: "Taken",
  missed: "Missed",
  pending: "Pending",
  active: "Active",
  revoked: "Revoked",
};

export default function StatusBadge({ status, className = "" }) {
  const style = STYLES[status] || "bg-slate-100 text-slate-700 border-slate-200";
  const label = LABELS[status] || status;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight ${style} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {label}
    </span>
  );
}
