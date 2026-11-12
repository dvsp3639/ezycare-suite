import { supabase } from "@/integrations/supabase/client";
import { snakeToCamel, camelToSnake } from "@/lib/caseConverter";
import type {
  Ward, Bed, IPDAdmission, DoctorVisitNote, NurseNote,
  MedicineEntry, SurgicalEntry, DiagnosticEntry, DischargeSummary, BedTransfer,
} from "./types";

export const ipdService = {
  // ─── Wards & Beds ───
  async getWards(): Promise<Ward[]> {
    const { data, error } = await supabase
      .from("wards")
      .select("*, beds(*)")
      .order("name");
    if (error) throw error;
    return snakeToCamel(data || []) as Ward[];
  },

  async createWard(ward: Partial<Ward>): Promise<Ward> {
    const { data, error } = await supabase.from("wards").insert(camelToSnake(ward) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as Ward;
  },

  async updateWard(id: string, updates: Partial<Ward>): Promise<void> {
    const { error } = await supabase.from("wards").update(camelToSnake(updates) as any).eq("id", id);
    if (error) throw error;
  },

  async deleteWard(id: string): Promise<void> {
    const { error } = await supabase.from("wards").delete().eq("id", id);
    if (error) throw error;
  },

  async getBeds(wardId?: string): Promise<Bed[]> {
    let query = supabase.from("beds").select("*").order("bed_number");
    if (wardId) query = query.eq("ward_id", wardId);
    const { data, error } = await query;
    if (error) throw error;
    return snakeToCamel(data || []) as Bed[];
  },

  async createBed(bed: Partial<Bed>): Promise<Bed> {
    const { data, error } = await supabase.from("beds").insert(camelToSnake(bed) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as Bed;
  },

  async updateBed(id: string, updates: Partial<Bed>): Promise<void> {
    if (updates.status !== "Available" && updates.status !== "Under Maintenance") {
      throw new Error("Use admission, transfer or discharge to change bed occupancy");
    }
    const { error } = await supabase.rpc("set_ipd_bed_maintenance", { _bed_id: id, _maintenance: updates.status === "Under Maintenance" });
    if (error) throw error;
  },

  /** Atomically claim an Available bed. Returns false if someone else took it first. */
  async claimBed(id: string, patientId: string): Promise<boolean> {
    const { data, error } = await supabase
      .from("beds")
      .update({ status: "Occupied", patient_id: patientId } as any)
      .eq("id", id)
      .eq("status", "Available")
      .select("id");
    if (error) throw error;
    return (data || []).length > 0;
  },

  async releaseBed(id: string): Promise<void> {
    throw new Error("Beds can only be released through the approved discharge or transfer workflow");
  },

  async deleteBed(id: string): Promise<void> {
    const { error } = await supabase.from("beds").delete().eq("id", id);
    if (error) throw error;
  },

  // ─── Admissions ───
  async getAdmissions(status?: string): Promise<IPDAdmission[]> {
    let query = supabase.from("ipd_admissions").select("*").order("admission_date", { ascending: false });
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) throw error;
    return snakeToCamel(data || []) as IPDAdmission[];
  },

  async createAdmission(admission: Partial<IPDAdmission>, requestId: string = crypto.randomUUID()): Promise<IPDAdmission> {
    const payload = camelToSnake(admission);
    if (!payload.patient_id || !payload.bed_id || !payload.admitting_doctor?.trim()) {
      throw new Error("Select a patient, doctor and available bed");
    }
    const { data, error } = await supabase.rpc("admit_ipd_patient", { _payload: payload, _request_id: requestId });
    if (error) throw error;
    const result = data as any;
    if (!result?.success || !result.admission?.id) throw new Error(result?.error || "Admission was not confirmed");
    return snakeToCamel(result.admission) as IPDAdmission;
  },

  async updateAdmission(id: string, updates: Partial<IPDAdmission>): Promise<void> {
    const { error } = await supabase.from("ipd_admissions").update(camelToSnake(updates) as any).eq("id", id);
    if (error) throw error;
  },

  // ─── Doctor Visit Notes ───
  async getDoctorNotes(admissionId: string): Promise<DoctorVisitNote[]> {
    const { data, error } = await supabase
      .from("doctor_visit_notes")
      .select("*")
      .eq("admission_id", admissionId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return snakeToCamel(data || []) as DoctorVisitNote[];
  },

  async createDoctorNote(note: Partial<DoctorVisitNote>): Promise<DoctorVisitNote> {
    const { data, error } = await supabase.from("doctor_visit_notes").insert(camelToSnake(note) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as DoctorVisitNote;
  },

  // ─── Nurse Notes ───
  async getNurseNotes(admissionId: string): Promise<NurseNote[]> {
    const { data, error } = await supabase
      .from("nurse_notes")
      .select("*")
      .eq("admission_id", admissionId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return snakeToCamel(data || []) as NurseNote[];
  },

  async createNurseNote(note: Partial<NurseNote>): Promise<NurseNote> {
    const { data, error } = await supabase.from("nurse_notes").insert(camelToSnake(note) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as NurseNote;
  },

  // ─── Medicine Entries ───
  async getMedicineEntries(admissionId: string): Promise<MedicineEntry[]> {
    const { data, error } = await supabase
      .from("medicine_entries")
      .select("*")
      .eq("admission_id", admissionId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return snakeToCamel(data || []) as MedicineEntry[];
  },

  async createMedicineEntry(entry: Partial<MedicineEntry>): Promise<MedicineEntry> {
    const { data, error } = await supabase.from("medicine_entries").insert(camelToSnake(entry) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as MedicineEntry;
  },

  // ─── Surgical Entries ───
  async getSurgicalEntries(admissionId: string): Promise<SurgicalEntry[]> {
    const { data, error } = await supabase
      .from("surgical_entries")
      .select("*")
      .eq("admission_id", admissionId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return snakeToCamel(data || []) as SurgicalEntry[];
  },

  async createSurgicalEntry(entry: Partial<SurgicalEntry>): Promise<SurgicalEntry> {
    const { data, error } = await supabase.from("surgical_entries").insert(camelToSnake(entry) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as SurgicalEntry;
  },

  // ─── Diagnostic Entries ───
  async getDiagnosticEntries(admissionId: string): Promise<DiagnosticEntry[]> {
    const { data, error } = await supabase
      .from("diagnostic_entries")
      .select("*")
      .eq("admission_id", admissionId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return snakeToCamel(data || []) as DiagnosticEntry[];
  },

  async createDiagnosticEntry(entry: Partial<DiagnosticEntry>): Promise<DiagnosticEntry> {
    const { data, error } = await supabase.from("diagnostic_entries").insert(camelToSnake(entry) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as DiagnosticEntry;
  },

  // ─── Discharge Summaries ───
  async getDischargeSummary(admissionId: string): Promise<DischargeSummary | null> {
    const { data, error } = await supabase
      .from("discharge_summaries")
      .select("*")
      .eq("admission_id", admissionId)
      .maybeSingle();
    if (error) throw error;
    return data ? snakeToCamel(data) as DischargeSummary : null;
  },

  /**
   * Discharge register: every finalised discharge summary joined to its IPD admission.
   * Hospital scoping is enforced by RLS. Draft summaries are excluded — a draft means
   * the patient is still Active.
   */
  async getFinalDischargeSummaries(): Promise<any[]> {
    const { data, error } = await supabase
      .from("discharge_summaries")
      .select("*, admission:ipd_admissions!discharge_summaries_admission_id_fkey(*)")
      .eq("status", "Final")
      .order("discharged_at", { ascending: false, nullsFirst: false })
      .order("discharge_date", { ascending: false });
    if (error) throw error;
    return snakeToCamel(data || []) as any[];
  },

  async createDischargeSummary(summary: Partial<DischargeSummary>): Promise<DischargeSummary> {
    const { data, error } = await supabase.from("discharge_summaries").insert(camelToSnake(summary) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as DischargeSummary;
  },

  /** Save (draft) or finalise a discharge. Finalising also frees the bed and closes the admission atomically. */
  async approveDischarge(admissionId: string, payload: Record<string, any>) {
    const { data, error } = await supabase.rpc("approve_ipd_discharge", { _admission_id: admissionId, _payload: payload });
    if (error) throw error;
    return data;
  },

  async saveDischarge(params: { admissionId: string; payload: Record<string, any>; finalize: boolean }) {
    const { data, error } = await supabase.rpc("save_ipd_discharge" as any, {
      _admission_id: params.admissionId,
      _payload: params.payload,
      _finalize: params.finalize,
    });
    if (error) throw error;
    const res = data as any;
    if (!res?.success) throw new Error(res?.error || "Discharge failed");
    return res as { id: string; status: string; discharge_date: string; discharged_by_name: string | null };
  },


  // ─── Bed Transfers ───
  async getBedTransfers(admissionId: string): Promise<BedTransfer[]> {
    const { data, error } = await supabase
      .from("bed_transfers")
      .select("*")
      .eq("admission_id", admissionId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return snakeToCamel(data || []) as BedTransfer[];
  },

  /** Atomic bed transfer: frees old bed, occupies new bed, updates admission, logs history. */
  async transferBed(params: { admissionId: string; toBedId: string; reason?: string; notes?: string }) {
    const { data, error } = await supabase.rpc("transfer_ipd_bed" as any, {
      _admission_id: params.admissionId,
      _to_bed_id: params.toBedId,
      _reason: params.reason || null,
      _notes: params.notes || null,
    });
    if (error) throw error;
    const res = data as any;
    if (!res?.success) throw new Error(res?.error || "Transfer failed");
    return res as { ward_id: string; ward_name: string; bed_id: string; bed_number: string; charge_per_day: number };
  },

  async createBedTransfer(transfer: Partial<BedTransfer>): Promise<BedTransfer> {
    const { data, error } = await supabase.from("bed_transfers").insert(camelToSnake(transfer) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as BedTransfer;
  },
};