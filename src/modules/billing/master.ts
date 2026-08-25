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
  async list(opts: { activeOnly?: boolean } = {}): Promise<BillingMasterItem[]> {
    let q = table().select("*").order("category", { ascending: true }).order("name", { ascending: true });
    if (opts.activeOnly) q = q.eq("is_active", true);
    const { data, error } = await q;
    if (error) throw error;
    return ((data || []) as any[]).map(mapItem);
  },

  async create(v: BillingMasterInput) {
    const { error } = await table().insert(toRow(v));
    if (error) throw error;
  },

  async update(id: string, v: BillingMasterInput) {
    const { error } = await table().update(toRow(v)).eq("id", id);
    if (error) throw error;
  },

  async setActive(id: string, isActive: boolean) {
    const { error } = await table().update({ is_active: isActive }).eq("id", id);
    if (error) throw error;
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
};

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
