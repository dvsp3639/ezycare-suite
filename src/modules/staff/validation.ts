/** UI validation and previews only. Posting must be recalculated by the backend. */
export function validStaffDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export function normalizeEmployeeId(value: string): string {
  const id = value.trim().toUpperCase();
  if (!id || id.length > 64 || /\s/.test(id)) throw new Error("Employee ID must contain 1–64 characters without spaces");
  return id;
}

export function leaveDays(from: string, to: string): number {
  if (!validStaffDate(from) || !validStaffDate(to) || from > to) throw new Error("Select a valid leave date range");
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
}

export function validateAdvance(amount: number, months: number): void {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(Math.round(amount * 100))) throw new Error("Enter a valid positive advance amount");
  if (!Number.isInteger(months) || months < 1 || months > 120) throw new Error("Repayment months must be a whole number from 1 to 120");
}

/** Proposed schedule: distribute whole-rupee remainder first, residual paise last. */
export function advanceSchedule(amount: number, months: number): number[] {
  validateAdvance(amount, months);
  const paise = Math.round(amount * 100);
  const base = Math.floor(paise / (100 * months)) * 100;
  const extraRupees = Math.floor((paise - base * months) / 100);
  return Array.from({ length: months }, (_, index) =>
    (base + (index < extraRupees ? 100 : 0) + (index === months - 1 ? paise % 100 : 0)) / 100);
}

export function staffCacheScope(userId: string | undefined, hospitals: (string | undefined)[]) {
  return { userId, hospitals: [...new Set(hospitals.filter((id): id is string => !!id))].sort() };
}