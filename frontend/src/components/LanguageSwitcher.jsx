import React from "react";
import { Globe } from "lucide-react";

const OPTIONS = [
  { code: "en", label: "EN" },
  { code: "hi", label: "हिं" },
  { code: "mr", label: "मर" },
];

export default function LanguageSwitcher({ value, onChange, compact = false }) {
  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-slate-800/80"
      role="group"
      aria-label="Language selector"
    >
      {!compact && <Globe className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />}
      {OPTIONS.map((opt) => {
        const active = value === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => onChange(opt.code)}
            className={`rounded-lg font-semibold transition ${
              compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-1 text-xs"
            } ${
              active
                ? "bg-teal-600 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950"
                : "text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
