import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import en from "../i18n/en.json";
import hi from "../i18n/hi.json";
import mr from "../i18n/mr.json";
import { apiRequest, getAccessToken } from "../lib/api.js";

const DICTS = { en, hi, mr };
const STORAGE_KEY = "meditrack_lang";

const I18nContext = createContext(null);

function resolveKey(dict, path) {
  return path.split(".").reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), dict);
}

export function I18nProvider({ children }) {
  const [language, setLanguageState] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "hi" || saved === "mr" || saved === "en" ? saved : "en";
  });

  useEffect(() => {
    document.documentElement.lang = language;
    localStorage.setItem(STORAGE_KEY, language);
  }, [language]);

  const setLanguage = useCallback(async (nextLang) => {
    if (!DICTS[nextLang]) return;
    setLanguageState(nextLang);
    localStorage.setItem(STORAGE_KEY, nextLang);
    // Sync preference to backend profile silently when authenticated
    if (getAccessToken()) {
      try {
        await apiRequest("/auth/me/", {
          method: "PATCH",
          body: { preferred_language: nextLang },
        });
      } catch {
        // Non-blocking: UI language remains switched locally
      }
    }
  }, []);

  const t = useCallback(
    (key, fallback = "") => {
      const val = resolveKey(DICTS[language], key);
      if (val !== undefined) return val;
      const enVal = resolveKey(DICTS.en, key);
      return enVal !== undefined ? enVal : fallback || key;
    },
    [language]
  );

  return (
    <I18nContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
