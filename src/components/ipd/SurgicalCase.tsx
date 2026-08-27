import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DateInput } from "@/components/ui/date-input";
import { Scissors, ShieldCheck, ClipboardCheck, FileText, History, Ban, Eye, Plus, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { istDateStr, istDisplayDateTime, istTimeStr } from "@/lib/datetime";
import {
  surgicalService, CHECKLIST_ITEMS, SIGN_IN_ITEMS, TIME_OUT_ITEMS, SIGN_OUT_ITEMS,
  ANAESTHESIA_TYPES, CONSENT_STATUSES, POST_OP_LOCATIONS, checklistBlockers, allChecked,
  statusColor, findScheduleConflicts, type ScheduleConflict,
  type SurgicalCase, type SurgicalAuditRow, type SurgicalChecklistState,
} from "@/modules/ipd/surgical";
import { AnaesthetistSelect } from "@/components/ipd/AnaesthetistSelect";
import { PlannedDatePicker, formatPlannedDate } from "@/components/ipd/PlannedDatePicker";
import { PreOpDiagnosisField, PromptTextarea } from "@/components/ipd/SurgicalSuggest";




interface DoctorOption { id: string; name: string; specialization?: string }

const isoToIst = (iso?: string | null) => (iso ? istDisplayDateTime(iso) : "—");

/* ─────────────────────────── Create Case Dialog ─────────────────────────── */

interface CreateProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  admission: { id: string; patientId?: string; patientName: string; registrationNumber: string; department?: string; diagnosis?: string; admittingDoctor?: string };
  doctors: DoctorOption[];
  actorName: string;
  onSaved: () => void;
}

