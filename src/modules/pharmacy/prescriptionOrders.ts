import { supabase } from "@/integrations/supabase/client";
import { requestIdentity, clearRequestIdentity } from './safety';

export type PrescriptionOrderStatus =
  | "Pending"
  | "Accepted"
  | "Partially Dispensed"
  | "Dispensed"
  | "Completed"
  | "Cancelled";
export type PrescriptionOrderItemStatus = "Pending" | "Cancelled";

/** Where the order came from — drives which pharmacy screen it belongs to. */
export type PrescriptionOrderSource = "OPD" | "IPD" | "Day Care";

/** Simplified lifecycle used by the pharmacy screens: Pending → Dispensing → Dispensed → Cancelled. */
export type OrderLifecycle = "Pending" | "Dispensing" | "Dispensed" | "Cancelled";

export const LIFECYCLE_STATUSES: Record<OrderLifecycle, PrescriptionOrderStatus[]> = {
  Pending: ["Pending"],
  Dispensing: ["Accepted", "Partially Dispensed"],
  Dispensed: ["Dispensed", "Completed"],
  Cancelled: ["Cancelled"],
};

export function lifecycleOf(status: PrescriptionOrderStatus): OrderLifecycle {
  if (status === "Cancelled") return "Cancelled";
  if (status === "Dispensed" || status === "Completed") return "Dispensed";
  if (status === "Accepted" || status === "Partially Dispensed") return "Dispensing";
  return "Pending";
}


export interface PrescriptionOrderItem {
  id: string;
  medicineId: string | null;
  medicineName: string;
  dosage: string;
  route: string;
  frequency: string;
  duration: string;
  instructions: string;
  quantity: number;
  quantityDispensed: number;
  /** Per-line status — a single out-of-stock medicine can be cancelled without touching the rest. */
  status: PrescriptionOrderItemStatus;
  cancelReason: string;
  cancelledAt: string | null;
  cancelledByName: string;
}

export interface PrescriptionOrder {
  id: string;
  appointmentId: string | null;
  daycareSessionId: string | null;
  admissionId: string | null;
  wardBed: string;
  source: string;
  patientId: string | null;
  patientName: string;
  registrationNumber: string;
  mobile: string;
  age: number | null;
  gender: string;
  doctorName: string;
  orderedByName: string;
  diagnosis: string;
  status: PrescriptionOrderStatus;
  prescribedAt: string;
  acceptedAt: string | null;
  dispensedAt: string | null;
  completedAt: string | null;
  dispensedByName: string;
  cancelReason: string;
  pharmacyOrderId: string | null;
  items: PrescriptionOrderItem[];
}


/** Per-day dose count derived from the doctor's frequency label. */
const FREQ_PER_DAY: Record<string, number> = {
  "once daily": 1,
  "twice daily": 2,
  "thrice daily": 3,
  "before meals": 3,
  "after meals": 3,
  "at bedtime": 1,
  weekly: 0,
  sos: 0,
};

/** Simple, predictable quantity estimate: doses/day × days (min 1). */
export function estimateQuantity(frequency: string, duration: string): number {
  const perDay = FREQ_PER_DAY[(frequency || "").toLowerCase().trim()] ?? 1;
  const days = parseInt(String(duration || "").replace(/[^0-9]/g, ""), 10);
  if (!perDay || !days || Number.isNaN(days)) return 1;
  return Math.max(1, Math.min(perDay * days, 500));
}

