import { useState, useEffect } from "react";
import { IntlMessageFormat } from "intl-messageformat";
import zhCN from "../locales/zh-CN.json";
import enUS from "../locales/en-US.json";

export type SupportedLocale = "zh-CN" | "en-US";

const messages: Record<SupportedLocale, Record<string, any>> = {
  "zh-CN": zhCN,
  "en-US": enUS,
};

const formattersCache = new Map<string, IntlMessageFormat | null>();
const listeners = new Set<(locale: SupportedLocale) => void>();

function getInitialLocale(): SupportedLocale {
  if (typeof window !== "undefined" && window.localStorage) {
    const saved = localStorage.getItem("novelmikuer_locale") as SupportedLocale;
    if (saved === "zh-CN" || saved === "en-US") {
      return saved;
    }
    if (navigator.language && !navigator.language.startsWith("zh")) {
      return "en-US";
    }
  }
  return "zh-CN";
}

let activeLocale: SupportedLocale = getInitialLocale();

export function getLocale(): SupportedLocale {
  return activeLocale;
}

export function setLocale(locale: SupportedLocale) {
  activeLocale = locale;
  if (typeof window !== "undefined" && window.localStorage) {
    localStorage.setItem("novelmikuer_locale", locale);
  }
  listeners.forEach((fn) => fn(locale));
}

export function useI18n() {
  const [locale, setLocalState] = useState<SupportedLocale>(activeLocale);

  useEffect(() => {
    listeners.add(setLocalState);
    return () => {
      listeners.delete(setLocalState);
    };
  }, []);

  return {
    locale,
    setLocale,
    t,
  };
}

function resolveMessage(locale: SupportedLocale, path: string): string | null {
  const parts = path.split(".");
  let current: any = messages[locale];
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = current[part];
    } else {
      return null;
    }
  }
  return typeof current === "string" ? current : null;
}

export function t(key: string, values?: Record<string, string | number | boolean | null | undefined>): string {
  const locale = activeLocale;
  let pattern = resolveMessage(locale, key);

  if (pattern === null && locale !== "zh-CN") {
    pattern = resolveMessage("zh-CN", key);
  }

  if (pattern === null) {
    return key;
  }

  // Fast path: if string contains no braces or values were not provided, return as is
  if (!pattern.includes("{") || !values) {
    return pattern;
  }

  const cacheKey = `${locale}:${key}:${pattern}`;
  let formatter = formattersCache.get(cacheKey);

  if (formatter === undefined) {
    try {
      formatter = new IntlMessageFormat(pattern, locale);
      formattersCache.set(cacheKey, formatter);
    } catch (err) {
      console.warn(`[i18n] Failed to parse pattern for key "${key}":`, err);
      formattersCache.set(cacheKey, null);
      formatter = null;
    }
  }

  if (!formatter) {
    // Fallback: simple string replacement for {key}
    let res = pattern;
    for (const [k, v] of Object.entries(values)) {
      res = res.split(`{${k}}`).join(String(v ?? ""));
    }
    return res;
  }

  try {
    return String(formatter.format(values));
  } catch (err) {
    console.warn(`[i18n] Failed to format key "${key}" with values:`, err);
    return pattern;
  }
}
