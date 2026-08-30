import { supabase } from "@/integrations/supabase/client";
import { istDisplayDate } from "@/lib/datetime";
import { ipdBillingService, collectSourceCharges, buildSettlementView, type IpdBillBundle, type IpdBillPayment } from "./billing";

/**
 * Discharge helpers: pull what already exists in the patient's IPD record and
 * turn it into (a) a draft clinical treatment summary and (b) a read-only
 * financial summary. Nothing here creates or mutates any record.
 */

export interface DischargeAdmissionRef {
  id: string;
  patientId?: string;
  patientName: string;
  registrationNumber: string;
  admissionDate: string;
  dischargeDate?: string | null;
  diagnosis?: string;
  admittingDoctor?: string;
  wardName?: string;
  bedNumber?: string;
}

export interface FinancialLine {
  label: string;
  amount: number;
  paid: number;
  /** amount - paid, floored at zero. */
  due?: number;
  count?: number;
  note?: string;
}

export interface IpdFinancials {
  lines: FinancialLine[];
  gross: number;
  discount: number;
  netPayable: number;
  /** Advance adjusted against the bill. */
  advance: number;
  /** Payments recorded after admission (excluding advance). */
  payments: number;
  /** advance + payments — total money received for this admission. */
  amountPaid: number;
  balance: number;
  status: "PAID" | "PARTIALLY PAID" | "DUE";
  /** Bill number from the IPD billing ledger, when the authoritative bill was read. */
  billNo?: string | null;
  /** True once the bill has been finalised (final bill generated and locked). */
  finalized?: boolean;
  /** Finalisation timestamp, when available. */
  finalizedAt?: string | null;
  /** True when totals are an estimate because the billing ledger could not be read. */
  isEstimate?: boolean;

  /** Money received without a category allocation — stays on account, never spread. */
  unallocatedPaid?: number;
  /** Full payment ledger for the transaction history view. */
  transactions?: IpdBillPayment[];
}


export interface DischargeContext {
  labs: any[];
  rxOrders: any[];
  pharmacyOrders: any[];
  surgicalCases: any[];
  daycareSessions: any[];
  daycareBills: any[];
  appointments: any[];
}

const num = (v: any) => Number(v || 0) || 0;

export async function fetchDischargeContext(adm: DischargeAdmissionRef): Promise<DischargeContext> {
  const from = (adm.admissionDate || "").slice(0, 10);
  const to = (adm.dischargeDate || new Date().toISOString()).slice(0, 10);

  const [labsRes, rxRes, surgRes, dcRes, apptRes] = await Promise.all([
    supabase
      .from("lab_orders")
      .select("id,test_name,category,price,status,payment_status,completed_at,report_file_url,report_notes,cancelled_at")
      .eq("ipd_admission_id", adm.id),
    supabase
      .from("prescription_orders")
      .select("id,status,pharmacy_order_id,prescribed_at,prescription_order_items(medicine_name,dosage,frequency,duration,quantity,quantity_dispensed,status)")
      .eq("admission_id", adm.id),
    supabase
      .from("surgical_cases")
      .select("id,procedure_name,actual_procedure,primary_surgeon,status,estimated_cost,start_time,planned_at,post_op_diagnosis")
      .eq("admission_id", adm.id),
    adm.patientId
      ? supabase
          .from("daycare_sessions")
          .select("id,session_date,diagnosis,status")
          .eq("patient_id", adm.patientId)
          .gte("session_date", from)
          .lte("session_date", to)
      : Promise.resolve({ data: [] } as any),
    supabase
      .from("appointments")
      .select("id,doctor_name,consultation_fee,payment_status,appointment_date,opd_type")
      .eq("registration_number", adm.registrationNumber)
      .gte("appointment_date", from)
      .lte("appointment_date", to),
  ]);

  const rxOrders = (rxRes as any).data || [];
  const pharmacyOrderIds = rxOrders.map((o: any) => o.pharmacy_order_id).filter(Boolean);
  const daycareSessions = (dcRes as any).data || [];
  const dcSessionIds = daycareSessions.map((s: any) => s.id);

  const [poRes, dcBillRes] = await Promise.all([
    pharmacyOrderIds.length
      ? supabase.from("pharmacy_orders").select("id,net_amount,discount,amount_paid,payment_status,status").in("id", pharmacyOrderIds)
      : Promise.resolve({ data: [] } as any),
    dcSessionIds.length
      ? supabase.from("daycare_bills").select("id,session_id,grand_total,discount,amount_paid,payment_status").in("session_id", dcSessionIds)
      : Promise.resolve({ data: [] } as any),
  ]);

  return {
    labs: (labsRes as any).data || [],
    rxOrders,
    pharmacyOrders: (poRes as any).data || [],
    surgicalCases: (surgRes as any).data || [],
    daycareSessions,
    daycareBills: (dcBillRes as any).data || [],
    appointments: (apptRes as any).data || [],
  };
}

