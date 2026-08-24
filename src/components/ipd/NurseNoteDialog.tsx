/**
 * IPD Nursing Documentation.
 *
 * Append-only: every save creates a new time-stamped record (see the
 * nurse_notes RLS policies — update/delete are not permitted). Corrections are
 * captured as addendum notes that reference the original.
 */
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClipboardList, Clock, Stethoscope, User, Activity, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { istDateStr, istTimeStr, istDisplayDate } from "@/lib/datetime";
import { ipdService } from "@/modules/ipd/services";
import { notificationService } from "@/modules/notifications";

export interface NurseNoteRow {
  id: string;
  admissionId: string;
  noteDate: string;
  noteTime: string;
  nurse: string;
  bp: string;
  temp: string;
  pulse: string;
  spo2: string;
  notes: string;
  respiratoryRate?: string;
  painScore?: number | null;
  oxygenSupport?: string;
  careProvided?: string[];
  careDetails?: string;
  doctorNotified?: boolean;
  notificationReason?: string;
  notificationTime?: string;
  notifiedDoctor?: string;
  doctorInstructions?: string;
  parentNoteId?: string | null;
  createdAt?: string;
}

export const CARE_ACTIONS = [
  "Medication administered",
  "IV/Fluid monitoring",
  "Wound/Dressing care",
  "Intake/Output monitored",
  "Patient mobilized",
  "Oxygen monitored",
  "Patient education provided",
  "Other",
];

const OXYGEN_OPTIONS = ["Room Air", "Nasal Cannula", "Face Mask", "Other"];

const emptyForm = {
  bp: "",
  pulse: "",
  temp: "",
  spo2: "",
  respiratoryRate: "",
  painScore: "",
  oxygenSupport: "Room Air",
  notes: "",
  careProvided: [] as string[],
  careDetails: "",
  doctorNotified: false,
  notificationReason: "",
  notificationTime: "",
  notifiedDoctor: "",
  doctorInstructions: "",
};

interface Patient {
  id: string;
  patientName: string;
  registrationNumber: string;
  wardName: string;
  bedNumber: string;
  admittingDoctor?: string;
}