function mapOrder(row: any): PrescriptionOrder {
  return {
    id: row.id,
    appointmentId: row.appointment_id,
    daycareSessionId: row.daycare_session_id ?? null,
    admissionId: row.admission_id ?? null,
    wardBed: row.ward_bed || "",
    source: row.source || (row.daycare_session_id ? "Day Care" : "OPD"),
    patientId: row.patient_id,
    patientName: row.patient_name || "",
    registrationNumber: row.registration_number || "",
    mobile: row.mobile || "",
    age: row.__age ?? null,
    gender: row.__gender || "",
    doctorName: row.doctor_name || "",
    orderedByName: row.ordered_by_name || "",
    diagnosis: row.diagnosis || "",
    status: (row.status || "Pending") as PrescriptionOrderStatus,
    prescribedAt: row.prescribed_at,
    acceptedAt: row.accepted_at || null,
    dispensedAt: row.dispensed_at,
    completedAt: row.completed_at,
    dispensedByName: row.dispensed_by_name || "",
    cancelReason: row.cancel_reason || "",
    pharmacyOrderId: row.pharmacy_order_id,
    items: (row.prescription_order_items || []).map((i: any) => ({
      id: i.id,
      medicineId: i.medicine_id,
      medicineName: i.medicine_name,
      dosage: i.dosage || "",
      route: i.route || "",
      frequency: i.frequency || "",
      duration: i.duration || "",
      instructions: i.instructions || "",
      quantity: Number(i.quantity) || 1,
      quantityDispensed: Number(i.quantity_dispensed) || 0,
      status: (i.status || "Pending") as PrescriptionOrderItemStatus,
      cancelReason: i.cancel_reason || "",
      cancelledAt: i.cancelled_at || null,
      cancelledByName: i.cancelled_by_name || "",
    })),

  };
}

