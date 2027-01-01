import React from "react";
import { ShieldAlert } from "lucide-react";

export const DEFAULT_DISCLAIMERS = {
  en: "MediTrack Lite provides informational, plain-language summaries only. It is NOT a medical diagnosis, treatment plan, or substitute for professional medical advice. Always consult a qualified doctor before changing medications or acting on lab results.",
  hi: "MediTrack Lite केवल सरल भाषा में सामान्य स्वास्थ्य जानकारी देता है। यह चिकित्सकीय निदान, उपचार योजना या डॉक्टर की सलाह का विकल्प नहीं है। दवा बदलने या रिपोर्ट के आधार पर निर्णय लेने से पहले हमेशा योग्य चिकित्सक से परामर्श करें।",
  mr: "MediTrack Lite केवळ सोप्या भाषेत सामान्य आरोग्य माहिती देते. हे वैद्यकीय निदान, उपचार योजना किंवा डॉक्टरांच्या सल्ल्याचा पर्याय नाही. औषधे बदलण्यापूर्वी किंवा अहवालावर कोणताही निर्णय घेण्यापूर्वी नेहमी पात्र डॉक्टरांचा सल्ला घ्या.",
};

export const DISCLAIMER_TITLES = {
  en: "Medical Disclaimer",
  hi: "चिकित्सकीय अस्वीकरण",
  mr: "वैद्यकीय सूचना",
};

export default function MedicalDisclaimer({ language = "en", text, compact = false }) {
  const message = text || DEFAULT_DISCLAIMERS[language] || DEFAULT_DISCLAIMERS.en;
  const title = DISCLAIMER_TITLES[language] || DISCLAIMER_TITLES.en;

  return (
    <div
      role="note"
      className={`flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-100 ${
        compact ? "p-3 text-xs" : "p-4 text-sm"
      }`}
    >
      <ShieldAlert className={`mt-0.5 shrink-0 text-amber-600 dark:text-amber-400 ${compact ? "h-4 w-4" : "h-5 w-5"}`} />
      <div>
        <span className="font-semibold">{title}: </span>
        <span className="leading-relaxed text-amber-900 dark:text-amber-200/90">{message}</span>
      </div>
    </div>
  );
}