export function NurseNoteDialog({
  open,
  onOpenChange,
  admission,
  nurseName,
  hospitalId,
  doctors,
  parentNote,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  admission: Patient;
  nurseName: string;
  hospitalId?: string;
  doctors: { id: string; name: string }[];
  parentNote?: NurseNoteRow | null;
  onSaved: () => void | Promise<void>;
}) {
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({
        ...emptyForm,
        oxygenSupport: "Room Air",
        notificationTime: istTimeStr(),
        notifiedDoctor: admission.admittingDoctor || "",
      });
    }
  }, [open, admission.admittingDoctor]);

  const toggleCare = (item: string) =>
    setForm((f) => ({
      ...f,
      careProvided: f.careProvided.includes(item)
        ? f.careProvided.filter((c) => c !== item)
        : [...f.careProvided, item],
    }));

  const save = async () => {
    if (!form.notes.trim()) {
      toast.error("Nursing observation is required");
      return;
    }
    if (form.doctorNotified && !form.notificationReason.trim()) {
      toast.error("Reason for informing the doctor is required");
      return;
    }
    setSaving(true);
    try {
      await ipdService.createNurseNote({
        admission_id: admission.id,
        note_date: istDateStr(),
        note_time: istTimeStr(),
        nurse: nurseName,
        bp: form.bp,
        temp: form.temp,
        pulse: form.pulse,
        spo2: form.spo2,
        respiratory_rate: form.respiratoryRate,
        pain_score: form.painScore === "" ? null : Number(form.painScore),
        oxygen_support: form.oxygenSupport,
        notes: parentNote ? `[Addendum to ${parentNote.noteTime} note] ${form.notes}` : form.notes,
        care_provided: form.careProvided,
        care_details: form.careDetails,
        doctor_notified: form.doctorNotified,
        notification_reason: form.doctorNotified ? form.notificationReason : "",
        notification_time: form.doctorNotified ? form.notificationTime : "",
        notified_doctor: form.doctorNotified ? form.notifiedDoctor : "",
        doctor_instructions: form.doctorNotified ? form.doctorInstructions : "",
        parent_note_id: parentNote?.id ?? null,
      } as any);

      // Routine notes stay silent — only "Doctor informed" raises an alert.
      if (form.doctorNotified && hospitalId) {
        await notificationService.emit({
          hospitalId,
          module: "ipd",
          eventType: "nurse_note_doctor_informed",
          title: `Doctor informed — ${admission.patientName}`,
          message: `${form.notificationReason} (${admission.wardName} / Bed ${admission.bedNumber}, by ${nurseName} at ${form.notificationTime})`,
          level: "alert",
          priority: "high",
          recordType: "ipd_admission",
          recordId: admission.id,
          route: "/ipd",
          targetRoles: ["doctor", "hospital_admin"],
        });
      }

      toast.success(parentNote ? "Addendum saved" : "Nursing note saved");
      onOpenChange(false);
      await onSaved();
    } catch (err: any) {
      toast.error(err.message || "Failed to save nursing note");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-primary" />
            {parentNote ? "Add Addendum / Correction" : "Nursing Note"}
          </DialogTitle>
        </DialogHeader>

        {/* Patient context */}
        <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-sm text-foreground">{admission.patientName}</span>
            <Badge variant="outline" className="text-[10px]">{admission.registrationNumber}</Badge>
            <span className="text-muted-foreground">{admission.wardName} / Bed {admission.bedNumber}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 text-muted-foreground">
            <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {istDisplayDate()} {istTimeStr()}</span>
            <span className="flex items-center gap-1"><User className="h-3 w-3" /> {nurseName}</span>
          </div>
        </div>

        {parentNote && (
          <p className="text-[11px] text-muted-foreground -mt-1">
            Original note by {parentNote.nurse} at {parentNote.noteTime} stays unchanged; this is saved as a separate addendum.
          </p>
        )}

        {/* Vitals */}
        <div className="space-y-2">
          <Label className="text-sm font-semibold flex items-center gap-1.5"><Activity className="h-4 w-4" /> Vital Signs</Label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div><Label className="text-[11px]">BP (mmHg)</Label><Input className="h-9" value={form.bp} onChange={(e) => setForm({ ...form, bp: e.target.value })} placeholder="120/80" inputMode="numeric" /></div>
            <div><Label className="text-[11px]">Pulse (bpm)</Label><Input className="h-9" value={form.pulse} onChange={(e) => setForm({ ...form, pulse: e.target.value })} placeholder="72" inputMode="numeric" /></div>
            <div><Label className="text-[11px]">Temp (°F)</Label><Input className="h-9" value={form.temp} onChange={(e) => setForm({ ...form, temp: e.target.value })} placeholder="98.6" inputMode="decimal" /></div>
            <div><Label className="text-[11px]">SpO₂ (%)</Label><Input className="h-9" value={form.spo2} onChange={(e) => setForm({ ...form, spo2: e.target.value })} placeholder="98" inputMode="numeric" /></div>
            <div><Label className="text-[11px]">Resp. Rate (/min)</Label><Input className="h-9" value={form.respiratoryRate} onChange={(e) => setForm({ ...form, respiratoryRate: e.target.value })} placeholder="18" inputMode="numeric" /></div>
            <div><Label className="text-[11px]">Pain Score (0-10)</Label><Input className="h-9" type="number" min={0} max={10} value={form.painScore} onChange={(e) => setForm({ ...form, painScore: e.target.value })} placeholder="0" /></div>
          </div>
          <div>
            <Label className="text-[11px]">Oxygen Support</Label>
            <Select value={form.oxygenSupport} onValueChange={(v) => setForm({ ...form, oxygenSupport: v })}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>{OXYGEN_OPTIONS.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>

        {/* Observation */}
        <div>
          <Label className="text-sm font-semibold">Nursing Observation *</Label>
          <Textarea
            rows={4}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Record patient's condition, complaints, observations or changes..."
          />
        </div>

        {/* Care provided */}
        <div className="space-y-2">
          <Label className="text-sm font-semibold">Care Provided</Label>
          <div className="flex flex-wrap gap-1.5">
            {CARE_ACTIONS.map((c) => {
              const active = form.careProvided.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggleCare(c)}
                  className={cn(
                    "px-2.5 py-1 rounded-full border text-xs transition-colors",
                    active
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background border-border hover:bg-muted",
                  )}
                >
                  {c}
                </button>
              );
            })}
          </div>
          <Input
            className="h-9"
            value={form.careDetails}
            onChange={(e) => setForm({ ...form, careDetails: e.target.value })}
            placeholder="Additional details (optional)"
          />
        </div>

        {/* Doctor notification */}
        <div className="space-y-2">
          <Label className="text-sm font-semibold flex items-center gap-1.5"><Stethoscope className="h-4 w-4" /> Doctor Notification</Label>
          <div className="flex gap-2">
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                onClick={() => setForm({ ...form, doctorNotified: v, notificationTime: v ? istTimeStr() : form.notificationTime })}
                className={cn(
                  "px-3 py-1.5 rounded-md border text-xs font-medium",
                  form.doctorNotified === v ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border hover:bg-muted",
                )}
              >
                {v ? "Doctor informed" : "Not required"}
              </button>
            ))}
          </div>
          {form.doctorNotified && (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <div>
                <Label className="text-[11px]">Reason / observation *</Label>
                <Textarea rows={2} value={form.notificationReason} onChange={(e) => setForm({ ...form, notificationReason: e.target.value })} placeholder="Why the doctor was informed" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label className="text-[11px]">Time of notification</Label><Input className="h-9" value={form.notificationTime} onChange={(e) => setForm({ ...form, notificationTime: e.target.value })} placeholder="HH:mm" /></div>
                <div>
                  <Label className="text-[11px]">Doctor</Label>
                  {doctors.length ? (
                    <Select value={form.notifiedDoctor} onValueChange={(v) => setForm({ ...form, notifiedDoctor: v })}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select doctor" /></SelectTrigger>
                      <SelectContent>{doctors.map((d) => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}</SelectContent>
                    </Select>
                  ) : (
                    <Input className="h-9" value={form.notifiedDoctor} onChange={(e) => setForm({ ...form, notifiedDoctor: e.target.value })} />
                  )}
                </div>
              </div>
              <div><Label className="text-[11px]">Instructions received</Label><Textarea rows={2} value={form.doctorInstructions} onChange={(e) => setForm({ ...form, doctorInstructions: e.target.value })} /></div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button onClick={save} disabled={saving} className="w-full sm:w-auto">
            {saving ? "Saving..." : parentNote ? "Save Addendum" : "Save Nursing Note"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NurseNotesCard({
  notes,
  onAddAddendum,
  canAddAddendum,
}: {
  notes: NurseNoteRow[];
  onAddAddendum: (note: NurseNoteRow) => void;
  canAddAddendum: boolean;
}) {
  const [openNote, setOpenNote] = useState<NurseNoteRow | null>(null);

  const sorted = useMemo(
    () => [...notes].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")),
    [notes],
  );

  return (
    <>
      <Card className="border border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-info" /> Nursing Notes ({sorted.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {sorted.length === 0 ? (
            <p className="text-sm text-muted-foreground">No nursing notes yet</p>
          ) : (
            <div className="divide-y divide-border">
              {sorted.map((n) => (
                <button
                  key={n.id}
                  onClick={() => setOpenNote(n)}
                  className="w-full text-left py-2.5 flex items-start justify-between gap-3 hover:bg-muted/40 rounded-md px-2 -mx-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">{n.noteTime}</span>
                      <span className="text-xs text-muted-foreground">— {n.nurse}</span>
                      {n.parentNoteId && <Badge variant="outline" className="text-[10px]">Addendum</Badge>}
                      {n.doctorNotified && <Badge variant="outline" className="text-[10px] border-warning/40 text-warning">Doctor informed</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">{n.notes}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 mt-1" />
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!openNote} onOpenChange={(v) => !v && setOpenNote(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {openNote && (
            <>
              <DialogHeader><DialogTitle className="text-base">Nursing Note</DialogTitle></DialogHeader>
              <p className="text-xs text-muted-foreground">
                Entered by <strong className="text-foreground">{openNote.nurse}</strong> • {istDisplayDate(openNote.noteDate)} {openNote.noteTime}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {openNote.bp && <span>BP: <strong>{openNote.bp}</strong></span>}
                {openNote.pulse && <span>Pulse: <strong>{openNote.pulse}</strong></span>}
                {openNote.temp && <span>Temp: <strong>{openNote.temp}</strong></span>}
                {openNote.spo2 && <span>SpO₂: <strong>{openNote.spo2}</strong></span>}
                {openNote.respiratoryRate && <span>RR: <strong>{openNote.respiratoryRate}</strong></span>}
                {openNote.painScore != null && <span>Pain: <strong>{openNote.painScore}/10</strong></span>}
                {openNote.oxygenSupport && <span>O₂: <strong>{openNote.oxygenSupport}</strong></span>}
              </div>
              <div>
                <p className="text-xs font-semibold mb-0.5">Nursing Observation</p>
                <p className="text-sm whitespace-pre-wrap">{openNote.notes}</p>
              </div>
              {!!openNote.careProvided?.length && (
                <div>
                  <p className="text-xs font-semibold mb-1">Care Provided</p>
                  <div className="flex flex-wrap gap-1.5">
                    {openNote.careProvided.map((c) => <Badge key={c} variant="secondary" className="text-[10px]">{c}</Badge>)}
                  </div>
                  {openNote.careDetails && <p className="text-xs text-muted-foreground mt-1">{openNote.careDetails}</p>}
                </div>
              )}
              {openNote.doctorNotified && (
                <div className="rounded-lg border border-warning/30 bg-warning/5 p-2.5 text-xs space-y-1">
                  <p className="font-semibold text-warning">Doctor informed{openNote.notifiedDoctor ? ` — ${openNote.notifiedDoctor}` : ""} {openNote.notificationTime && `at ${openNote.notificationTime}`}</p>
                  {openNote.notificationReason && <p><span className="text-muted-foreground">Reason: </span>{openNote.notificationReason}</p>}
                  {openNote.doctorInstructions && <p><span className="text-muted-foreground">Instructions: </span>{openNote.doctorInstructions}</p>}
                </div>
              )}
              <DialogFooter>
                {canAddAddendum && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => { const n = openNote; setOpenNote(null); onAddAddendum(n); }}
                  >
                    Add Addendum
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