export const prescriptionOrderService = {
  /** Called when a doctor saves/completes a consultation. Idempotent per appointment. */
  async syncFromConsultation(
    appointmentId: string,
    items: {
      medicineId?: string | null;
      medicineName: string;
      dosage?: string;
      frequency?: string;
      duration?: string;
      instructions?: string;
      quantity?: number;
    }[],
    diagnosis = "",
  ) {
    const payload = items
      .filter((i) => (i.medicineName || "").trim())
      .map((i) => ({
        medicine_id: i.medicineId || null,
        medicine_name: i.medicineName.trim(),
        dosage: i.dosage || "",
        frequency: i.frequency || "",
        duration: i.duration || "",
        instructions: i.instructions || "",
        quantity: i.quantity ?? estimateQuantity(i.frequency || "", i.duration || ""),
      }));
    const { data, error } = await (supabase as any).rpc("upsert_prescription_order", {
      _appointment_id: appointmentId,
      _items: payload,
      _diagnosis: diagnosis,
    });
    if (error) throw error;
    return data as { order_id: string | null; status: string; updated: boolean };
  },

  /**
   * Server-side filtered queue. Status AND source filtering both happen in the
   * database so the list stays correct after a refresh and across users.
   */
  async list(opts: {
    statuses?: PrescriptionOrderStatus[];
    sources?: PrescriptionOrderSource[];
    limit?: number;
    offset?: number;
  } = {}): Promise<PrescriptionOrder[]> {
    const statuses = opts.statuses ?? ["Pending", "Accepted", "Partially Dispensed"];
    let q = (supabase as any)
      .from("prescription_orders")
      .select("*, prescription_order_items(*)")
      .in("status", statuses)
      .order("prescribed_at", { ascending: false })
      .order('id')
      .range(opts.offset ?? 0, (opts.offset ?? 0) + (opts.limit ?? 50) - 1);
    if (opts.sources?.length) q = q.in("source", opts.sources);
    const { data, error } = await q;
    if (error) throw error;
    const rows = data || [];
    // Enrich with age / gender straight from the patient master so Pharmacy shows
    // the same complete details as Day Care and Diagnostics.
    const regNos = Array.from(new Set(rows.map((r: any) => r.registration_number).filter(Boolean)));
    let byReg = new Map<string, any>();
    if (regNos.length) {
      const { data: patients, error: patientError } = await (supabase as any)
        .from("patients")
        .select("registration_number, age, gender, mobile")
        .in("registration_number", regNos);
      if (patientError) throw patientError;
      byReg = new Map((patients || []).map((p: any) => [p.registration_number, p]));
    }
    return rows.map((r: any) => {
      const p = byReg.get(r.registration_number);
      return mapOrder({ ...r, __age: p?.age ?? null, __gender: p?.gender || "", mobile: r.mobile || p?.mobile || "" });
    });
  },

  /** True database-driven counters per lifecycle bucket for the given sources. */
  async counts(sources?: PrescriptionOrderSource[]): Promise<Record<OrderLifecycle | "All", number>> {
    const base: Record<OrderLifecycle | "All", number> = {
      Pending: 0, Dispensing: 0, Dispensed: 0, Cancelled: 0, All: 0,
    };
    const { data, error } = await (supabase as any).rpc("prescription_order_counts", {
      _sources: sources?.length ? sources : null,
    });
    if (error) throw error;
    for (const row of data || []) {
      const n = Number(row.cnt) || 0;
      base[lifecycleOf(row.status as PrescriptionOrderStatus)] += n;
      base.All += n;
    }
    return base;
  },


  /** All medication orders raised for one IPD admission (any status). */
  async listForAdmission(admissionId: string): Promise<PrescriptionOrder[]> {
    const { data, error } = await (supabase as any)
      .from("prescription_orders")
      .select("*, prescription_order_items(*)")
      .eq("admission_id", admissionId)
      .order("prescribed_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((r: any) => mapOrder(r));
  },

  /** Ward-side: raise a medication order for an admitted patient. Clinical only — no stock, no billing. */
  async createIpdOrder(
    admissionId: string,
    items: {
      medicineId?: string | null;
      medicineName: string;
      dosage?: string;
      route?: string;
      frequency?: string;
      duration?: string;
      instructions?: string;
      quantity: number;
    }[],
  ) {
    const payload = items
      .filter((i) => (i.medicineName || "").trim() && Number(i.quantity) > 0)
      .map((i) => ({
        medicine_id: i.medicineId || null,
        medicine_name: i.medicineName.trim(),
        dosage: i.dosage || "",
        route: i.route || "",
        frequency: i.frequency || "",
        duration: i.duration || "",
        instructions: i.instructions || "",
        quantity: Number(i.quantity),
      }));
    const scope = `pharmacy:ipd-prescription:${admissionId}`;
    const { data, error } = await (supabase as any).rpc("pharmacy_save_prescription", {
      _source:'IPD', _encounter_id: admissionId, _diagnosis:'', _request_id:requestIdentity(scope),
      _items: payload,
    });
    if (error) throw error;
    clearRequestIdentity(scope);
    return data as { order_id: string; status: string; items: number };
  },

  /** Ward-side cancellation — allowed only while the order is still Pending in pharmacy. */
  async cancelIpdOrder(orderId: string, reason: string) {
    const { data, error } = await (supabase as any).rpc("cancel_ipd_medication_order", {
      _order_id: orderId,
      _reason: reason,
    });
    if (error) throw error;
    return data as { order_id: string; status: string };
  },

  /** Pharmacy acknowledges the order — it can no longer be cancelled from the ward. */
  async accept(orderId: string) {
    const { data, error } = await (supabase as any).rpc("accept_prescription_order", { _order_id: orderId });
    if (error) throw error;
    return data as { order_id: string; status: string; changed: boolean };
  },

  /** Records what was actually dispensed (supports partial dispensing across visits). */
  async recordDispense(
    orderId: string,
    items: { itemId: string; quantity: number }[],
    pharmacyOrderId?: string,
  ) {
    const { data, error } = await (supabase as any).rpc("record_prescription_dispense", {
      _order_id: orderId,
      _items: items.map((i) => ({ item_id: i.itemId, quantity: i.quantity })),
      _pharmacy_order_id: pharmacyOrderId || null,
    });
    if (error) throw error;
    return data as { order_id: string; status: string; pending_qty: number; changed: boolean };
  },

  /** Marks the order dispensed+completed exactly once (guards duplicate stock deduction). */
  async complete(orderId: string, pharmacyOrderId?: string) {
    const { data, error } = await (supabase as any).rpc("complete_prescription_order", {
      _order_id: orderId,
      _pharmacy_order_id: pharmacyOrderId || null,
    });
    if (error) throw error;
    return data as { order_id: string; status: string; changed: boolean };
  },

  /**
   * Cancels a single prescribed medicine (e.g. out of stock). Reason is mandatory;
   * the RPC stamps who cancelled it and when. No stock is deducted and no charge is
   * created. The order itself is only cancelled when every line is cancelled.
   */
  async cancelItem(itemId: string, reason: string) {
    const { data, error } = await (supabase as any).rpc("cancel_prescription_order_item", {
      _item_id: itemId,
      _reason: reason,
    });
    if (error) throw error;
    return data as { order_id: string; remaining_items: number; order_status: string };
  },
};
