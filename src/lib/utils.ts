import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Formats a person's name in Title Case:
 * trims, collapses multiple spaces, capitalises each word (including
 * hyphen/apostrophe separated parts) and lowercases the rest.
 */
export function toTitleCaseName(value: string): string {
  return (value || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/(^|[\s\-'.])([a-z\u00e0-\u00ff])/g, (_m, sep, ch) => sep + ch.toUpperCase());
}

/** Same as toTitleCaseName but keeps a single trailing space so users can keep typing. */
export function toTitleCaseNameLive(value: string): string {
  const trailing = /\s$/.test(value) ? " " : "";
  return toTitleCaseName(value) + trailing;
}

/** Converts feet + inches to centimeters (rounded to 1 decimal). Returns "" when both empty. */
export function ftInToCm(ft: string, inches: string): string {
  const f = ft.trim() === "" ? 0 : Number(ft);
  const i = inches.trim() === "" ? 0 : Number(inches);
  if (Number.isNaN(f) || Number.isNaN(i)) return "";
  if (ft.trim() === "" && inches.trim() === "") return "";
  const cm = (f * 12 + i) * 2.54;
  return String(Math.round(cm * 10) / 10);
}

/** Splits a cm value into [feet, inches] strings for the ft/in inputs. */
export function cmToFtIn(cm: string): [string, string] {
  const v = Number(cm);
  if (!cm || Number.isNaN(v) || v <= 0) return ["", ""];
  const totalIn = v / 2.54;
  const ft = Math.floor(totalIn / 12);
  const inches = Math.round(totalIn - ft * 12);
  if (inches === 12) return [String(ft + 1), "0"];
  return [String(ft), String(inches)];
}

/** Formats a stored cm height for display as ft + in (falls back to raw value if unparseable). */
export function formatHeightFtIn(cm: string): string {
  const [ft, inches] = cmToFtIn(cm);
  if (ft === "" && inches === "") return cm;
  const v = Number(cm);
  return `${ft} ft ${inches} in (${Math.round(v * 10) / 10} cm)`;
}
