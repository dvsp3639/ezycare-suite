import { istDateStr } from '@/lib/datetime';

export interface BatchState { expiryDate?: string | null; isActive?: boolean | null; stock: number }
export function eligibleBatch(m: BatchState, today = istDateStr()): boolean {
  return m.isActive === true && Number.isFinite(m.stock) && m.stock > 0 &&
    !!m.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(m.expiryDate) && m.expiryDate >= today;
}
export function fefoBatches<T extends BatchState & { id: string }>(rows: T[], today = istDateStr()): T[] {
  return rows.filter(m => eligibleBatch(m, today)).sort((a,b) =>
    (a.expiryDate ?? '').localeCompare(b.expiryDate ?? '') || a.id.localeCompare(b.id));
}
/** A key survives uncertain retries; changed content is intentionally rejected by the server. */
export function requestIdentity(scope: string): string {
  const saved = sessionStorage.getItem(scope);
  if (saved) return saved;
  const value = crypto.randomUUID(); sessionStorage.setItem(scope, value); return value;
}
export function clearRequestIdentity(scope: string): void { sessionStorage.removeItem(scope); }