export interface LegacyEntries {
  medicines: { medicineName?: string; total?: number }[];
  surgicals: { procedureName?: string; cost?: number }[];
  diagnostics: { testName?: string; cost?: number; result?: string }[];
}

export function computeFinancials(
  ctx: DischargeContext,
  opts: { days: number; wardChargePerDay: number; wardName?: string; legacy?: LegacyEntries },
): IpdFinancials {
  const legacy = opts.legacy || { medicines: [], surgicals: [], diagnostics: [] };

  const bedAmount = opts.days * num(opts.wardChargePerDay);

  const consultAmount = ctx.appointments.reduce((s, a) => s + num(a.consultation_fee), 0);
  const consultPaid = ctx.appointments
    .filter((a) => String(a.payment_status || "").toLowerCase() === "paid")
    .reduce((s, a) => s + num(a.consultation_fee), 0);

  const pharmacyGross = ctx.pharmacyOrders.reduce((s, p) => s + num(p.net_amount), 0);
  const pharmacyDiscount = ctx.pharmacyOrders.reduce((s, p) => s + num(p.discount), 0);
  const pharmacyPaid = ctx.pharmacyOrders.reduce((s, p) => s + num(p.amount_paid), 0);
  const medAmount = pharmacyGross + legacy.medicines.reduce((s, m) => s + num(m.total), 0);

  const activeLabs = ctx.labs.filter((l) => !l.cancelled_at);
  const labAmount = activeLabs.reduce((s, l) => s + num(l.price), 0) + legacy.diagnostics.reduce((s, d) => s + num(d.cost), 0);
  const labPaid = activeLabs
    .filter((l) => String(l.payment_status || "").toLowerCase() === "paid")
    .reduce((s, l) => s + num(l.price), 0);

  const surgAmount =
    ctx.surgicalCases.filter((c) => String(c.status || "").toLowerCase() !== "cancelled").reduce((s, c) => s + num(c.estimated_cost), 0) +
    legacy.surgicals.reduce((s, c) => s + num(c.cost), 0);

  const dcAmount = ctx.daycareBills.reduce((s, b) => s + num(b.grand_total), 0);
  const dcDiscount = ctx.daycareBills.reduce((s, b) => s + num(b.discount), 0);
  const dcPaid = ctx.daycareBills.reduce((s, b) => s + num(b.amount_paid), 0);

  const lines: FinancialLine[] = [
    { label: `Bed / Room Charges${opts.wardName ? ` — ${opts.wardName}` : ""}`, amount: bedAmount, paid: 0, count: opts.days, note: `${opts.days} day(s)` },
    { label: "Doctor / Consultation Charges", amount: consultAmount, paid: consultPaid, count: ctx.appointments.length },
    { label: "Medicines (Pharmacy)", amount: medAmount, paid: pharmacyPaid, count: ctx.pharmacyOrders.length + legacy.medicines.length },
    { label: "Diagnostics / Laboratory", amount: labAmount, paid: labPaid, count: activeLabs.length + legacy.diagnostics.length },
    { label: "Procedures / Surgery", amount: surgAmount, paid: 0, count: ctx.surgicalCases.length + legacy.surgicals.length },
    { label: "Day Care", amount: dcAmount, paid: dcPaid, count: ctx.daycareBills.length },
  ].filter((l) => l.amount > 0 || l.label.startsWith("Bed"));

  const gross = lines.reduce((s, l) => s + l.amount, 0);
  const discount = pharmacyDiscount + dcDiscount;
  const netPayable = Math.max(0, gross - discount);
  const amountPaid = lines.reduce((s, l) => s + l.paid, 0);
  const balance = Math.max(0, netPayable - amountPaid);
  const status: IpdFinancials["status"] = balance <= 0 && netPayable > 0 ? "PAID" : amountPaid > 0 ? "PARTIALLY PAID" : "DUE";

  return { lines, gross, discount, netPayable, advance: 0, payments: amountPaid, amountPaid, balance, status, isEstimate: true };

}

