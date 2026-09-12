export interface ReplaceRule {
  id?: string | number | null;
  name: string;
  group?: string | null;
  pattern: string;
  replacement: string;
  isRegex: boolean;
  isEnabled: boolean;
  scope?: string | null;
  scopeTitle?: boolean;
  scopeContent?: boolean;
  excludeScope?: string | null;
  timeoutMillisecond?: number;
  order?: number | null;
}

export interface CleaningSummary {
  original_chars: number;
  cleaned_chars: number;
  removed_chars: number;
  total_lines: number;
  modified_lines: number;
  elapsed_ms: number;
}

export interface DiffRecord {
  line_number: number;
  original: string;
  cleaned: string;
}

export interface CleaningResponse {
  input_path: string;
  output_path: string;
  detected_encoding: string;
  summary: CleaningSummary;
  diffs: DiffRecord[];
}

export interface ResolvedFileInfo {
  path: string;
  name: string;
  size: number;
  size_display: string;
  encoding?: string;
}

export interface BatchFileProgress {
  index: number;
  total: number;
  file_path: string;
  file_name: string;
  status: "waiting" | "cleaning" | "completed" | "error" | "aborted";
  error_msg?: string | null;
  summary?: CleaningSummary | null;
}

export interface LogPayload {
  timestamp: string;
  level: "INFO" | "SUCCESS" | "WARN" | "ERROR" | "DEBUG";
  message: string;
}

export interface AppSettings {
  maxThreads: number;
  overwriteDefault: boolean;
}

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

