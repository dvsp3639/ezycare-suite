import { supabase } from "@/integrations/supabase/client";

/**
 * Central Billing Master (hospital tariff).
 *
 * The Billing Master ONLY defines how much a billable item or service costs.
 * It never creates a charge — operational modules record what actually
 * happened and the billing ledger stores a transaction-time snapshot.
 */

export const BILLING_ITEM_TYPES = [
  "SERVICE",
  "IPD_SERVICE",
  "DIAGNOSTIC",
  "PROCEDURE",
  "PACKAGE",
  "INVENTORY_ITEM",
  "OTHER",
] as const;
export type BillingItemType = (typeof BILLING_ITEM_TYPES)[number];

export const BILLING_UNITS = [
  "ONE_TIME",
  "PER_ITEM",
  "PER_DAY",
  "PER_HOUR",
  "PER_VISIT",
  "PER_SERVICE",
  "PER_SESSION",
  "PER_TEST",
  "PER_PROCEDURE",
  "PER_PACKAGE",
  "MANUAL",
] as const;
export type BillingUnit = (typeof BILLING_UNITS)[number];

/** Simplified type choices offered in the create/edit form. */
export const BILLING_FORM_ITEM_TYPES: { value: BillingItemType; label: string }[] = [
  { value: "SERVICE", label: "Service" },
  { value: "INVENTORY_ITEM", label: "Item" },
  { value: "PACKAGE", label: "Package" },
];

/** Bill categories the tariff can be mapped into (must match IPD bill categories). */
export const BILLING_MASTER_CATEGORIES = [
  "Ward / Bed Charges",
  "Doctor / Consultation Charges",
  "Nursing Charges",
  "Medicines",
  "Diagnostics / Laboratory",
  "Surgical / Procedure Charges",
  "Consumables",
  "Other IPD Services",
  "Other Charges",
] as const;

/** Suggested (never forced) billing unit for a category. */
export const CATEGORY_DEFAULT_UNIT: Record<string, BillingUnit> = {
  "Ward / Bed Charges": "PER_DAY",
  "Doctor / Consultation Charges": "PER_VISIT",
  "Nursing Charges": "PER_DAY",
  "Medicines": "PER_ITEM",
  "Diagnostics / Laboratory": "PER_TEST",
  "Surgical / Procedure Charges": "PER_PROCEDURE",
  "Consumables": "PER_ITEM",
  "Other IPD Services": "PER_SERVICE",
  "Other Charges": "PER_SERVICE",
};

/** Name-driven unit hints (physiotherapy → per session, etc.). */
const NAME_UNIT_HINTS: [RegExp, BillingUnit][] = [
  [/physio|session|therapy|counsel/i, "PER_SESSION"],
  [/visit|round|consult/i, "PER_VISIT"],
  [/bed|room|ward|diet|monitor|rmo|nursing care/i, "PER_DAY"],
  [/procedure|surgery|operation/i, "PER_PROCEDURE"],
  [/package/i, "PER_PACKAGE"],
  [/oxygen|ventilat|icu hour/i, "PER_HOUR"],
  [/dressing|injection|registration/i, "PER_SERVICE"],
];

/** Suggests a billing unit from the typed name, falling back to the category default. */
export function suggestBillingUnit(name: string, category: string): BillingUnit {
  const hit = NAME_UNIT_HINTS.find(([re]) => re.test(name || ""));
  if (hit) return hit[1];
  return CATEGORY_DEFAULT_UNIT[category] || "PER_SERVICE";
}


