import { supabase } from "@/integrations/supabase/client";

export const SURGICAL_STATUSES = [
  "Planned",
  "Pre-Op",
  "Scheduled",
  "OT Ready",
  "In Progress",
  "Completed",
  "Post-Op",
] as const;
export type SurgicalStatus = (typeof SURGICAL_STATUSES)[number] | "Cancelled";

export const CHECKLIST_ITEMS: { key: string; label: string; required: boolean }[] = [
  { key: "identity", label: "Patient identity verified", required: true },
  { key: "procedure", label: "Procedure confirmed", required: true },
  { key: "site", label: "Surgical site confirmed", required: true },
  { key: "consent", label: "Consent completed", required: true },
  { key: "allergies", label: "Allergies checked", required: true },
  { key: "investigations", label: "Required investigations/reports reviewed", required: true },
  { key: "anaesthesia", label: "Anaesthesia assessment completed", required: true },
  { key: "blood", label: "Blood requirement checked (if applicable)", required: false },
  { key: "equipment", label: "Equipment/implant/consumables confirmed", required: false },
];

export const SIGN_IN_ITEMS = [
  { key: "identity", label: "Patient identity" },
  { key: "procedure", label: "Procedure" },
  { key: "site", label: "Surgical site" },
  { key: "consent", label: "Consent" },
  { key: "anaesthesia", label: "Anaesthesia readiness" },
  { key: "allergies", label: "Allergies" },
];

export const TIME_OUT_ITEMS = [
  { key: "patient", label: "Patient confirmed" },
  { key: "procedure", label: "Procedure confirmed" },
  { key: "site", label: "Site confirmed" },
  { key: "team", label: "Surgeon/team confirmation" },
  { key: "concerns", label: "Important clinical concerns discussed" },
];

export const SIGN_OUT_ITEMS = [
  { key: "completed", label: "Procedure completed" },
  { key: "count", label: "Instrument/swab count correct" },
  { key: "specimen", label: "Specimen details recorded (if applicable)" },
  { key: "instructions", label: "Post-operative instructions given" },
  { key: "communicated", label: "Important concerns communicated" },
];

export const ANAESTHESIA_TYPES = ["General", "Spinal", "Epidural", "Regional Block", "Local", "Sedation", "Not Applicable"];
export const CONSENT_STATUSES = ["Pending", "Obtained", "Not Required", "Refused"];
export const POST_OP_LOCATIONS = ["Recovery / Post-Op", "Ward", "ICU"];

export interface SurgicalChecklistState {
  items?: Record<string, boolean>;
  completedBy?: string;
  completedAt?: string;
  notes?: string;
}

export interface SurgicalCase {
  id: string;
  hospitalId?: string;
  admissionId: string;
  patientId?: string | null;
  patientName?: string | null;
  registrationNumber?: string | null;
  procedureName: string;
  department?: string | null;
  primarySurgeon: string;
  assistantSurgeon?: string | null;
  anaesthetist?: string | null;
  plannedAt?: string | null;
  surgicalSite?: string | null;
  preOpDiagnosis: string;
  indicationNotes?: string | null;
  preOpInstructions?: string | null;

