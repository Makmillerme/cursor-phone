"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { isLocale, translate, type Locale, type MessageKey } from "@/lib/i18n";
import { loadSettings, peekSettings, subscribeSettings } from "@/lib/sheet-data";

type I18n = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18n | null>(null);

function localeFromCache(): Locale {
  const cached = peekSettings()?.settings.locale;
  return isLocale(cached) ? cached : "uk";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(localeFromCache);

  useEffect(() => {
    const stop = subscribeSettings((body) => {
      if (isLocale(body.settings?.locale)) setLocaleState(body.settings.locale);
    });
    void loadSettings().catch(() => undefined);
    return stop;
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    void fetch("/api/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ locale: next }),
    }).catch(() => undefined);
  }, []);

  const t = useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale],
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  return (
    <I18nContext.Provider value={value}>
      <div className="flex h-full min-h-0 flex-col">{children}</div>
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error("i18n is not ready");
  return value;
}
