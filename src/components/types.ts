export interface ReplaceRule {
  id?: string | number | null;
  name: string;
  group?: string | null;
  pattern: string;
  replacement: string;
  isRegex: boolean;
  isEnabled: boolean;
  scope?: string | null;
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

export interface ProgressPayload {
  stage: string;
  message: string;
  percent: number;
}