export interface SummarySources {
  admission: DischargeAdmissionRef;
  doctorNotes: { date?: string; doctor?: string; notes?: string; instructions?: string }[];
  nurseNotes: any[];
  transfers: { fromWard?: string; fromBed?: string; toWard?: string; toBed?: string; transferDate?: string; reason?: string }[];
  ctx: DischargeContext;
  legacy?: LegacyEntries;
}

const clean = (s?: string) => String(s || "").replace(/^[^\n:]+:\s*$/gm, "").replace(/\n{2,}/g, "\n").trim();

/**
 * Deterministic clinical draft built only from records that exist for this
 * admission. Nothing is inferred or invented — empty sources are omitted.
 */
export function buildTreatmentSummary(src: SummarySources): string {
  const { admission: a, ctx } = src;
  const legacy = src.legacy || { medicines: [], surgicals: [], diagnostics: [] };
  const out: string[] = [];

  const admDate = a.admissionDate ? istDisplayDate(a.admissionDate) : "";
  out.push(
    `${a.patientName} was admitted on ${admDate || "—"} under ${a.admittingDoctor || "the treating doctor"}` +
      (a.wardName ? ` in ${a.wardName}${a.bedNumber ? ` / Bed ${a.bedNumber}` : ""}` : "") +
      (a.diagnosis ? ` with ${a.diagnosis}.` : "."),
  );

  const doctorNotes = src.doctorNotes.filter((n) => clean(n.notes));
  if (doctorNotes.length) {
    out.push("");
    out.push(`COURSE IN HOSPITAL (${doctorNotes.length} doctor note${doctorNotes.length > 1 ? "s" : ""}):`);
    doctorNotes
      .slice()
      .reverse()
      .slice(-6)
      .forEach((n) => {
        const first = clean(n.notes).split("\n").slice(0, 3).join(" ");
        out.push(`• ${n.date ? istDisplayDate(n.date) : ""}${n.doctor ? ` — ${n.doctor}` : ""}: ${first}`);
      });
  }

  const nn = src.nurseNotes || [];
  if (nn.length) {
    const last = nn[0] || {};
    const vitals = [
      last.bp && `BP ${last.bp}`,
      last.pulse && `Pulse ${last.pulse}`,
      last.temp && `Temp ${last.temp}`,
      last.spo2 && `SpO2 ${last.spo2}`,
    ]
      .filter(Boolean)
      .join(", ");
    out.push("");
    out.push(`NURSING OBSERVATIONS: ${nn.length} nursing note(s) recorded${vitals ? `. Latest vitals — ${vitals}` : ""}.`);
  }

  const rxItems = ctx.rxOrders.flatMap((o: any) => o.prescription_order_items || []);
  const medNames = Array.from(new Set([...rxItems.map((i: any) => i.medicine_name), ...legacy.medicines.map((m) => m.medicineName)].filter(Boolean)));
  if (medNames.length) {
    out.push("");
    out.push("TREATMENT GIVEN:");
    medNames.slice(0, 20).forEach((n) => out.push(`• ${n}`));
  }

  const labs = ctx.labs.filter((l) => !l.cancelled_at);
  if (labs.length || legacy.diagnostics.length) {
    out.push("");
    out.push("INVESTIGATIONS:");
    labs.forEach((l) => out.push(`• ${l.test_name} — ${l.status}${l.completed_at ? ` (reported ${istDisplayDate(l.completed_at)})` : ""}`));
    legacy.diagnostics.forEach((d) => out.push(`• ${d.testName}${d.result ? ` — ${d.result}` : ""}`));
  }

  const surg = ctx.surgicalCases.filter((c) => String(c.status || "").toLowerCase() !== "cancelled");
  if (surg.length || legacy.surgicals.length) {
    out.push("");
    out.push("PROCEDURES / SURGERY:");
    surg.forEach((c) =>
      out.push(
        `• ${c.actual_procedure || c.procedure_name}${c.primary_surgeon ? ` — ${c.primary_surgeon}` : ""}${c.start_time ? ` (${istDisplayDate(c.start_time)})` : ""}${c.status ? ` [${c.status}]` : ""}`,
      ),
    );
    legacy.surgicals.forEach((s) => out.push(`• ${s.procedureName}`));
  }

  if (ctx.daycareSessions.length) {
    out.push("");
    out.push("DAY CARE:");
    ctx.daycareSessions.forEach((s: any) => out.push(`• ${istDisplayDate(s.session_date)}${s.diagnosis ? ` — ${s.diagnosis}` : ""} [${s.status}]`));
  }

  const transfers = src.transfers || [];
  if (transfers.length) {
    out.push("");
    out.push("WARD / BED TRANSFERS:");
    transfers.forEach((t) =>
      out.push(`• ${t.transferDate ? istDisplayDate(t.transferDate) : ""} ${t.fromWard}/${t.fromBed} → ${t.toWard}/${t.toBed}${t.reason ? ` — ${t.reason}` : ""}`),
    );
  }

  const lastNote = doctorNotes[0];
  if (lastNote) {
    out.push("");
    out.push(`PROGRESS / RESPONSE: ${clean(lastNote.notes).split("\n").slice(0, 2).join(" ")}`);
  }

  return out.join("\n").trim();
}

