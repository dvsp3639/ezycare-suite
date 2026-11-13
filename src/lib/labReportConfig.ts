// Premium Laboratory Report — configurable template engine
// Every hospital can override these without code changes (localStorage scope:
// `ezyop:lab-report-config`). UI surfaces can write into the same key.

export interface LabReportConfig {
  accentColor: string;            // hex e.g. "#0ea5e9"
  paperSize: "a4" | "letter";
  showClinicalInterpretation: boolean;
  showTrend: boolean;
  showWatermark: boolean;
  watermarkText: string;
  /** Print the hospital logo faintly behind the report body. */
  logoWatermark?: boolean;
  /** Opacity for the logo watermark (0.02 – 0.5). */
  watermarkOpacity?: number;
  showQrCode: boolean;
  showAccreditation: boolean;
  accreditation: string[];        // e.g. ["NABL", "NABH"]
  preparedByLabel: string;
  verifiedByLabel: string;
  pathologistName: string;
  pathologistReg: string;
  digitalSignatureUrl?: string;
  logoUrl?: string;
  /** Full-width letterhead banner image; replaces the text header when set. */
  letterheadUrl?: string;
  confidentialityNotice: string;
  customerSupport: string;
  turnaroundTime: string;
  verifyBaseUrl: string;          // public URL used for QR verification
  language: "en" | "te" | "hi";
}

export const DEFAULT_LAB_REPORT_CONFIG: LabReportConfig = {
  accentColor: "#0d9488",
  paperSize: "a4",
  showClinicalInterpretation: true,
  showTrend: true,
  showWatermark: false,
  watermarkText: "ORIGINAL",
  showQrCode: false,
  showAccreditation: false,
  accreditation: [],
  preparedByLabel: "Prepared By",
  verifiedByLabel: "Verified By",
  pathologistName: "",
  pathologistReg: "",
  confidentialityNotice:
    "This report is confidential and intended solely for the named patient and the referring clinician. Test results should always be correlated clinically.",
  customerSupport: "support@ezyop.in",
  turnaroundTime: "",
  verifyBaseUrl: typeof window !== "undefined" ? window.location.origin : "https://ezyop.in",
  language: "en",
};

const STORAGE_KEY = "ezyop:lab-report-config";

export function loadLabReportConfig(): LabReportConfig {
  if (typeof window === "undefined") return DEFAULT_LAB_REPORT_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LAB_REPORT_CONFIG;
    return { ...DEFAULT_LAB_REPORT_CONFIG, ...(JSON.parse(raw) as Partial<LabReportConfig>) };
  } catch {
    return DEFAULT_LAB_REPORT_CONFIG;
  }
}

export function saveLabReportConfig(patch: Partial<LabReportConfig>) {
  if (typeof window === "undefined") return;
  const current = loadLabReportConfig();
  const next = { ...current, ...patch };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

// ─── Result classification (Normal / Borderline / Critical / High / Low) ───
export type ResultStatus = "normal" | "critical" | "high" | "low" | "not-applicable" | "unclassified";

export interface ResultClassification {
  status: ResultStatus;
  label: string;          // e.g. "Normal", "↑ High", "🔴 Critical"
  isAbnormal: boolean;
  delta?: "up" | "down" | "flat";
}

/**
 * Parse a "normal range" string into [low, high]. Supports formats like
 * "70-100", "< 200", "> 40", "0.4-4.0". Returns null when the range can't be
 * parsed (e.g. textual ranges like "Non-Reactive" / "Negative").
 */
function parseRange(range: string): { low: number | null; high: number | null; lowExclusive?: boolean; highExclusive?: boolean } | null {
  if (!range) return null;
  const cleaned = range.replace(/[,\s]/g, "").replace(/–|—/g, "-");
  const lt = cleaned.match(/^<=?(-?\d+(\.\d+)?)$/);
  if (lt) return { low: null, high: Number(lt[1]), highExclusive: !cleaned.startsWith("<=") };
  const gt = cleaned.match(/^>=?(-?\d+(\.\d+)?)$/);
  if (gt) return { low: Number(gt[1]), high: null, lowExclusive: !cleaned.startsWith(">=") };
  const between = cleaned.match(/^(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/);
  if (between && Number(between[1]) <= Number(between[2])) return { low: Number(between[1]), high: Number(between[2]) };
  return null;
}

export function classifyResult(
  value: string,
  normalRange: string,
  fallbackAbnormal = false,
): ResultClassification {
  const raw = String(value).trim();
  const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) ? Number(raw) : NaN;
  const range = parseRange(normalRange);
  if (!range || !Number.isFinite(numeric)) {
    return {
      status: raw && !Number.isFinite(numeric) ? "not-applicable" : "unclassified",
      label: fallbackAbnormal ? "Abnormal (unclassified)" : raw && !Number.isFinite(numeric) ? "Not Applicable" : "Unclassified",
      isAbnormal: fallbackAbnormal,
    };
  }
  const { low, high } = range;
  if (low !== null && (numeric < low || (range.lowExclusive && numeric === low))) {
    return { status: "low", label: "↓ Low", isAbnormal: true };
  }
  if (high !== null && (numeric > high || (range.highExclusive && numeric === high))) {
    return { status: "high", label: "↑ High", isAbnormal: true };
  }
  return { status: "normal", label: "🟢 Normal", isAbnormal: false };
}

export function statusRgb(status: ResultStatus): [number, number, number] {
  switch (status) {
    case "critical": return [220, 38, 38];
    case "high":
    case "low": return [217, 119, 6];
    case "not-applicable":
    case "unclassified": return [100, 100, 100];
    default: return [22, 163, 74];
  }
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return [13, 148, 136];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}