export interface BillingMasterItem {
  id: string;
  hospitalId: string;
  name: string;
  code: string | null;
  category: string;
  itemType: BillingItemType;
  billingUnit: BillingUnit;
  defaultRate: number;
  taxRate: number;
  taxInclusive: boolean;
  /** PER_DAY IPD services flagged here are generated for every day of stay. */
  autoDaily: boolean;
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
  sourceModule: string;
  inventoryItemId: string | null;
  description: string | null;
  createdByName: string | null;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BillingMasterRateHistory {
  id: string;
  masterId: string;
  oldRate: number | null;
  newRate: number;
  oldTaxRate: number | null;
  newTaxRate: number | null;
  effectiveFrom: string;
  reason: string | null;
  changedByName: string | null;
  createdAt: string;
}

const num = (v: any) => Number(v || 0) || 0;

const mapItem = (r: any): BillingMasterItem => ({
  id: r.id,
  hospitalId: r.hospital_id,
  name: r.name,
  code: r.code,
  category: r.category,
  itemType: r.item_type,
  billingUnit: r.billing_unit,
  defaultRate: num(r.default_rate),
  taxRate: num(r.tax_rate),
  taxInclusive: !!r.tax_inclusive,
  autoDaily: !!r.auto_daily,
  isActive: !!r.is_active,
  effectiveFrom: r.effective_from,
  effectiveTo: r.effective_to,
  sourceModule: r.source_module,
  inventoryItemId: r.inventory_item_id,
  description: r.description,
  createdByName: r.created_by_name,
  updatedByName: r.updated_by_name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export interface BillingMasterInput {
  name: string;
  code?: string | null;
  category: string;
  itemType: BillingItemType;
  billingUnit: BillingUnit;
  defaultRate: number;
  taxRate: number;
  autoDaily: boolean;
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo?: string | null;
  sourceModule?: string;
  inventoryItemId?: string | null;
  description?: string | null;
}

export function validateBillingInput(v: BillingMasterInput) {
  if (!v.name.trim() || !v.category.trim()) throw new Error('Service name and category are required');
  if (!Number.isFinite(v.defaultRate) || v.defaultRate < 0) throw new Error('Rate must be finite and nonnegative');
  if (!Number.isFinite(v.taxRate) || v.taxRate < 0 || v.taxRate > 100) throw new Error('Tax rate must be between 0 and 100');
  if (!v.effectiveFrom || !/^\d{4}-\d{2}-\d{2}$/.test(v.effectiveFrom) || !Number.isFinite(Date.parse(v.effectiveFrom))) throw new Error('Valid effective date required');
  if (v.effectiveTo && v.effectiveTo < v.effectiveFrom) throw new Error('End date cannot precede start date');
  if (v.autoDaily && v.billingUnit !== 'PER_DAY') throw new Error('Automatic daily tariff requires PER_DAY');
}
const toRow = (v: BillingMasterInput) => ({
  name: v.name.trim(),
  code: v.code?.trim() || null,
  category: v.category,
  item_type: v.itemType,
  billing_unit: v.billingUnit,
  default_rate: num(v.defaultRate),
  tax_rate: num(v.taxRate),
  auto_daily: !!v.autoDaily,
  is_active: !!v.isActive,
  effective_from: v.effectiveFrom,
  effective_to: v.effectiveTo || null,
  source_module: v.sourceModule || "BILLING",
  inventory_item_id: v.inventoryItemId || null,
  description: v.description?.trim() || null,
});

const table = () => supabase.from("billing_master" as any) as any;

export const billingMasterService = {
  async list(opts: { activeOnly?: boolean; hospitalId?: string } = {}): Promise<BillingMasterItem[]> {
    let q = table().select("*").order("category", { ascending: true }).order("name", { ascending: true });
    if (opts.activeOnly) q = q.eq("is_active", true);
    if (opts.hospitalId) q = q.eq("hospital_id", opts.hospitalId);
    const { data, error } = await q;
    if (error) throw error;
    return ((data || []) as any[]).map(mapItem);
  },

  async create(v: BillingMasterInput, hospitalId?: string) {
    validateBillingInput(v);
    const { data, error } = await table().insert({ ...toRow(v), ...(hospitalId ? { hospital_id: hospitalId } : {}) }).select('id').single();
    if (error) throw error; if (!data?.id) throw new Error('Tariff save was not confirmed');
  },

  async update(id: string, v: BillingMasterInput) {
    validateBillingInput(v);
    const { data, error } = await table().update(toRow(v)).eq("id", id).select('id').single();
    if (error) throw error; if (!data?.id) throw new Error('Tariff update was not confirmed');
  },

  async setActive(id: string, isActive: boolean) {
    const { data, error } = await table().update({ is_active: isActive }).eq("id", id).select('id').single();
    if (error) throw error; if (!data?.id) throw new Error('Tariff status was not confirmed');
  },

  async history(masterId: string): Promise<BillingMasterRateHistory[]> {
    const { data, error } = await (supabase.from("billing_master_rate_history" as any) as any)
      .select("*")
      .eq("master_id", masterId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return ((data || []) as any[]).map((r) => ({
      id: r.id,
      masterId: r.master_id,
      oldRate: r.old_rate === null ? null : num(r.old_rate),
      newRate: num(r.new_rate),
      oldTaxRate: r.old_tax_rate === null ? null : num(r.old_tax_rate),
      newTaxRate: r.new_tax_rate === null ? null : num(r.new_tax_rate),
      effectiveFrom: r.effective_from,
      reason: r.reason,
      changedByName: r.changed_by_name,
      createdAt: r.created_at,
    }));
  },

  /** Real billing usage (count + last used) per master item, for suggestions. */
  async usage(): Promise<BillingMasterUsage[]> {
    const { data, error } = await (supabase.rpc as any)("billing_master_usage");
    if (error) throw error;
    return ((data || []) as any[]).map((r) => ({
      masterId: r.master_id,
      useCount: Number(r.use_count) || 0,
      lastUsedAt: r.last_used_at,
    }));
  },
};

export interface BillingMasterUsage {
  masterId: string;
  useCount: number;
  lastUsedAt: string | null;
}

/** Normalised name used for duplicate detection ("Doctor  Visit" ≡ "doctor visit"). */
export function normalizeName(name: string): string {
  return (name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Existing item with the same normalised name, if any. */
export function findDuplicateByName(
  items: BillingMasterItem[],
  name: string,
  excludeId?: string,
): BillingMasterItem | undefined {
  const n = normalizeName(name);
  if (!n) return undefined;
  return items.find((i) => i.id !== excludeId && normalizeName(i.name) === n);
}

const CATEGORY_CODE_PREFIX: Record<string, string> = {
  "Ward / Bed Charges": "BED",
  "Doctor / Consultation Charges": "IPD",
  "Nursing Charges": "IPD",
  "Medicines": "MED",
  "Diagnostics / Laboratory": "LAB",
  "Surgical / Procedure Charges": "PROC",
  "Consumables": "CONS",
  "Other IPD Services": "IPD",
  "Other Charges": "SVC",
};

/** Builds a readable, unique code such as IPD-DOCTOR-VISIT (or ...-02 on clash). */
export function generateCode(
  items: BillingMasterItem[],
  name: string,
  category: string,
  excludeId?: string,
): string {
  const slug = normalizeName(name).split(" ").filter(Boolean).slice(0, 4).join("-").toUpperCase();
  if (!slug) return "";
  const prefix = CATEGORY_CODE_PREFIX[category] || "SVC";
  const base = slug.startsWith(`${prefix}-`) ? slug : `${prefix}-${slug}`;
  const taken = new Set(
    items.filter((i) => i.id !== excludeId && i.code).map((i) => i.code!.toUpperCase()),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n++) {
    const candidate = `${base}-${String(n).padStart(2, "0")}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString().slice(-4)}`;
}

/** True when the code is already used by another master record. */
export function isCodeTaken(items: BillingMasterItem[], code: string, excludeId?: string): boolean {
  const c = (code || "").trim().toUpperCase();
  if (!c) return false;
  return items.some((i) => i.id !== excludeId && (i.code || "").toUpperCase() === c);
}

/** Autocomplete search: active first, prefix matches before mid-word matches. */
export function searchMaster(items: BillingMasterItem[], query: string, limit = 8): BillingMasterItem[] {
  const q = normalizeName(query);
  if (!q) return [];
  const scored = items
    .map((i) => {
      const hay = `${normalizeName(i.name)} ${(i.code || "").toLowerCase()}`;
      const idx = hay.indexOf(q);
      if (idx < 0) return null;
      return { i, score: (idx === 0 ? 0 : 1) + (isInForce(i) ? 0 : 10) };
    })
    .filter(Boolean) as { i: BillingMasterItem; score: number }[];
  scored.sort((a, b) => a.score - b.score || a.i.name.localeCompare(b.i.name));
  return scored.slice(0, limit).map((s) => s.i);
}


/** Tariff entries currently in force (respecting effective dates). */
export function isInForce(item: BillingMasterItem, on: Date = new Date()): boolean {
  if (!item.isActive) return false;
  const day = on.toISOString().slice(0, 10);
  if (item.effectiveFrom && item.effectiveFrom > day) return false;
  if (item.effectiveTo && item.effectiveTo < day) return false;
  return true;
}

/** Finds a tariff by code first, then by (case-insensitive) name. */
export function findTariff(
  items: BillingMasterItem[],
  match: { code?: string; name?: string },
): BillingMasterItem | undefined {
  const code = match.code?.toLowerCase();
  const name = match.name?.toLowerCase();
  return (
    (code ? items.find((i) => i.code?.toLowerCase() === code && isInForce(i)) : undefined) ||
    (name ? items.find((i) => i.name.toLowerCase() === name && isInForce(i)) : undefined)
  );
}

/** Well-known tariff codes the operational modules look up. */
export const TARIFF_CODES = {
  bed: "BED",
  doctorVisit: "IPD_DOCTOR_VISIT",
} as const;
