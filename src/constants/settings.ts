import type { AppSettings } from "../types";

export const DEFAULT_SETTINGS: AppSettings = {
  maxThreads: 8,
  overwriteDefault: false,
};

export const getSavedSettings = (): AppSettings => {
  try {
    const saved = localStorage.getItem("novelmikuer_settings");
    if (saved) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    }
  } catch {
    // fallback
  }
  return DEFAULT_SETTINGS;
};
