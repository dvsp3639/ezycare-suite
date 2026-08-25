import { supabase } from "@/integrations/supabase/client";
import { snakeToCamel } from "@/lib/caseConverter";

/**
 * IPD diagnostics reuse the single shared Diagnostics engine (`lab_orders`).
 * Only the patient context differs: orders are linked to an IPD admission and
 * tagged with `patient_source = "IPD"` so Diagnostics can identify the source.
 */
export interface IpdLabOrderContext {
  admissionId: string;
  hospitalId: string;
  patientName: string;
  registrationNumber: string;
  age?: number | null;
  gender?: string | null;
  mobile?: string | null;
  wardName?: string | null;
  bedNumber?: string | null;
  doctorName?: string | null;
}

export const ipdLabService = {
  /** All lab orders (with results) for an admission — newest first. */
  async getAdmissionLabOrders(admissionId: string): Promise<any[]> {
    const { data, error } = await (supabase.from("lab_orders") as any)
      .select("*, lab_results(*)")
      .eq("ipd_admission_id", admissionId)
      .order("ordered_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((o: any) => ({
      ...snakeToCamel(o),
      results: snakeToCamel(o.lab_results || []),
    }));
  },

  /** Creates one lab order per selected test, linked to the IPD admission. */
  async addLabTests(params: {
    ctx: IpdLabOrderContext;
    tests: { id?: string | null; name: string; price: number; category?: string }[];
    clinicalNotes?: string;
    orderedBy: string;
    orderSource: string;
  }): Promise<any[]> {
    const c = params.ctx;
    const wardBed = [c.wardName, c.bedNumber ? `Bed ${c.bedNumber}` : null].filter(Boolean).join(" / ");
    const rows = params.tests.map((t) => ({
      hospital_id: c.hospitalId,
      ipd_admission_id: c.admissionId,
      ward_bed: wardBed || null,
      test_name: t.name,
      category: t.category || "Blood",
      price: Number(t.price) || 0,
      status: "Ordered",
      payment_status: "Pending",
      ordered_by: params.orderedBy || c.doctorName || "IPD",
      order_source: params.orderSource,
      patient_source: "IPD",
      patient_name: c.patientName || "",
      patient_reg_no: c.registrationNumber || "",
      patient_age: c.age ?? null,
      patient_gender: c.gender || null,
      patient_mobile: c.mobile || null,
      clinical_notes: params.clinicalNotes || "",
    }));

    const { data, error } = await (supabase.from("lab_orders") as any).insert(rows).select();
    if (error) {
      if ((error as any).code === "23505") throw new Error("One of these tests is already pending for this admission. Repeat it after the current report is completed.");
      throw error;
    }
    return snakeToCamel(data || []) as any[];
  },

  /** Cancels an order that the lab has not started yet. */
  async removeLabOrder(labOrderId: string): Promise<void> {
    const { error } = await (supabase.from("lab_orders") as any)
      .delete()
      .eq("id", labOrderId)
      .eq("status", "Ordered");
    if (error) throw error;
  },
};