  anaesthesiaType?: string | null;
  priority: "Elective" | "Emergency";
  consentStatus: string;
  estimatedCost: number;
  status: SurgicalStatus;
  checklist: SurgicalChecklistState;
  safetySignIn: SurgicalChecklistState;
  safetyTimeOut: SurgicalChecklistState;
  safetySignOut: SurgicalChecklistState;
  actualProcedure?: string | null;
  opSurgeon?: string | null;
  opAssistant?: string | null;
  opAnaesthetist?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  postOpDiagnosis?: string | null;
  operativeFindings?: string | null;
  procedureSummary?: string | null;
  complications?: string | null;
  specimenCollected?: string | null;
  implantsUsed?: string | null;
  bloodLoss?: string | null;
  postOpInstructions?: string | null;
  postOpLocation?: string | null;
  cancelReason?: string | null;
  createdByName?: string | null;
  updatedByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SurgicalAuditRow {
  id: string;
  caseId: string;
  action: string;
  details: Record<string, unknown>;
  actorName: string | null;
  createdAt: string;
}

const mapCase = (r: any): SurgicalCase => ({
  id: r.id,
  hospitalId: r.hospital_id,
  admissionId: r.admission_id,
  patientId: r.patient_id,
  patientName: r.patient_name,
  registrationNumber: r.registration_number,
  procedureName: r.procedure_name,
  department: r.department,
  primarySurgeon: r.primary_surgeon,
  assistantSurgeon: r.assistant_surgeon,
  anaesthetist: r.anaesthetist,
  plannedAt: r.planned_at,
  surgicalSite: r.surgical_site,
  preOpDiagnosis: r.pre_op_diagnosis,
  indicationNotes: r.indication_notes,
  preOpInstructions: r.pre_op_instructions,

  anaesthesiaType: r.anaesthesia_type,
  priority: r.priority,
  consentStatus: r.consent_status,
  estimatedCost: Number(r.estimated_cost || 0),
  status: r.status,
  checklist: r.checklist || {},
  safetySignIn: r.safety_sign_in || {},
  safetyTimeOut: r.safety_time_out || {},
  safetySignOut: r.safety_sign_out || {},
  actualProcedure: r.actual_procedure,
  opSurgeon: r.op_surgeon,
  opAssistant: r.op_assistant,
  opAnaesthetist: r.op_anaesthetist,
  startTime: r.start_time,
  endTime: r.end_time,
  postOpDiagnosis: r.post_op_diagnosis,
  operativeFindings: r.operative_findings,
  procedureSummary: r.procedure_summary,
  complications: r.complications,
  specimenCollected: r.specimen_collected,
  implantsUsed: r.implants_used,
  bloodLoss: r.blood_loss,
  postOpInstructions: r.post_op_instructions,
  postOpLocation: r.post_op_location,
  cancelReason: r.cancel_reason,
  createdByName: r.created_by_name,
  updatedByName: r.updated_by_name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

async function logAudit(caseId: string, action: string, details: Record<string, unknown>, actorName: string) {
  const { data: auth } = await supabase.auth.getUser();
  await supabase.from("surgical_case_audit").insert({
    case_id: caseId,
    action,
    details: details as any,
    actor_id: auth?.user?.id ?? null,
    actor_name: actorName || auth?.user?.email || "Unknown",
  } as any);
}

export const surgicalService = {
  async listByAdmission(admissionId: string): Promise<SurgicalCase[]> {
    const { data, error } = await supabase
      .from("surgical_cases")
      .select("*")
      .eq("admission_id", admissionId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapCase);
  },

  async audit(caseId: string): Promise<SurgicalAuditRow[]> {
    const { data, error } = await supabase
      .from("surgical_case_audit")
      .select("*")
      .eq("case_id", caseId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((r: any) => ({
      id: r.id, caseId: r.case_id, action: r.action, details: r.details || {},
      actorName: r.actor_name, createdAt: r.created_at,
    }));
  },

  async create(payload: Record<string, any>, actorName: string): Promise<SurgicalCase> {
    const { data: auth } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from("surgical_cases")
      .insert({ ...payload, created_by: auth?.user?.id ?? null, created_by_name: actorName } as any)
      .select()
      .single();
    if (error) throw error;
    const row = mapCase(data);
    await logAudit(row.id, "Surgical case created", {
      procedure: row.procedureName,
      priority: row.priority,
      preOpDiagnosis: row.preOpDiagnosis,
      indicationNotes: row.indicationNotes || null,
      preOpInstructions: row.preOpInstructions || null,
    }, actorName);

    return row;
  },

  async update(id: string, patch: Record<string, any>, actorName: string, action: string, details: Record<string, unknown> = {}) {
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("surgical_cases")
      .update({ ...patch, updated_by: auth?.user?.id ?? null, updated_by_name: actorName } as any)
      .eq("id", id);
    if (error) throw error;
    await logAudit(id, action, details, actorName);
  },
};

/** Required pre-op safety items that gate the "OT Ready" status. */
export function checklistBlockers(c: SurgicalCase): string[] {
  const items = c.checklist?.items || {};
  return CHECKLIST_ITEMS.filter((i) => i.required && !items[i.key]).map((i) => i.label);
}

export function allChecked(state: SurgicalChecklistState, defs: { key: string }[]): boolean {
  const items = state?.items || {};
  return defs.every((d) => items[d.key]);
}

export const statusColor: Record<string, string> = {
  Planned: "bg-muted text-muted-foreground border-border",
  "Pre-Op": "bg-info/10 text-info border-info/30",
  Scheduled: "bg-info/10 text-info border-info/30",
  "OT Ready": "bg-warning/10 text-warning border-warning/30",
  "In Progress": "bg-primary/10 text-primary border-primary/30",
  Completed: "bg-success/10 text-success border-success/30",
  "Post-Op": "bg-success/10 text-success border-success/30",
  Cancelled: "bg-destructive/10 text-destructive border-destructive/30",
};

/* ───────────────────── Scheduling conflict detection ─────────────────────
 * Basic clinician-level conflict check. Kept intentionally small so OT /
 * resource availability can be layered on later without changing callers.
 */

export const CONFLICT_WINDOW_MIN = 90;

export interface ScheduleConflict {
  clinician: string;
  role: "Primary Surgeon" | "Assistant Surgeon" | "Anaesthetist";
  caseId: string;
  procedureName: string;
  patientName: string | null;
  plannedAt: string;
}

/** Cases for the given clinicians within ±CONFLICT_WINDOW_MIN of `plannedAtIso`. */
export async function findScheduleConflicts(
  plannedAtIso: string,
  people: { primarySurgeon?: string; assistantSurgeon?: string; anaesthetist?: string },
  excludeCaseId?: string,
): Promise<ScheduleConflict[]> {
  const target = new Date(plannedAtIso);
  if (isNaN(target.getTime())) return [];
  const roles: [string, ScheduleConflict["role"]][] = [];
  if (people.primarySurgeon?.trim()) roles.push([people.primarySurgeon.trim(), "Primary Surgeon"]);
  if (people.assistantSurgeon?.trim()) roles.push([people.assistantSurgeon.trim(), "Assistant Surgeon"]);
  if (people.anaesthetist?.trim()) roles.push([people.anaesthetist.trim(), "Anaesthetist"]);
  if (!roles.length) return [];

  const from = new Date(target.getTime() - CONFLICT_WINDOW_MIN * 60000).toISOString();
  const to = new Date(target.getTime() + CONFLICT_WINDOW_MIN * 60000).toISOString();

  let q = supabase
    .from("surgical_cases")
    .select("id, procedure_name, patient_name, planned_at, primary_surgeon, assistant_surgeon, anaesthetist, status")
    .gte("planned_at", from)
    .lte("planned_at", to)
    .neq("status", "Cancelled");
  if (excludeCaseId) q = q.neq("id", excludeCaseId);

  const { data, error } = await q;
  if (error) return [];

  const out: ScheduleConflict[] = [];
  for (const row of (data || []) as any[]) {
    for (const [name, role] of roles) {
      const match =
        (role === "Primary Surgeon" && [row.primary_surgeon, row.assistant_surgeon, row.anaesthetist].some((n) => n && n === name)) ||
        (role !== "Primary Surgeon" && [row.primary_surgeon, row.assistant_surgeon, row.anaesthetist].some((n) => n && n === name));
      if (!match) continue;
      out.push({
        clinician: name,
        role,
        caseId: row.id,
        procedureName: row.procedure_name,
        patientName: row.patient_name,
        plannedAt: row.planned_at,
      });
      break;
    }
  }
  return out;
}
