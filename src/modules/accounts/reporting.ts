import { istDateStr } from "@/lib/datetime";

/** Calendar dates are not instants; timestamp filters use an exclusive IST next-day bound. */
export function financialPeriod(from: string, to: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!valid(from) || !valid(to) || from > to) throw new Error("Select a valid date range");
  const endDay = new Date(`${to}T00:00:00Z`);
  endDay.setUTCDate(endDay.getUTCDate() + 1);
  return { start: `${from}T00:00:00+05:30`, end: `${endDay.toISOString().slice(0, 10)}T00:00:00+05:30` };
}

export function financialDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : istDateStr(value);
}

/** Display aggregation only; authoritative posting remains PostgreSQL numeric. */
export function sumMoney(values: number[]): number {
  return values.reduce((sum, value) => {
    if (!Number.isFinite(value)) throw new Error("Invalid financial amount");
    const next = sum + Math.round(value * 100);
    if (!Number.isSafeInteger(next)) throw new Error("Financial total exceeds supported precision");
    return next;
  }, 0) / 100;
}

export function remainingBalance(net: number, collections: number[], refunds: number[] = []): number {
  return Math.max(sumMoney([net, -sumMoney(collections), sumMoney(refunds)]), 0);
}

export function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Cannot export an invalid financial amount");
    return text;
  }
  if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function serializeCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  return [headers.map(csvCell).join(","), ...rows.map(row => headers.map(key => csvCell(row[key])).join(","))].join("\r\n");
}

/** Fetch every page, or reject the entire report. Never turn a failed page into a zero total. */
export async function readAllPages<T>(fetchPage: (start: number, end: number) => PromiseLike<{
  data: T[] | null; error: { message: string } | null;
}>, pageSize = 500): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new Error("Invalid page size");
  const rows: T[] = [];
  for (let start = 0; ; start += pageSize) {
    const result = await fetchPage(start, start + pageSize - 1);
    if (result.error) throw new Error(result.error.message);
    if (!result.data) throw new Error("Financial report data unavailable");
    rows.push(...result.data);
    if (result.data.length < pageSize) return rows;
  }
}