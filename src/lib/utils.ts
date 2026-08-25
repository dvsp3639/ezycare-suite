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
