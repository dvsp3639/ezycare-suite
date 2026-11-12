import { supabase } from "@/integrations/supabase/client";
import {
  billingMasterService, findTariff, isInForce, TARIFF_CODES,
  type BillingMasterItem,
} from "@/modules/billing/master";

/**
 * IPD Billing service.
 *
 * Clinical/operational modules (Pharmacy, Diagnostics, Surgery, Ward, OPD)
 * generate the charges. Billing only *collects* them as immutable snapshots on
 * `ipd_bill_items`, then settles them. Nothing here creates a clinical record
 * and no charge is ever recomputed from a master price once it is on the bill.
 */

export type IpdBillStatus = "DRAFT" | "FINAL" | "PARTIALLY PAID" | "PAID" | "CANCELLED";

export const BILL_CATEGORIES = [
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
export type BillCategory = (typeof BILL_CATEGORIES)[number];

export const IPD_PAYMENT_MODES = ["Cash", "UPI", "Card", "Bank Transfer", "Other"] as const;
export type IpdPaymentMode = (typeof IPD_PAYMENT_MODES)[number];
/** Modes that should capture a transaction / reference number. */
export const MODES_NEEDING_REF: string[] = ["UPI", "Card", "Bank Transfer", "Other"];

export interface IpdBill {
  id: string;
  hospitalId: string;
  admissionId: string;
  billNo: string | null;
  status: IpdBillStatus;
  grossTotal: number;
  discountType: "percent" | "amount" | null;
  discountValue: number;
  discountAmount: number;
  discountReason: string | null;
  discountByName: string | null;
  discountApprovedBy: string | null;
  discountAt: string | null;
  taxRate: number;
  taxAmount: number;
  netTotal: number;
  advanceTotal: number;
  paidTotal: number;
  balanceDue: number;
  refundDue: number;
  finalizedAt: string | null;
  finalizedByName: string | null;
  /** Last time every source module was re-read and reconciled into this ledger. */
  lastSyncedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface IpdBillItem {
  id: string;
  admissionId: string;
  patientId: string | null;
  category: string;
  description: string;
  sourceModule: string;
  sourceRefTable: string | null;
  sourceRefId: string | null;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  isCustom: boolean;
  note: string | null;
  occurredAt: string;
  cancelledAt: string | null;
  createdByName: string | null;
}

export interface IpdBillPayment {
  id: string;
  kind: "advance" | "payment" | string;
  amount: number;
  paymentMode: string;
  referenceNo: string | null;
  notes: string | null;
  paidAt: string;
  receivedByName: string | null;
  /** Charge category this money settles. Null = unallocated (advance / on-account). */
  allocationCategory: string | null;
  /** Counter where the money was originally collected (Pharmacy, Diagnostics, OPD…). */
  sourceModule: string | null;
  sourceRefTable: string | null;
  sourceRefId: string | null;
}

export interface IpdBillAuditRow {
  id: string;
  action: string;
  details: any;
  actorName: string | null;
  createdAt: string;
}

export interface IpdBillBundle {
  bill: IpdBill;
  items: IpdBillItem[];
  payments: IpdBillPayment[];
  audit: IpdBillAuditRow[];
}

const num = (v: any) => Number(v || 0) || 0;

function mapBill(r: any): IpdBill {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    admissionId: r.admission_id,
    billNo: r.bill_no,
    status: r.status,
    grossTotal: num(r.gross_total),
    discountType: r.discount_type,
    discountValue: num(r.discount_value),
    discountAmount: num(r.discount_amount),
    discountReason: r.discount_reason,
    discountByName: r.discount_by_name,
    discountApprovedBy: r.discount_approved_by,
    discountAt: r.discount_at,
    taxRate: num(r.tax_rate),
    taxAmount: num(r.tax_amount),
    netTotal: num(r.net_total),
    advanceTotal: num(r.advance_total),
    paidTotal: num(r.paid_total),
    balanceDue: num(r.balance_due),
    refundDue: num(r.refund_due),
    finalizedAt: r.finalized_at,
    finalizedByName: r.finalized_by_name,
    lastSyncedAt: r.last_synced_at ?? null,
    cancelledAt: r.cancelled_at,
    cancelReason: r.cancel_reason,
    createdByName: r.created_by_name,
    createdAt: r.created_at,
  };
}

const mapItem = (r: any): IpdBillItem => ({
  id: r.id,
  admissionId: r.admission_id,
  patientId: r.patient_id,
  category: r.category,
  description: r.description,
  sourceModule: r.source_module,
  sourceRefTable: r.source_ref_table,
  sourceRefId: r.source_ref_id,
  quantity: num(r.quantity),
  unitPrice: num(r.unit_price),
  discount: num(r.discount),
  taxRate: num(r.tax_rate),
  taxAmount: num(r.tax_amount),
  total: num(r.total),
  isCustom: !!r.is_custom,
  note: r.note,
  occurredAt: r.occurred_at,
  cancelledAt: r.cancelled_at,
  createdByName: r.created_by_name,
});

const mapPayment = (r: any): IpdBillPayment => ({
  id: r.id,
  kind: r.kind,
  amount: num(r.amount),
  paymentMode: r.payment_mode,
  referenceNo: r.reference_no,
  notes: r.notes,
  paidAt: r.paid_at,
  receivedByName: r.received_by_name,
  allocationCategory: r.allocation_category ?? null,
  sourceModule: r.source_module ?? null,
  sourceRefTable: r.source_ref_table ?? null,
  sourceRefId: r.source_ref_id ?? null,
});

/** Snapshot payload sent to `ipd_bill_sync_charges`. */
export interface ChargeSnapshot {
  category: BillCategory | string;
  description: string;
  source_module: string;
  source_ref_table: string;
  source_ref_id: string;
  quantity: number;
  unit_price: number;
  discount?: number;
  total: number;
  occurred_at?: string;
}

export interface SettlementSnapshot {
  amount: number;
  mode: string;
  reference_no: string;
  notes?: string;
  paid_at?: string;
  /** Charge category the money settles. Omit only for true on-account advances. */
  category?: BillCategory | string;
  source_module?: string;
  source_ref_table?: string;
  source_ref_id?: string;
}

export interface AdmissionBillRef {
  id: string;
  patientId?: string;
  patientName: string;
  registrationNumber: string;
  admissionDate: string;
  dischargeDate?: string | null;
  wardName?: string;
  bedNumber?: string;
}

const dayList = (fromIso: string, toIso: string): string[] => {
  const out: string[] = [];
  const start = new Date(fromIso);
  const end = new Date(toIso);
  const cur = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  while (cur <= last && out.length < 400) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out.length ? out : [start.toISOString().slice(0, 10)];
};

/** Charge sources that can be loaded (and retried) independently. */
export const CHARGE_SOURCES = ["Ward", "Consultation", "Services", "Pharmacy", "Diagnostics", "Procedures", "Nursing", "Other Services", "Day Care"] as const;
export type ChargeSource = (typeof CHARGE_SOURCES)[number];

/**
 * Source record types each charge source re-reads. Used to reconcile the ledger:
 * an imported charge whose source record is no longer returned by a refreshed
 * source is retired (cancelled with a reason), never silently left behind.
 * A partial refresh only ever touches its own record types.
 */
export const SOURCE_REF_TABLES: Record<ChargeSource, string[]> = {
  Ward: ["beds"],
  Consultation: ["appointments"],
  Services: ["billing_master_daily", "doctor_visit_notes"],
  Pharmacy: ["pharmacy_order_items", "pharmacy_orders"],
  Diagnostics: ["lab_orders"],
  Procedures: ["surgical_cases"],
  Nursing: [],
  "Other Services": ["medicine_entries", "diagnostic_entries", "surgical_entries"],
  "Day Care": ["daycare_bills"],
};

/** Flattens the source list of a (possibly partial) refresh into record types. */
export const refTablesFor = (only?: readonly ChargeSource[]): string[] =>
  Array.from(new Set((only || CHARGE_SOURCES).flatMap((s) => SOURCE_REF_TABLES[s] || [])));

export interface CollectResult {
  charges: ChargeSnapshot[];
  settlements: SettlementSnapshot[];
  /** Sources that failed — the rest of the bill still loads. */
  errors: Partial<Record<ChargeSource, string>>;
  /**
   * Sources that were read successfully this run. Only these may be reconciled
   * (retired / re-settled) — a source that failed or could not be priced must
   * never retire the charges and payments it previously imported.
   */
  loaded: ChargeSource[];
}


const errMsg = (e: any) => e?.message || "Could not be loaded";

/**
 * Reads every module that can generate an IPD charge and turns it into
 * transaction snapshots. Already-collected amounts (Pharmacy / Diagnostics /
 * Day Care counters) come back as settlements so the patient is never asked to
 * pay the same money twice.
 *
 * Every source is loaded independently: a failing module never blocks the rest
 * of the bill, it is reported back in `errors` so the UI can offer a retry.
 */
export async function collectSourceCharges(
  adm: AdmissionBillRef,
  opts: { wardChargePerDay: number; only?: readonly ChargeSource[] },
): Promise<CollectResult> {
  const from = adm.admissionDate;
  const to = adm.dischargeDate || new Date().toISOString();
  const fromDay = from.slice(0, 10);
  const toDay = to.slice(0, 10);

  const charges: ChargeSnapshot[] = [];
  const settlements: SettlementSnapshot[] = [];
  const errors: Partial<Record<ChargeSource, string>> = {};
  const loadedSet = new Set<ChargeSource>();
  /** Sources read fine but with nothing to price — they must stay out of `loaded` so
   *  reconciliation never retires the charges they previously imported. */
  const notPriced = new Set<ChargeSource>();
  const wants = (s: ChargeSource) => !opts.only || opts.only.includes(s);

  const guard = async (source: ChargeSource, fn: () => Promise<void>) => {
    if (!wants(source)) return;
    try {
      await fn();
      if (!notPriced.has(source)) loadedSet.add(source);
    } catch (e: any) {
      errors[source] = errMsg(e);
    }
  };

  const rows = async (q: any) => {
    const { data, error } = await q;
    if (error) throw error;
    return (data || []) as any[];
  };

  // Central tariff (Billing Master). It only says HOW MUCH — never what happened.
  let tariff: BillingMasterItem[] = [];
  let tariffError: string | null = null;
  try {
    tariff = await billingMasterService.list({ activeOnly: true });
  } catch (e: any) {
    tariff = [];
    tariffError = errMsg(e);
  }
  const bedTariff = findTariff(tariff, { code: TARIFF_CODES.bed, name: "Bed" });
  const bedRate = bedTariff && bedTariff.defaultRate > 0 ? bedTariff.defaultRate : num(opts.wardChargePerDay);

  await Promise.all([
    // ── Ward / bed: one snapshot per day at the rate in force ──
    guard("Ward", async () => {
      if (tariffError) {
        // Tariff unavailable: treat as "not loaded" so existing bed charges survive.
        throw new Error(tariffError);
      }
      if (num(bedRate) <= 0) {
        // Ward has no daily bed rate configured: skip ward charges, but keep the
        // source out of `loaded` so existing bed charges are never retired.
        notPriced.add("Ward");
        return;
      }
      for (const d of dayList(from, to)) {
        charges.push({
          category: "Ward / Bed Charges",
          description: `${adm.wardName || "Ward"}${adm.bedNumber ? ` — Bed ${adm.bedNumber}` : ""} (${d.split("-").reverse().join("/")})`,
          source_module: "IPD",
          source_ref_table: "beds",
          source_ref_id: `${adm.id}:${d}`,
          quantity: 1,
          unit_price: num(bedRate),
          total: num(bedRate),
          occurred_at: `${d}T00:00:00Z`,
        });
      }
    }),


    // ── Configured hospital services ──
    // PER_DAY services flagged "auto charge daily" (nursing, RMO, diet, monitoring)
    // are generated per day of stay. PER_VISIT doctor visits are generated only
    // for visits that were actually recorded.
    guard("Services", async () => {
      // Tariff unavailable → the source did not load; never reconcile from it.
      if (tariffError) throw new Error(tariffError);

      const dailyServices = tariff.filter(
        (t) =>
          t.autoDaily &&
          t.billingUnit === "PER_DAY" &&
          t.defaultRate > 0 &&
          isInForce(t) &&
          t.code?.toUpperCase() !== TARIFF_CODES.bed &&
          t.id !== bedTariff?.id,
      );
      for (const svc of dailyServices) {
        for (const d of dayList(from, to)) {
          if (svc.effectiveFrom && d < svc.effectiveFrom) continue;
          if (svc.effectiveTo && d > svc.effectiveTo) continue;
          charges.push({
            category: svc.category,
            description: `${svc.name} (${d.split("-").reverse().join("/")})`,
            source_module: "BILLING",
            source_ref_table: "billing_master_daily",
            source_ref_id: `${adm.id}:${svc.id}:${d}`,
            quantity: 1,
            unit_price: svc.defaultRate,
            total: svc.defaultRate,
            occurred_at: `${d}T00:00:00Z`,
          });
        }
      }

      const visitTariff = findTariff(tariff, { code: TARIFF_CODES.doctorVisit, name: "Doctor Visit" });
      if (!visitTariff || visitTariff.defaultRate <= 0) return;
      const visits = await rows(
        supabase
          .from("doctor_visit_notes")
          .select("id,doctor,visit_date,created_at")
          .eq("admission_id", adm.id),
      );
      for (const v of visits) {
        charges.push({
          category: visitTariff.category || "Doctor / Consultation Charges",
          description: `${visitTariff.name}${v.doctor ? ` — ${v.doctor}` : ""}`,
          source_module: "IPD",
          source_ref_table: "doctor_visit_notes",
          source_ref_id: v.id,
          quantity: 1,
          unit_price: visitTariff.defaultRate,
          total: visitTariff.defaultRate,
          occurred_at: v.created_at || (v.visit_date ? `${v.visit_date}T00:00:00Z` : undefined),
        });
      }
    }),

    // ── Consultations ──
    guard("Consultation", async () => {
      const appts = await rows(
        supabase
          .from("appointments")
          .select("id,doctor_name,consultation_fee,payment_status,appointment_date,opd_type,status")
          .eq("registration_number", adm.registrationNumber)
          .gte("appointment_date", fromDay)
          .lte("appointment_date", toDay),
      );
      for (const a of appts) {
        if (num(a.consultation_fee) <= 0) continue;
        if (String(a.status || "").toLowerCase().includes("cancel")) continue;
        charges.push({
          category: "Doctor / Consultation Charges",
          description: `Consultation — ${a.doctor_name || "Doctor"}${a.opd_type ? ` (${a.opd_type})` : ""}`,
          source_module: "OPD",
          source_ref_table: "appointments",
          source_ref_id: a.id,
          quantity: 1,
          unit_price: num(a.consultation_fee),
          total: num(a.consultation_fee),
          occurred_at: a.appointment_date,
        });
        if (String(a.payment_status || "").toLowerCase() === "paid") {
          settlements.push({
            amount: num(a.consultation_fee),
            mode: "Collected at OPD",
            reference_no: `appointment:${a.id}`,
            category: "Doctor / Consultation Charges",
            source_module: "OPD",
            source_ref_table: "appointments",
            source_ref_id: a.id,
            notes: "Consultation fee already collected in OPD",
            paid_at: a.appointment_date,
          });
        }
      }
    }),

    // ── Medicines (itemised from the pharmacy order) ──
    guard("Pharmacy", async () => {
      const rxOrders = await rows(
        supabase.from("prescription_orders").select("id,pharmacy_order_id,status,prescribed_at").eq("admission_id", adm.id),
      );
      const poIds = rxOrders.map((o) => o.pharmacy_order_id).filter(Boolean);
      if (!poIds.length) return;
      const [pharmacyOrders, poItems] = await Promise.all([
        rows(supabase.from("pharmacy_orders").select("id,net_amount,discount,amount_paid,payment_status,payment_mode,issue_date,invoice_no,status").in("id", poIds)),
        rows(supabase.from("pharmacy_order_items").select("id,order_id,medicine_name,quantity,mrp,discount,amount").in("order_id", poIds)),
      ]);
      for (const it of poItems) {
        const amount = num(it.amount);
        if (amount <= 0) continue;
        charges.push({
          category: "Medicines",
          description: it.medicine_name,
          source_module: "Pharmacy",
          source_ref_table: "pharmacy_order_items",
          source_ref_id: it.id,
          quantity: num(it.quantity) || 1,
          unit_price: num(it.mrp),
          discount: num(it.discount),
          total: amount,
        });
      }
      for (const po of pharmacyOrders) {
        const hasItems = poItems.some((i) => i.order_id === po.id);
        if (!hasItems && num(po.net_amount) > 0) {
          charges.push({
            category: "Medicines",
            description: `Pharmacy bill ${po.invoice_no || ""}`.trim(),
            source_module: "Pharmacy",
            source_ref_table: "pharmacy_orders",
            source_ref_id: po.id,
            quantity: 1,
            unit_price: num(po.net_amount),
            total: num(po.net_amount),
            occurred_at: po.issue_date,
          });
        }
        if (num(po.amount_paid) > 0) {
          settlements.push({
            amount: num(po.amount_paid),
            mode: `Collected at Pharmacy${po.payment_mode ? ` (${po.payment_mode})` : ""}`,
            reference_no: `pharmacy_order:${po.id}`,
            category: "Medicines",
            source_module: "Pharmacy",
            source_ref_table: "pharmacy_orders",
            source_ref_id: po.id,
            notes: `Pharmacy invoice ${po.invoice_no || po.id.slice(0, 8)}`,
            paid_at: po.issue_date,
          });
        }
      }
    }),

    // ── Diagnostics ──
    guard("Diagnostics", async () => {
      const labs = await rows(
        supabase
          .from("lab_orders")
          .select("id,test_name,category,price,status,payment_status,cancelled_at,created_at")
          .eq("ipd_admission_id", adm.id),
      );
      for (const l of labs.filter((x) => !x.cancelled_at)) {
        if (num(l.price) <= 0) continue;
        charges.push({
          category: "Diagnostics / Laboratory",
          description: `${l.test_name}${l.category ? ` (${l.category})` : ""}`,
          source_module: "Diagnostics",
          source_ref_table: "lab_orders",
          source_ref_id: l.id,
          quantity: 1,
          unit_price: num(l.price),
          total: num(l.price),
          occurred_at: l.created_at,
        });
        if (String(l.payment_status || "").toLowerCase() === "paid") {
          settlements.push({
            amount: num(l.price),
            mode: "Collected at Diagnostics",
            reference_no: `lab_order:${l.id}`,
            category: "Diagnostics / Laboratory",
            source_module: "Diagnostics",
            source_ref_table: "lab_orders",
            source_ref_id: l.id,
            notes: `Lab test ${l.test_name}`,
            paid_at: l.created_at,
          });
        }
      }
    }),

    // ── Procedures / surgery ──
    guard("Procedures", async () => {
      const cases = await rows(
        supabase
          .from("surgical_cases")
          .select("id,procedure_name,actual_procedure,estimated_cost,status,planned_at,start_time")
          .eq("admission_id", adm.id),
      );
      for (const c of cases) {
        if (String(c.status || "").toLowerCase() === "cancelled" || num(c.estimated_cost) <= 0) continue;
        charges.push({
          category: "Surgical / Procedure Charges",
          description: c.actual_procedure || c.procedure_name,
          source_module: "Procedures",
          source_ref_table: "surgical_cases",
          source_ref_id: c.id,
          quantity: 1,
          unit_price: num(c.estimated_cost),
          total: num(c.estimated_cost),
          occurred_at: c.start_time || c.planned_at,
        });
      }
    }),

    // ── Legacy IPD procedure entries with their own immutable transaction ID ──
    guard("Other Services", async () => {
      const [medicines, diagnostics, procedures] = await Promise.all([
        rows(
          supabase
            .from("medicine_entries")
            .select("id,medicine_name,quantity,unit_price,total,entry_date,created_at")
            .eq("admission_id", adm.id),
        ),
        rows(
          supabase
            .from("diagnostic_entries")
            .select("id,test_name,cost,entry_date,created_at")
            .eq("admission_id", adm.id),
        ),
        rows(
          supabase
            .from("surgical_entries")
            .select("id,procedure_name,cost,entry_date,created_at")
            .eq("admission_id", adm.id),
        ),
      ]);

      for (const entry of medicines) {
        if (num(entry.total) <= 0) continue;
        charges.push({
          category: "Medicines",
          description: entry.medicine_name,
          source_module: "IPD",
          source_ref_table: "medicine_entries",
          source_ref_id: entry.id,
          quantity: num(entry.quantity) || 1,
          unit_price: num(entry.unit_price),
          total: num(entry.total),
          occurred_at: entry.created_at || entry.entry_date,
        });
      }

      for (const entry of diagnostics) {
        if (num(entry.cost) <= 0) continue;
        charges.push({
          category: "Diagnostics / Laboratory",
          description: entry.test_name,
          source_module: "IPD",
          source_ref_table: "diagnostic_entries",
          source_ref_id: entry.id,
          quantity: 1,
          unit_price: num(entry.cost),
          total: num(entry.cost),
          occurred_at: entry.created_at || entry.entry_date,
        });
      }

      for (const entry of procedures) {
        if (num(entry.cost) <= 0) continue;
        charges.push({
          category: "Surgical / Procedure Charges",
          description: entry.procedure_name,
          source_module: "IPD",
          source_ref_table: "surgical_entries",
          source_ref_id: entry.id,
          quantity: 1,
          unit_price: num(entry.cost),
          total: num(entry.cost),
          occurred_at: entry.created_at || entry.entry_date,
        });
      }
    }),

    // Nurse notes currently contain clinical observations only and no charge
    // amount or service transaction. They are intentionally not converted into
    // financial rows until a priced nursing-service source exists.
    guard("Nursing", async () => undefined),

    // ── Day care performed during the stay ──
    guard("Day Care", async () => {
      if (!adm.patientId) return;
      const sessions = await rows(
        supabase
          .from("daycare_sessions")
          .select("id,session_date")
          .eq("patient_id", adm.patientId)
          .gte("session_date", fromDay)
          .lte("session_date", toDay),
      );
      const dcIds = sessions.map((s) => s.id);
      if (!dcIds.length) return;
      const bills = await rows(
        supabase.from("daycare_bills").select("id,session_id,grand_total,amount_paid,payment_status,created_at").in("session_id", dcIds),
      );
      for (const b of bills) {
        if (num(b.grand_total) <= 0) continue;
        charges.push({
          category: "Other Charges",
          description: "Day Care services",
          source_module: "Day Care",
          source_ref_table: "daycare_bills",
          source_ref_id: b.id,
          quantity: 1,
          unit_price: num(b.grand_total),
          total: num(b.grand_total),
          occurred_at: b.created_at,
        });
        if (num(b.amount_paid) > 0) {
          settlements.push({
            amount: num(b.amount_paid),
            mode: "Collected at Day Care",
            reference_no: `daycare_bill:${b.id}`,
            category: "Other Charges",
            source_module: "Day Care",
            source_ref_table: "daycare_bills",
            source_ref_id: b.id,
            paid_at: b.created_at,
          });
        }
      }
    }),
  ]);

  return { charges, settlements, errors, loaded: Array.from(loadedSet) };
}


const rpc = async (fn: string, args: Record<string, any>) => {
  const { data, error } = await supabase.rpc(fn as any, args);
  if (error) throw error;
  const res = data as any;
  if (res && res.success === false) throw new Error(res.error || "Operation failed");
  return res;
};

export const ipdBillingService = {
  /** Returns the running bill (creating it on first use) with items, payments and audit trail. */
  /**
   * Lightweight billing status for an admission — never creates a bill.
   * Used by list/detail screens to label the Bill button.
   */
  async statusForAdmission(admissionId: string): Promise<{ billNo: string | null; status: string; finalized: boolean } | null> {
    const { data, error } = await (supabase.from("ipd_bills" as any) as any)
      .select("bill_no,status,finalized_at").eq("admission_id", admissionId).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return { billNo: data.bill_no ?? null, status: data.status as string, finalized: !!data.finalized_at };
  },

  async load(admissionId: string): Promise<IpdBillBundle> {
    const created = await rpc("ipd_bill_get_or_create", { _admission_id: admissionId });
    const billId = created.bill_id as string;
    const [billRes, itemsRes, payRes, auditRes] = await Promise.all([
      (supabase.from("ipd_bills" as any) as any).select("*").eq("id", billId).single(),
      (supabase.from("ipd_bill_items" as any) as any).select("*").eq("bill_id", billId).order("occurred_at", { ascending: true }),
      (supabase.from("ipd_bill_payments" as any) as any).select("*").eq("bill_id", billId).order("paid_at", { ascending: true }),
      (supabase.from("ipd_bill_audit" as any) as any).select("*").eq("bill_id", billId).order("created_at", { ascending: false }).limit(80),
    ]);
    for (const result of [billRes, itemsRes, payRes, auditRes]) if (result.error) throw result.error;
    if (!billRes.data) throw new Error("The current admission bill could not be loaded");
    return {
      bill: mapBill(billRes.data),
      items: ((itemsRes.data || []) as any[]).map(mapItem),
      payments: ((payRes.data || []) as any[]).map(mapPayment),
      audit: ((auditRes.data || []) as any[]).map((r) => ({
        id: r.id, action: r.action, details: r.details, actorName: r.actor_name, createdAt: r.created_at,
      })),
    };
  },

  /**
   * Reconciles collected snapshots into the ledger: new charges are added,
   * amounts already collected at other counters are kept in step with their
   * source transaction, and charges whose source was cancelled are retired.
   * `only` scopes the reconciliation to the sources that were refreshed.
   */
  async syncCharges(
    billId: string,
    charges: ChargeSnapshot[],
    settlements: SettlementSnapshot[],
    only?: readonly ChargeSource[],
  ) {
    return rpc("ipd_bill_sync_charges", {
      _bill_id: billId, _items: charges, _settlements: settlements, _sources: refTablesFor(only),
    });
  },

  async addCustomCharge(billId: string, v: { category: string; description: string; quantity: number; unitPrice: number; note?: string }) {
    return rpc("ipd_bill_add_custom_item", {
      _bill_id: billId, _category: v.category, _description: v.description,
      _quantity: v.quantity, _unit_price: v.unitPrice, _note: v.note || null,
    });
  },

  /** Adds a service configured in the Billing Master, snapshotting its name and rate. */
  async addServiceCharge(billId: string, v: { masterId: string; quantity: number; serviceDate?: string; note?: string }) {
    return rpc("ipd_bill_add_service_item", {
      _bill_id: billId, _master_id: v.masterId, _quantity: v.quantity,
      _service_date: v.serviceDate || new Date().toISOString(), _note: v.note || null,
    });
  },



  async removeCharge(itemId: string, reason: string) {
    return rpc("ipd_bill_remove_item", { _item_id: itemId, _reason: reason });
  },

  async setDiscount(billId: string, v: { type: "percent" | "amount"; value: number; reason: string; approvedBy?: string }) {
    return rpc("ipd_bill_set_discount", {
      _bill_id: billId, _type: v.type, _value: v.value, _reason: v.reason, _approved_by: v.approvedBy || null,
    });
  },

  /** One receipt can carry several tenders (Cash + UPI + Card), each optionally
   *  tagged with the charge category it settles. */
  async addPayment(
    billId: string,
    kind: "advance" | "payment",
    splits: { mode: string; amount: number; reference_no?: string; notes?: string; category?: string }[],
    allowExcess = false,
    idempotencyKey: string = crypto.randomUUID(),
  ) {
    return rpc("ipd_bill_add_payment", { _bill_id: billId, _kind: kind, _splits: splits, _allow_excess: allowExcess, _idempotency_key: idempotencyKey });
  },

  /** Records a refund against the bill. Reason is mandatory and audited. */
  async addRefund(billId: string, v: { amount: number; mode: string; reason: string; referenceNo?: string }) {
    return rpc("ipd_bill_add_refund", {
      _bill_id: billId, _amount: v.amount, _mode: v.mode,
      _reason: v.reason, _reference_no: v.referenceNo || null,
    });
  },

  async setTaxRate(billId: string, taxRate: number) {
    return rpc("ipd_bill_set_tax", { _bill_id: billId, _tax_rate: taxRate });
  },

  /**
   * Generates the final bill. Idempotent — a bill that is already finalised is
   * simply returned (`already_finalized: true`), never duplicated.
   */
  async finalize(billId: string) {
    return rpc("ipd_bill_finalize", { _bill_id: billId }) as Promise<any>;
  },

  /**
   * Controlled adjustment on an already finalised bill. Nothing is deleted or
   * overwritten — a signed adjustment line (positive charge / negative credit)
   * is appended with a mandatory reason and written to the audit trail.
   */
  async postFinalAdjustment(
    billId: string,
    v: { category?: string; description: string; amount: number; reason: string },
  ) {
    return rpc("ipd_bill_post_final_adjustment", {
      _bill_id: billId,
      _category: v.category || "Other Charges",
      _description: v.description,
      _amount: v.amount,
      _reason: v.reason,
    });
  },


  async cancel(billId: string, reason: string) {
    return rpc("ipd_bill_cancel", { _bill_id: billId, _reason: reason });
  },

  /** Server-side category Total / Paid / Due straight from the billing ledger. */
  async categoryBreakdown(billId: string) {
    return rpc("ipd_bill_category_breakdown", { _bill_id: billId });
  },
};

/* ───────────────────────── Category-wise settlement view ─────────────────────────
 * Derived STRICTLY from the ledger: charges come from `ipd_bill_items`, paid
 * amounts come from payments that carry an explicit `allocationCategory`.
 * Money without an allocation stays an advance / on-account amount — it is
 * NEVER distributed proportionally across categories.
 */

export interface CategorySettlement {
  category: string;
  total: number;
  paid: number;
  due: number;
}

export interface BillSettlementView {
  categories: CategorySettlement[];
  /** Paid amounts that carry a category allocation. */
  allocatedPaid: number;
  /** Payments received without a category allocation (kept as advance/on-account). */
  unallocatedPaid: number;
  /** Advance receipts. */
  advance: number;
  totalPaid: number;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function buildSettlementView(bundle: IpdBillBundle): BillSettlementView {
  const totals = new Map<string, CategorySettlement>();
  const row = (c: string) => {
    const existing = totals.get(c);
    if (existing) return existing;
    const fresh = { category: c, total: 0, paid: 0, due: 0 };
    totals.set(c, fresh);
    return fresh;
  };

  for (const it of bundle.items) {
    if (it.cancelledAt) continue;
    row(it.category).total += num(it.total);
  }

  let allocatedPaid = 0;
  let unallocatedPaid = 0;
  let advance = 0;
  for (const p of bundle.payments) {
    const amt = num(p.amount);
    if (p.kind === "advance") advance += amt;
    if (p.allocationCategory) {
      row(p.allocationCategory).paid += amt;
      allocatedPaid += amt;
    } else if (p.kind !== "advance") {
      unallocatedPaid += amt;
    }
  }

  const categories = Array.from(totals.values())
    .map((r) => ({
      category: r.category,
      total: round2(r.total),
      paid: round2(r.paid),
      due: round2(Math.max(r.total - r.paid, 0)),
    }))
    .filter((r) => r.total !== 0 || r.paid !== 0)
    .sort((a, b) => a.category.localeCompare(b.category));

  return {
    categories,
    allocatedPaid: round2(allocatedPaid),
    unallocatedPaid: round2(unallocatedPaid),
    advance: round2(advance),
    totalPaid: round2(allocatedPaid + unallocatedPaid + advance),
  };
}
