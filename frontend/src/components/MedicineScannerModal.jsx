import React, { useState } from "react";
import { Barcode, Camera, CheckCircle2, Loader2, ShieldAlert, X } from "lucide-react";
import { useI18n } from "../context/I18nContext.jsx";

function guessMedicineFields(rawText) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/[^\w\s.\-/()]/g, " ").trim())
    .filter((l) => l.length >= 3);

  const dosageMatch = rawText.match(/\b(\d{1,4}(?:\.\d+)?\s?(?:mg|mcg|g|ml|iu))\b/i);
  const guessedDosage = dosageMatch ? dosageMatch[1].replace(/\s+/g, "") : "";

  const candidateLine =
    lines.find((l) => /[a-zA-Z]{4,}/.test(l) && !/^(batch|exp|mfg|mrp|lot|store|keep)/i.test(l)) ||
    lines[0] ||
    "";
  const guessedName = candidateLine
    .replace(/\b\d{1,4}(?:\.\d+)?\s?(?:mg|mcg|g|ml|iu)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 60);

  return { name: guessedName, dosage: guessedDosage };
}

export default function MedicineScannerModal({ onClose, onConfirm }) {
  const { t } = useI18n();
  const [previewUrl, setPreviewUrl] = useState("");
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rawText, setRawText] = useState("");
  const [barcode, setBarcode] = useState("");
  const [barcodeNotice, setBarcodeNotice] = useState("");
  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [error, setError] = useState("");

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setBarcode("");
    setBarcodeNotice("");
    setRawText("");
    setProgress(0);

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setScanning(true);

    try {
      // Optional native BarcodeDetector (supported in Chrome/Edge/Android)
      if ("BarcodeDetector" in window) {
        try {
          const detector = new window.BarcodeDetector({
            formats: ["ean_13", "ean_8", "code_128", "qr_code", "upc_a"],
          });
          const bitmap = await createImageBitmap(file);
          const found = await detector.detect(bitmap);
          if (found.length > 0) setBarcode(found[0].rawValue);
        } catch {
          // Proceed seamlessly with OCR
        }
      } else {
        setBarcodeNotice(t("scanner.barcodeUnsupported"));
      }

      // Free open-source in-browser OCR via tesseract.js (lazy-loaded)
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng", 1, {
        logger: (m) => {
          if (m.status === "recognizing text" && typeof m.progress === "number") {
            setProgress(Math.round(m.progress * 100));
          }
        },
      });
      const result = await worker.recognize(file);
      await worker.terminate();

      const text = (result?.data?.text || "").trim();
      setRawText(text);
      const guessed = guessMedicineFields(text);
      setName(guessed.name);
      setDosage(guessed.dosage);
    } catch (err) {
      setError(
        err?.message ||
          "Could not scan this image automatically. Please enter the medicine details manually."
      );
    } finally {
      setScanning(false);
    }
  };

  const handleConfirm = (e) => {
    e.preventDefault();
    if (!name.trim() || !dosage.trim()) {
      setError("Please verify and enter both medicine name and dosage before adding.");
      return;
    }
    onConfirm({
      name: name.trim(),
      dosage: dosage.trim(),
      notes: barcode ? `Scanned barcode: ${barcode}` : "",
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="card w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t("scanner.title")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t("scanner.subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Safety warning */}
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{t("scanner.safetyNote")}</span>
        </div>

        {/* Upload / Camera Capture */}
        <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center cursor-pointer transition hover:border-teal-500 hover:bg-teal-50/40 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-teal-400">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Medicine package preview"
              className="max-h-40 rounded-xl object-contain"
            />
          ) : (
            <Camera className="h-8 w-8 text-teal-600 dark:text-teal-400" />
          )}
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {t("scanner.uploadPhoto")}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            JPG / PNG / WebP • Runs locally in your browser (private &amp; free)
          </span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFile}
          />
        </label>

        {scanning && (
          <div className="flex items-center gap-3 rounded-xl bg-teal-50 px-4 py-3 text-sm font-medium text-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>
              {t("scanner.scanning")} {progress > 0 ? `${progress}%` : ""}
            </span>
          </div>
        )}

        {barcode && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            <Barcode className="h-4 w-4 shrink-0" />
            {t("scanner.barcodeFound")}: <span className="font-mono">{barcode}</span>
          </div>
        )}

        {barcodeNotice && (
          <p className="text-xs text-slate-500 dark:text-slate-400">{barcodeNotice}</p>
        )}

        {rawText && (
          <details className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60">
            <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
              {t("scanner.extractedText")}
            </summary>
            <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px] text-slate-600 dark:text-slate-400 max-h-28 overflow-y-auto">
              {rawText}
            </pre>
          </details>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        )}

        {/* User Verification Form */}
        <form onSubmit={handleConfirm} className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t("scanner.verifyHeading")}
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t("schedule.name")} *
              </label>
              <input
                className="input"
                required
                placeholder="e.g., Metformin"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t("schedule.dosage")} *
              </label>
              <input
                className="input"
                required
                placeholder="e.g., 500mg"
                value={dosage}
                onChange={(e) => setDosage(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary text-xs">
              {t("common.cancel")}
            </button>
            <button type="submit" disabled={scanning} className="btn-primary text-xs">
              <CheckCircle2 className="h-4 w-4" />
              {t("scanner.addToSchedule")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