/* ───────────────────────── Authoritative bill financials ─────────────────────────
 * Discharge and IPD Billing must always show the same numbers. Both now read the
 * SAME source of truth: the running `ipd_bills` record (items + payments).
 * `computeFinancials` above stays as a fallback for the rare case where the bill
 * cannot be loaded/synced (offline, permission error) so Discharge never blanks.
 */

/** Maps a loaded bill bundle into the shared discharge financial shape. */
export function financialsFromBill(bundle: IpdBillBundle): IpdFinancials {
  const view = buildSettlementView(bundle);
  const lines: FinancialLine[] = view.categories.map((c) => ({
    label: c.category,
    amount: c.total,
    paid: c.paid,
    due: c.due,
    count: bundle.items.filter((i) => !i.cancelledAt && i.category === c.category).length,
  }));

  const b = bundle.bill;
  const gross = num(b.grossTotal) || lines.reduce((s, l) => s + l.amount, 0);
  const discount = num(b.discountAmount);
  const netPayable = num(b.netTotal) || Math.max(0, gross - discount + num(b.taxAmount));
  const advance = num(b.advanceTotal);
  const payments = num(b.paidTotal);
  const amountPaid = payments + advance;
  const balance = Math.max(0, num(b.balanceDue) || netPayable - amountPaid);
  const status: IpdFinancials["status"] =
    balance <= 0 && netPayable > 0 ? "PAID" : amountPaid > 0 ? "PARTIALLY PAID" : "DUE";

  return {
    lines, gross, discount, netPayable, advance, payments, amountPaid, balance, status,
    billNo: b.billNo, isEstimate: false,
    finalized: !!b.finalizedAt, finalizedAt: b.finalizedAt,

    unallocatedPaid: view.unallocatedPaid,
    transactions: bundle.payments,
  };
}

/**
 * Loads the authoritative IPD bill for an admission, refreshing charges from
 * every source module first, and returns it in the discharge financial shape.
 * Returns `null` when the bill is unavailable so the caller can fall back.
 */
export async function loadBillFinancials(
  adm: DischargeAdmissionRef,
  opts: { wardChargePerDay: number },
): Promise<IpdFinancials | null> {
  try {
    const bundle = await ipdBillingService.load(adm.id);
    if (bundle.bill.status !== "CANCELLED" && !bundle.bill.finalizedAt) {
      const { charges, settlements, loaded } = await collectSourceCharges(
        {
          id: adm.id,
          patientId: adm.patientId,
          patientName: adm.patientName,
          registrationNumber: adm.registrationNumber,
          admissionDate: adm.admissionDate,
          dischargeDate: adm.dischargeDate,
          wardName: adm.wardName,
          bedNumber: adm.bedNumber,
        },
        { wardChargePerDay: opts.wardChargePerDay },
      );
      // Reconcile only the sources that loaded: retires charges whose source
      // transaction was cancelled and re-syncs money collected at another
      // counter, without letting a failed source wipe its existing entries.
      await ipdBillingService.syncCharges(bundle.bill.id, charges, settlements, loaded);

      return financialsFromBill(await ipdBillingService.load(adm.id));
    }
    return financialsFromBill(bundle);
  } catch {
    return null;
  }
}
