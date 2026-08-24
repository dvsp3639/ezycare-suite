import { supabase } from "@/integrations/supabase/client";

export type PrescriptionOrderStatus =
  | "Pending"
  | "Accepted"
  | "Partially Dispensed"
  | "Dispensed"
  | "Completed"
  | "Cancelled";
export type PrescriptionOrderItemStatus = "Pending" | "Cancelled";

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

  async list(
    statuses: PrescriptionOrderStatus[] = ["Pending", "Accepted", "Partially Dispensed", "Dispensed"],
  ): Promise<PrescriptionOrder[]> {
    const { data, error } = await (supabase as any)
      .from("prescription_orders")
      .select("*, prescription_order_items(*)")
      .in("status", statuses)
      .order("prescribed_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    const rows = data || [];
    // Enrich with age / gender straight from the patient master so Pharmacy shows
    // the same complete details as Day Care and Diagnostics.
    const regNos = Array.from(new Set(rows.map((r: any) => r.registration_number).filter(Boolean)));
    let byReg = new Map<string, any>();
    if (regNos.length) {
      const { data: patients } = await (supabase as any)
        .from("patients")
        .select("registration_number, age, gender, mobile")
        .in("registration_number", regNos);
      byReg = new Map((patients || []).map((p: any) => [p.registration_number, p]));
    }
    return rows.map((r: any) => {
      const p = byReg.get(r.registration_number);
      return mapOrder({ ...r, __age: p?.age ?? null, __gender: p?.gender || "", mobile: r.mobile || p?.mobile || "" });
    });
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