export function SurgicalCaseDialog({ open, onOpenChange, admission, doctors, actorName, onSaved }: CreateProps) {
  const blank = useMemo(() => ({
    procedureName: "", department: admission.department || "", primarySurgeon: admission.admittingDoctor || "",
    assistantSurgeon: "", anaesthetist: "", plannedDate: istDateStr(), plannedTime: istTimeStr(),
    surgicalSite: "", preOpDiagnosis: admission.diagnosis || "", indicationNotes: "", preOpInstructions: "",
    anaesthesiaType: "General", priority: "Elective", consentStatus: "Pending", estimatedCost: "",
  }), [admission.department, admission.diagnosis, admission.admittingDoctor]);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);

  useEffect(() => { if (open) { setForm(blank); setConflicts([]); } }, [open, blank]);

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  /** Specialty context drives suggestions: surgeon profile first, then the case department. */
  const surgeonSpecialty = useMemo(() => {
    const doc = doctors.find((d) => d.name === form.primarySurgeon);
    return doc?.specialization || form.department || null;
  }, [doctors, form.primarySurgeon, form.department]);

  const plannedAtIso = useMemo(
    () => (form.plannedDate ? new Date(`${form.plannedDate}T${form.plannedTime || "00:00"}:00+05:30`).toISOString() : null),
    [form.plannedDate, form.plannedTime],
  );

  /** Clinician-level conflict check; extendable to OT/resource availability later. */
  useEffect(() => {
    if (!open || !plannedAtIso) { setConflicts([]); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      const found = await findScheduleConflicts(plannedAtIso, {
        primarySurgeon: form.primarySurgeon,
        assistantSurgeon: form.assistantSurgeon,
        anaesthetist: form.anaesthetist,
      });
      if (!cancelled) setConflicts(found);
    }, 350);
    return () => { cancelled = true; clearTimeout(t); };
  }, [open, plannedAtIso, form.primarySurgeon, form.assistantSurgeon, form.anaesthetist]);

  const save = async () => {
    if (!form.procedureName.trim()) return toast.error("Procedure / surgery name is required");
    if (!form.primarySurgeon.trim()) return toast.error("Primary surgeon is required");
    if (!form.plannedDate) return toast.error("Planned date is required");
    if (form.plannedDate < istDateStr()) return toast.error("Planned date cannot be in the past");
    if (!form.preOpDiagnosis.trim()) return toast.error("Pre-operative diagnosis is required");
    setSaving(true);

    try {
      const plannedAt = form.plannedDate ? new Date(`${form.plannedDate}T${form.plannedTime || "00:00"}:00+05:30`).toISOString() : null;
      await surgicalService.create({
        admission_id: admission.id,
        patient_id: admission.patientId || null,
        patient_name: admission.patientName,
        registration_number: admission.registrationNumber,
        procedure_name: form.procedureName.trim(),
        department: form.department || null,
        primary_surgeon: form.primarySurgeon.trim(),
        assistant_surgeon: form.assistantSurgeon || null,
        anaesthetist: form.anaesthetist || null,
        planned_at: plannedAt,
        surgical_site: form.surgicalSite || null,
        pre_op_diagnosis: form.preOpDiagnosis.trim(),
        indication_notes: form.indicationNotes || null,
        pre_op_instructions: form.preOpInstructions || null,

        anaesthesia_type: form.anaesthesiaType,
        priority: form.priority,
        consent_status: form.consentStatus,
        estimated_cost: Number(form.estimatedCost || 0),
        status: "Planned",
      }, actorName);
      toast.success("Surgical case created");
      onOpenChange(false);
      onSaved();
    } catch (e: any) {
      toast.error(e.message || "Failed to create surgical case");
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Scissors className="h-4 w-4 text-primary" /> New Surgical Case</DialogTitle>
          <DialogDescription>{admission.patientName} • {admission.registrationNumber}</DialogDescription>
        </DialogHeader>

        <div className="grid md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <Label>Procedure / Surgery Name *</Label>
            <Input value={form.procedureName} onChange={(e) => set("procedureName", e.target.value)} placeholder="e.g. Laparoscopic Appendicectomy" />
          </div>
          <div>
            <Label>Surgical Department</Label>
            <Input value={form.department} onChange={(e) => set("department", e.target.value)} placeholder="e.g. General Surgery" />
          </div>
          <div>
            <Label>Primary Surgeon *</Label>
            <Select value={form.primarySurgeon} onValueChange={(v) => set("primarySurgeon", v)}>
              <SelectTrigger><SelectValue placeholder="Select surgeon" /></SelectTrigger>
              <SelectContent>
                {doctors.map((d) => <SelectItem key={d.id} value={d.name}>{d.name}{d.specialization ? ` — ${d.specialization}` : ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Assistant Surgeon</Label>
            <Select value={form.assistantSurgeon || "none"} onValueChange={(v) => set("assistantSurgeon", v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="Optional" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                {doctors.map((d) => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <AnaesthetistSelect
            value={form.anaesthetist}
            onChange={(v) => set("anaesthetist", v)}
            doctors={doctors}
          />

          <div>
            <Label>Planned Date *</Label>
            <PlannedDatePicker value={form.plannedDate} onChange={(v) => set("plannedDate", v)} />
          </div>
          <div>
            <Label>Planned Time</Label>
            <Input type="time" value={form.plannedTime} onChange={(e) => set("plannedTime", e.target.value)} />
          </div>
          {conflicts.length > 0 && (
            <div className="md:col-span-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
              <p className="font-semibold flex items-center gap-2 text-warning">
                <AlertTriangle className="h-4 w-4" /> Schedule conflict
              </p>
              <ul className="mt-1 space-y-1 text-foreground/90">
                {conflicts.map((c) => (
                  <li key={`${c.caseId}-${c.clinician}`}>
                    {c.clinician} already has {c.procedureName} scheduled around this time on{" "}
                    {formatPlannedDate(istDateStr(c.plannedAt))} at {istTimeStr(c.plannedAt)}.
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground mt-1">You can change the date/time, or continue if this is intended.</p>
            </div>
          )}

          <div>
            <Label>Surgical Site</Label>
            <Input value={form.surgicalSite} onChange={(e) => set("surgicalSite", e.target.value)} placeholder="e.g. Right lower abdomen" />
          </div>
          <div>
            <Label>Anaesthesia Type</Label>
            <Select value={form.anaesthesiaType} onValueChange={(v) => set("anaesthesiaType", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{ANAESTHESIA_TYPES.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="md:col-span-2">
            <Label>Pre-operative Diagnosis *</Label>
            <PreOpDiagnosisField
              value={form.preOpDiagnosis}
              onChange={(v) => set("preOpDiagnosis", v)}
              procedure={form.procedureName}
              specialty={surgeonSpecialty}
              surgeonName={form.primarySurgeon}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Procedure Indication / Clinical Notes</Label>
            <PromptTextarea
              kind="note"
              value={form.indicationNotes}
              onChange={(v) => set("indicationNotes", v)}
              procedure={form.procedureName}
              specialty={surgeonSpecialty}
              placeholder="Reason for surgery, relevant history, findings…"
            />
          </div>
          <div className="md:col-span-2">
            <Label>Pre-operative Instructions <span className="text-muted-foreground text-xs">(optional)</span></Label>
            <PromptTextarea
              kind="instruction"
              value={form.preOpInstructions}
              onChange={(v) => set("preOpInstructions", v)}
              procedure={form.procedureName}
              specialty={surgeonSpecialty}
              placeholder="Consent, site verification, reports reviewed…"
            />
            <p className="text-[10px] text-muted-foreground mt-1">Suggestions only — no clinical orders are created. The authorised clinician must review and confirm.</p>
          </div>

          <div>
            <Label>Priority</Label>
            <Select value={form.priority} onValueChange={(v) => set("priority", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Elective">Elective</SelectItem>
                <SelectItem value="Emergency">Emergency</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Consent Status</Label>
            <Select value={form.consentStatus} onValueChange={(v) => set("consentStatus", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{CONSENT_STATUSES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-muted-foreground">Estimated Cost (optional)</Label>
            <Input type="number" min={0} value={form.estimatedCost} onChange={(e) => set("estimatedCost", e.target.value)} placeholder="0" />
            <p className="text-[10px] text-muted-foreground mt-1">Indicative only — actual billing continues through the Billing module.</p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Create Surgical Case"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ─────────────────────────── Checklist Dialog ─────────────────────────── */

interface ChecklistProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  items: { key: string; label: string; required?: boolean }[];
  state: SurgicalChecklistState;
  actorName: string;
  onSave: (next: SurgicalChecklistState) => Promise<void>;
}

function ChecklistDialog({ open, onOpenChange, title, description, items, state, actorName, onSave }: ChecklistProps) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) { setChecked(state?.items || {}); setNotes(state?.notes || ""); }
  }, [open, state]);

  const submit = async () => {
    setSaving(true);
    try {
      await onSave({ items: checked, notes, completedBy: actorName, completedAt: new Date().toISOString() });
      onOpenChange(false);
    } catch (e: any) { toast.error(e.message || "Failed to save"); }
    finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-primary" /> {title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-2">
          {items.map((i) => (
            <div
              key={i.key}
              role="button"
              tabIndex={0}
              onClick={() => setChecked((c) => ({ ...c, [i.key]: !c[i.key] }))}
              onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); setChecked((c) => ({ ...c, [i.key]: !c[i.key] })); } }}
              className="flex items-start gap-3 p-2 rounded-lg border border-border hover:bg-muted/40 cursor-pointer"
            >
              <Checkbox className="pointer-events-none mt-0.5" checked={!!checked[i.key]} />
              <span className="text-sm text-foreground">{i.label}{i.required && <span className="text-destructive"> *</span>}</span>
            </div>
          ))}
          <div>
            <Label className="text-xs">Notes</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional remarks" />
          </div>
          {state?.completedBy && (
            <p className="text-[11px] text-muted-foreground">Last completed by {state.completedBy} • {isoToIst(state.completedAt)}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={submit} disabled={saving}>{saving ? "Saving…" : "Save Checklist"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ─────────────────────────── Operative Note Dialog ─────────────────────────── */

function OperativeNoteDialog({ open, onOpenChange, sc, actorName, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; sc: SurgicalCase; actorName: string; onSaved: () => void;
}) {
  const [f, setF] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF({
      actualProcedure: sc.actualProcedure || sc.procedureName,
      opSurgeon: sc.opSurgeon || sc.primarySurgeon,
      opAssistant: sc.opAssistant || sc.assistantSurgeon || "",
      opAnaesthetist: sc.opAnaesthetist || sc.anaesthetist || "",
      startTime: sc.startTime || istTimeStr(),
      endTime: sc.endTime || "",
      preOpDiagnosis: sc.preOpDiagnosis,
      postOpDiagnosis: sc.postOpDiagnosis || "",
      operativeFindings: sc.operativeFindings || "",
      procedureSummary: sc.procedureSummary || "",
      complications: sc.complications || "",
      specimenCollected: sc.specimenCollected || "",
      implantsUsed: sc.implantsUsed || "",
      bloodLoss: sc.bloodLoss || "",
      postOpInstructions: sc.postOpInstructions || "",
    });
  }, [open, sc]);

  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    if (!f.actualProcedure?.trim()) return toast.error("Actual procedure performed is required");
    if (!f.opSurgeon?.trim()) return toast.error("Surgeon is required");
    setSaving(true);
    try {
      await surgicalService.update(sc.id, {
        actual_procedure: f.actualProcedure, op_surgeon: f.opSurgeon, op_assistant: f.opAssistant || null,
        op_anaesthetist: f.opAnaesthetist || null, start_time: f.startTime || null, end_time: f.endTime || null,
        pre_op_diagnosis: f.preOpDiagnosis, post_op_diagnosis: f.postOpDiagnosis || null,
        operative_findings: f.operativeFindings || null, procedure_summary: f.procedureSummary || null,
        complications: f.complications || null, specimen_collected: f.specimenCollected || null,
        implants_used: f.implantsUsed || null, blood_loss: f.bloodLoss || null,
        post_op_instructions: f.postOpInstructions || null,
      }, actorName, "Operative note recorded", { procedure: f.actualProcedure });
      toast.success("Operative note saved");
      onOpenChange(false);
      onSaved();
    } catch (e: any) { toast.error(e.message || "Failed to save"); }
    finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="h-4 w-4 text-primary" /> Operative Note</DialogTitle>
          <DialogDescription>{sc.patientName} • {sc.procedureName}</DialogDescription>
        </DialogHeader>
        <div className="grid md:grid-cols-2 gap-4">
          <div className="md:col-span-2"><Label>Actual Procedure Performed *</Label><Input value={f.actualProcedure || ""} onChange={(e) => set("actualProcedure", e.target.value)} /></div>
          <div><Label>Surgeon *</Label><Input value={f.opSurgeon || ""} onChange={(e) => set("opSurgeon", e.target.value)} /></div>
          <div><Label>Assistant Surgeon</Label><Input value={f.opAssistant || ""} onChange={(e) => set("opAssistant", e.target.value)} /></div>
          <div><Label>Anaesthetist</Label><Input value={f.opAnaesthetist || ""} onChange={(e) => set("opAnaesthetist", e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Start Time</Label><Input type="time" value={f.startTime || ""} onChange={(e) => set("startTime", e.target.value)} /></div>
            <div><Label>End Time</Label><Input type="time" value={f.endTime || ""} onChange={(e) => set("endTime", e.target.value)} /></div>
          </div>
          <div><Label>Pre-operative Diagnosis</Label><Input value={f.preOpDiagnosis || ""} onChange={(e) => set("preOpDiagnosis", e.target.value)} /></div>
          <div><Label>Post-operative Diagnosis</Label><Input value={f.postOpDiagnosis || ""} onChange={(e) => set("postOpDiagnosis", e.target.value)} /></div>
          <div className="md:col-span-2"><Label>Operative Findings</Label><Textarea rows={3} value={f.operativeFindings || ""} onChange={(e) => set("operativeFindings", e.target.value)} /></div>
          <div className="md:col-span-2"><Label>Procedure Summary</Label><Textarea rows={3} value={f.procedureSummary || ""} onChange={(e) => set("procedureSummary", e.target.value)} /></div>
          <div><Label>Complications</Label><Textarea rows={2} value={f.complications || ""} onChange={(e) => set("complications", e.target.value)} placeholder="Nil" /></div>
          <div><Label>Specimen Collected</Label><Textarea rows={2} value={f.specimenCollected || ""} onChange={(e) => set("specimenCollected", e.target.value)} placeholder="Nil" /></div>
          <div><Label>Implants / Devices Used</Label><Textarea rows={2} value={f.implantsUsed || ""} onChange={(e) => set("implantsUsed", e.target.value)} placeholder="Nil" /></div>
          <div><Label>Blood Loss</Label><Input value={f.bloodLoss || ""} onChange={(e) => set("bloodLoss", e.target.value)} placeholder="e.g. approx 150 ml" /></div>
          <div className="md:col-span-2"><Label>Post-operative Instructions</Label><Textarea rows={3} value={f.postOpInstructions || ""} onChange={(e) => set("postOpInstructions", e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save Operative Note"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ─────────────────────────── Detail / History Dialog ─────────────────────────── */

function CaseDetailDialog({ open, onOpenChange, sc }: { open: boolean; onOpenChange: (v: boolean) => void; sc: SurgicalCase | null }) {
  const [audit, setAudit] = useState<SurgicalAuditRow[]>([]);
  useEffect(() => {
    if (!open || !sc) return;
    surgicalService.audit(sc.id).then(setAudit).catch(console.error);
  }, [open, sc?.id]);
  if (!sc) return null;

  const Row = ({ label, value }: { label: string; value?: string | null }) => (
    <div><p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p><p className="text-sm text-foreground whitespace-pre-wrap">{value || "—"}</p></div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Scissors className="h-4 w-4 text-primary" /> {sc.procedureName}</DialogTitle>
          <DialogDescription>{sc.patientName} • {sc.registrationNumber}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2">
          <Badge className={cn("border", statusColor[sc.status])}>{sc.status}</Badge>
          <Badge variant="outline">{sc.priority}</Badge>
          <Badge variant="secondary">Consent: {sc.consentStatus}</Badge>
        </div>

        <div className="grid md:grid-cols-3 gap-3 mt-2">
          <Row label="Department" value={sc.department} />
          <Row label="Primary Surgeon" value={sc.primarySurgeon} />
          <Row label="Assistant Surgeon" value={sc.assistantSurgeon} />
          <Row label="Anaesthetist" value={sc.anaesthetist} />
          <Row label="Anaesthesia" value={sc.anaesthesiaType} />
          <Row label="Planned" value={sc.plannedAt ? isoToIst(sc.plannedAt) : null} />
          <Row label="Surgical Site" value={sc.surgicalSite} />
          <Row label="Pre-op Diagnosis" value={sc.preOpDiagnosis} />
          <Row label="Post-op Diagnosis" value={sc.postOpDiagnosis} />
          <div className="md:col-span-3"><Row label="Indication / Clinical Notes" value={sc.indicationNotes} /></div>
          <div className="md:col-span-3"><Row label="Pre-op Instructions" value={sc.preOpInstructions} /></div>

          {sc.cancelReason && <div className="md:col-span-3"><Row label="Cancellation Reason" value={sc.cancelReason} /></div>}
        </div>

        {(sc.actualProcedure || sc.procedureSummary) && (
          <div className="mt-3 rounded-lg border border-border p-3 space-y-3">
            <p className="text-xs font-semibold text-foreground">Operative Note</p>
            <div className="grid md:grid-cols-3 gap-3">
              <Row label="Procedure Performed" value={sc.actualProcedure} />
              <Row label="Surgeon" value={sc.opSurgeon} />
              <Row label="Timing" value={[sc.startTime, sc.endTime].filter(Boolean).join(" – ") || null} />
              <div className="md:col-span-3"><Row label="Findings" value={sc.operativeFindings} /></div>
              <div className="md:col-span-3"><Row label="Summary" value={sc.procedureSummary} /></div>
              <Row label="Complications" value={sc.complications} />
              <Row label="Specimen" value={sc.specimenCollected} />
              <Row label="Implants / Devices" value={sc.implantsUsed} />
              <Row label="Blood Loss" value={sc.bloodLoss} />
              <Row label="Post-op Location" value={sc.postOpLocation} />
              <div className="md:col-span-3"><Row label="Post-operative Instructions" value={sc.postOpInstructions} /></div>
            </div>
          </div>
        )}

        <div className="mt-3">
          <p className="text-xs font-semibold text-foreground flex items-center gap-2 mb-2"><History className="h-3.5 w-3.5" /> Audit Trail</p>
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {audit.length === 0 ? <p className="text-xs text-muted-foreground">No audit entries</p> : audit.map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-3 text-xs p-2 rounded bg-muted/30 border border-border">
                <span className="text-foreground">{a.action}</span>
                <span className="text-muted-foreground whitespace-nowrap">{a.actorName || "—"} • {isoToIst(a.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ─────────────────────────── Cases Card ─────────────────────────── */

const NEXT_STATUS: Record<string, string | null> = {
  Planned: "Pre-Op",
  "Pre-Op": "Scheduled",
  Scheduled: "OT Ready",
  "OT Ready": "In Progress",
  "In Progress": "Completed",
  Completed: "Post-Op",
  "Post-Op": null,
  Cancelled: null,
};

export function SurgicalCasesCard({ admissionId, actorName, refreshToken, canEdit }: {
  admissionId: string; actorName: string; refreshToken?: number; canEdit: boolean;
}) {
  const [cases, setCases] = useState<SurgicalCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<SurgicalCase | null>(null);
  const [dialog, setDialog] = useState<null | "checklist" | "signin" | "timeout" | "signout" | "opnote" | "detail" | "cancel" | "postop">(null);
  const [cancelReason, setCancelReason] = useState("");
  const [postOpLoc, setPostOpLoc] = useState(POST_OP_LOCATIONS[0]);

  const load = async () => {
    setLoading(true);
    try { setCases(await surgicalService.listByAdmission(admissionId)); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  useEffect(() => { if (admissionId) load(); }, [admissionId, refreshToken]);

  const refresh = async () => {
    const rows = await surgicalService.listByAdmission(admissionId);
    setCases(rows);
    setActive((a) => (a ? rows.find((r) => r.id === a.id) || null : null));
  };

  const advance = async (sc: SurgicalCase) => {
    const next = NEXT_STATUS[sc.status];
    if (!next) return;
    if (next === "OT Ready") {
      const blockers = checklistBlockers(sc);
      if (blockers.length) { toast.error(`Complete pre-op checklist first: ${blockers[0]}`); setActive(sc); setDialog("checklist"); return; }
    }
    if (next === "In Progress" && !allChecked(sc.safetySignIn, SIGN_IN_ITEMS)) {
      toast.error("Complete the OT Sign In safety check first"); setActive(sc); setDialog("signin"); return;
    }
    if (next === "Completed") {
      if (!allChecked(sc.safetyTimeOut, TIME_OUT_ITEMS)) { toast.error("Complete Time Out before completing surgery"); setActive(sc); setDialog("timeout"); return; }
      if (!allChecked(sc.safetySignOut, SIGN_OUT_ITEMS)) { toast.error("Complete Sign Out before completing surgery"); setActive(sc); setDialog("signout"); return; }
      if (!sc.actualProcedure) { toast.error("Record the operative note before completing surgery"); setActive(sc); setDialog("opnote"); return; }
    }
    if (next === "Post-Op") { setActive(sc); setPostOpLoc(sc.postOpLocation || POST_OP_LOCATIONS[0]); setDialog("postop"); return; }
    try {
      await surgicalService.update(sc.id, { status: next }, actorName, `Status changed to ${next}`, { from: sc.status, to: next });
      toast.success(`Marked ${next}`);
      await refresh();
    } catch (e: any) { toast.error(e.message || "Failed"); }
  };

  const saveChecklist = (field: string, label: string) => async (state: SurgicalChecklistState) => {
    if (!active) return;
    await surgicalService.update(active.id, { [field]: state as any }, actorName, `${label} completed`, {});
    toast.success(`${label} saved`);
    await refresh();
  };

  return (
    <Card className="border border-border">
      <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm flex items-center gap-2">
          <Scissors className="h-4 w-4 text-primary" /> Surgical Cases ({cases.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : cases.length === 0 ? (
          <p className="text-sm text-muted-foreground">No surgical cases recorded</p>
        ) : cases.map((sc) => {
          const blockers = checklistBlockers(sc);
          const terminal = sc.status === "Cancelled" || sc.status === "Post-Op";
          return (
            <div key={sc.id} className="rounded-lg border border-border p-3 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{sc.procedureName}</p>
                  <p className="text-xs text-muted-foreground">
                    {sc.primarySurgeon}{sc.department ? ` • ${sc.department}` : ""} • {sc.plannedAt ? isoToIst(sc.plannedAt) : "Not scheduled"}
                  </p>
                  <p className="text-xs text-muted-foreground">Pre-op Dx: {sc.preOpDiagnosis}</p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Badge className={cn("border text-[10px]", statusColor[sc.status])}>{sc.status}</Badge>
                  <Badge variant="outline" className="text-[10px]">{sc.priority}</Badge>
                  {sc.estimatedCost > 0 && <Badge variant="secondary" className="text-[10px]">Est. ₹{sc.estimatedCost.toLocaleString()}</Badge>}
                </div>
              </div>

              {sc.status !== "Cancelled" && blockers.length > 0 && (
                <p className="text-[11px] text-warning">Pre-op pending: {blockers.length} required item(s)</p>
              )}

              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setActive(sc); setDialog("detail"); }}>
                  <Eye className="h-3.5 w-3.5 mr-1" /> View
                </Button>
                {canEdit && sc.status !== "Cancelled" && (
                  <>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setActive(sc); setDialog("checklist"); }}>
                      <ClipboardCheck className="h-3.5 w-3.5 mr-1" /> Pre-Op Checklist
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setActive(sc); setDialog("signin"); }}>
                      <ShieldCheck className="h-3.5 w-3.5 mr-1" /> Sign In
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setActive(sc); setDialog("timeout"); }}>
                      <ShieldCheck className="h-3.5 w-3.5 mr-1" /> Time Out
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setActive(sc); setDialog("signout"); }}>
                      <ShieldCheck className="h-3.5 w-3.5 mr-1" /> Sign Out
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setActive(sc); setDialog("opnote"); }}>
                      <FileText className="h-3.5 w-3.5 mr-1" /> Operative Note
                    </Button>
                    {!terminal && NEXT_STATUS[sc.status] && (
                      <Button size="sm" className="h-7 text-xs" onClick={() => advance(sc)}>
                        Mark {NEXT_STATUS[sc.status]}
                      </Button>
                    )}
                    {!terminal && (
                      <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" onClick={() => { setActive(sc); setCancelReason(""); setDialog("cancel"); }}>
                        <Ban className="h-3.5 w-3.5 mr-1" /> Cancel
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>

      {active && (
        <>
          <ChecklistDialog
            open={dialog === "checklist"} onOpenChange={(v) => !v && setDialog(null)}
            title="Pre-operative Checklist" description="Required items (*) must be completed before OT Ready."
            items={CHECKLIST_ITEMS} state={active.checklist} actorName={actorName}
            onSave={saveChecklist("checklist", "Pre-operative checklist")}
          />
          <ChecklistDialog
            open={dialog === "signin"} onOpenChange={(v) => !v && setDialog(null)}
            title="OT Safety — Sign In" items={SIGN_IN_ITEMS} state={active.safetySignIn} actorName={actorName}
            onSave={saveChecklist("safety_sign_in", "Sign In safety check")}
          />
          <ChecklistDialog
            open={dialog === "timeout"} onOpenChange={(v) => !v && setDialog(null)}
            title="OT Safety — Time Out" items={TIME_OUT_ITEMS} state={active.safetyTimeOut} actorName={actorName}
            onSave={saveChecklist("safety_time_out", "Time Out safety check")}
          />
          <ChecklistDialog
            open={dialog === "signout"} onOpenChange={(v) => !v && setDialog(null)}
            title="OT Safety — Sign Out" items={SIGN_OUT_ITEMS} state={active.safetySignOut} actorName={actorName}
            onSave={saveChecklist("safety_sign_out", "Sign Out safety check")}
          />
          <OperativeNoteDialog
            open={dialog === "opnote"} onOpenChange={(v) => !v && setDialog(null)}
            sc={active} actorName={actorName} onSaved={refresh}
          />
          <CaseDetailDialog open={dialog === "detail"} onOpenChange={(v) => !v && setDialog(null)} sc={active} />

          <Dialog open={dialog === "postop"} onOpenChange={(v) => !v && setDialog(null)}>
            <DialogContent className="max-w-md">
              <DialogHeader><DialogTitle>Move to Post-Op</DialogTitle></DialogHeader>
              <div>
                <Label>Post-operative Location</Label>
                <Select value={postOpLoc} onValueChange={setPostOpLoc}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{POST_OP_LOCATIONS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
                <Button onClick={async () => {
                  try {
                    await surgicalService.update(active.id, { status: "Post-Op", post_op_location: postOpLoc }, actorName, "Moved to Post-Op", { location: postOpLoc });
                    toast.success("Moved to Post-Op");
                    setDialog(null); await refresh();
                  } catch (e: any) { toast.error(e.message || "Failed"); }
                }}>Confirm</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={dialog === "cancel"} onOpenChange={(v) => !v && setDialog(null)}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Cancel Surgical Case</DialogTitle>
                <DialogDescription>The case is retained in surgical history with the cancellation reason.</DialogDescription>
              </DialogHeader>
              <div>
                <Label>Reason *</Label>
                <Textarea rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialog(null)}>Back</Button>
                <Button variant="destructive" onClick={async () => {
                  if (!cancelReason.trim()) return toast.error("Cancellation reason is required");
                  try {
                    await surgicalService.update(active.id, { status: "Cancelled", cancel_reason: cancelReason.trim() }, actorName, "Surgical case cancelled", { reason: cancelReason.trim() });
                    toast.success("Surgical case cancelled");
                    setDialog(null); await refresh();
                  } catch (e: any) { toast.error(e.message || "Failed"); }
                }}>Confirm Cancellation</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </Card>
  );
}

export default SurgicalCasesCard;
