import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RxMedicineInput } from "@/components/clinic/RxMedicineInput";
import { Plus, Trash2, Pill, AlertTriangle, Pencil, Check, X } from "lucide-react";
import { istDisplayDate } from "@/lib/datetime";
import { toast } from "sonner";
import type { Medicine } from "@/modules/pharmacy/types";

export interface DischargeMedicine {
  medicineId?: string | null;
  name: string;
  dose: string;
  frequency: string;
  duration: string;
  quantity: number;
  unit?: string;
  instructions: string;
}

export interface DischargeFormValue {
  conditionAtDischarge: string;
  conditionOther: string;
  finalDiagnosis: string;
  treatmentSummary: string;
  medicines: DischargeMedicine[];
  followUpDate: string;
  followUpInstructions: string;
  additionalInstructions: string;
}

export const EMPTY_DISCHARGE_FORM: DischargeFormValue = {
  conditionAtDischarge: "",
  conditionOther: "",
  finalDiagnosis: "",
  treatmentSummary: "",
  medicines: [],
  followUpDate: "",
  followUpInstructions: "",
  additionalInstructions: "",
};

export const CONDITION_OPTIONS = ["Stable", "Improved", "Referred", "Against Medical Advice (AMA)", "Other"];

/** Plain-language frequency is primary; the abbreviation is shown as secondary text. */
export const FREQUENCY_OPTIONS: { code: string; label: string; perDay: number }[] = [
  { code: "OD", label: "Once daily", perDay: 1 },
  { code: "BD", label: "Twice daily", perDay: 2 },
  { code: "TDS", label: "Three times daily", perDay: 3 },
  { code: "QID", label: "Four times daily", perDay: 4 },
  { code: "HS", label: "At bedtime", perDay: 1 },
  { code: "SOS", label: "When required", perDay: 0 },
  { code: "STAT", label: "Immediately", perDay: 0 },
];

export const frequencyLabel = (code: string) => FREQUENCY_OPTIONS.find((f) => f.code === code)?.label || code;

const QUICK_QTY = [5, 10, 15, 20, 30];

/** Dose × doses-per-day × days, e.g. 1 tablet × once daily × 5 days = 5. */
function suggestQuantity(dose: string, frequency: string, duration: string): number {
  const perDay = FREQUENCY_OPTIONS.find((f) => f.code === frequency)?.perDay ?? 1;
  const days = parseInt(String(duration || "").replace(/[^0-9]/g, ""), 10);
  const doseUnits = parseFloat(String(dose || "").replace(/[^0-9.]/g, "")) || 1;
  if (!perDay || !days || Number.isNaN(days)) return 0;
  return Math.max(1, Math.min(Math.ceil(doseUnits * perDay * days), 500));
}

const emptyMed = (): DischargeMedicine => ({
  medicineId: null, name: "", dose: "1 tablet", frequency: "OD", duration: "5 days", quantity: 5, unit: "", instructions: "",
});


interface PatientInfo {
  patientName: string;
  registrationNumber: string;
  wardName: string;
  bedNumber: string;
  admittingDoctor: string;
  admissionDate: string;
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  patient: PatientInfo | null;
  initial?: Partial<DischargeFormValue>;
  isDraft?: boolean;
  saving?: boolean;
  onSaveDraft: (v: DischargeFormValue) => void;
  onDischarge: (v: DischargeFormValue) => void;
}

const Info = ({ label, value }: { label: string; value: string }) => (
  <div>
    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
    <p className="text-sm font-medium text-foreground truncate">{value || "—"}</p>
  </div>
);

export function DischargeDialog({ open, onOpenChange, patient, initial, isDraft, saving, onSaveDraft, onDischarge }: Props) {
  const [form, setForm] = useState<DischargeFormValue>(EMPTY_DISCHARGE_FORM);
  const [confirm, setConfirm] = useState(false);
  const [med, setMed] = useState<DischargeMedicine>(emptyMed());
  const [qtyTouched, setQtyTouched] = useState(false);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [reviewed, setReviewed] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ ...EMPTY_DISCHARGE_FORM, ...(initial || {}) });
      setMed(emptyMed());
      setQtyTouched(false);
      setEditIndex(null);
      setReviewed(false);
      setConfirm(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = <K extends keyof DischargeFormValue>(k: K, v: DischargeFormValue[K]) => setForm((f) => ({ ...f, [k]: v }));

  const conditionValid = !!form.conditionAtDischarge && (form.conditionAtDischarge !== "Other" || !!form.conditionOther.trim());
  const medsOk = form.medicines.length === 0 || reviewed;
  const canDischarge = conditionValid && !!form.finalDiagnosis.trim() && medsOk;

  const today = useMemo(() => istDisplayDate(), []);

  /** Keep the suggested quantity in sync until the user overrides it manually. */
  const updateMed = (patch: Partial<DischargeMedicine>) => {
    setMed((m) => {
      const next = { ...m, ...patch };
      if (!qtyTouched && (patch.dose !== undefined || patch.frequency !== undefined || patch.duration !== undefined)) {
        const s = suggestQuantity(next.dose, next.frequency, next.duration);
        if (s) next.quantity = s;
      }
      return next;
    });
  };

  const pickMedicine = (m: Medicine) => {
    updateMed({
      medicineId: m.id,
      name: m.strength ? `${m.name} ${m.strength}` : m.name,
      unit: m.unit || "",
    });
  };

  const isDuplicate = (candidate: DischargeMedicine, ignoreIndex: number | null) =>
    form.medicines.some((x, i) =>
      i !== ignoreIndex &&
      ((candidate.medicineId && x.medicineId === candidate.medicineId) ||
        x.name.trim().toLowerCase() === candidate.name.trim().toLowerCase()));

  const addMedicine = () => {
    const name = med.name.trim();
    if (!name) { toast.error("Select a medicine from the pharmacy list"); return; }
    if (!med.quantity || med.quantity <= 0) { toast.error("Enter a quantity"); return; }
    if (isDuplicate(med, editIndex)) { toast.error("This medicine is already added"); return; }
    setForm((f) => {
      const meds = [...f.medicines];
      const entry = { ...med, name };
      if (editIndex !== null) meds[editIndex] = entry; else meds.push(entry);
      return { ...f, medicines: meds };
    });
    setMed(emptyMed());
    setQtyTouched(false);
    setEditIndex(null);
    setReviewed(false);
  };

  const editMedicine = (i: number) => {
    setMed({ ...emptyMed(), ...form.medicines[i] });
    setEditIndex(i);
    setQtyTouched(true);
    setReviewed(false);
  };

  const removeMedicine = (i: number) => {
    setForm((f) => ({ ...f, medicines: f.medicines.filter((_, x) => x !== i) }));
    if (editIndex === i) { setEditIndex(null); setMed(emptyMed()); setQtyTouched(false); }
    setReviewed(false);
  };


  if (!patient) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Discharge Patient
              {isDraft && <Badge variant="outline" className="text-warning border-warning/40">Draft saved</Badge>}
            </DialogTitle>
            <DialogDescription>Complete the discharge summary. You can save a draft and finish later.</DialogDescription>
          </DialogHeader>

          {/* 1. Patient information (read-only) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-lg border border-border bg-muted/30">
            <Info label="Patient" value={patient.patientName} />
            <Info label="IPD No." value={patient.registrationNumber} />
            <Info label="Ward / Bed" value={`${patient.wardName} / ${patient.bedNumber}`} />
            <Info label="Admitting Doctor" value={patient.admittingDoctor} />
            <Info label="Admission Date" value={patient.admissionDate ? istDisplayDate(patient.admissionDate) : "—"} />
            <Info label="Discharge Date" value={today} />
          </div>

          <div className="space-y-4">
            {/* 2. Condition */}
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>Condition at Discharge *</Label>
                <Select value={form.conditionAtDischarge} onValueChange={(v) => set("conditionAtDischarge", v)}>
                  <SelectTrigger><SelectValue placeholder="Select condition" /></SelectTrigger>
                  <SelectContent>
                    {CONDITION_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {form.conditionAtDischarge === "Other" && (
                <div>
                  <Label>Specify Condition *</Label>
                  <Input value={form.conditionOther} onChange={(e) => set("conditionOther", e.target.value)} placeholder="Describe condition" />
                </div>
              )}
            </div>

            {/* 3. Final diagnosis */}
            <div>
              <Label>Final Diagnosis *</Label>
              <Textarea rows={3} value={form.finalDiagnosis} onChange={(e) => set("finalDiagnosis", e.target.value)} placeholder="Final diagnosis at discharge" />
            </div>

            {/* 4. Treatment summary */}
            <div>
              <Label>Treatment Summary</Label>
              <Textarea rows={4} value={form.treatmentSummary} onChange={(e) => set("treatmentSummary", e.target.value)} placeholder="Course in hospital, treatment given, procedures, response…" />
            </div>

            {/* 5. Discharge medicines */}
            <div className="rounded-lg border border-border p-3 space-y-3">
              <p className="text-sm font-semibold flex items-center gap-2"><Pill className="h-4 w-4 text-primary" /> Discharge Medicines</p>

              {form.medicines.length > 0 && (
                <div className="space-y-1.5">
                  {form.medicines.map((m, i) => (
                    <div key={i} className="flex items-start gap-2 p-2 rounded border border-border bg-muted/20 text-sm">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-foreground">{m.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {[m.dose, m.frequency, m.duration].filter(Boolean).join(" • ") || "—"}
                          {m.instructions ? ` • ${m.instructions}` : ""}
                        </p>
                      </div>
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => set("medicines", form.medicines.filter((_, x) => x !== i))}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-4">
                  <Label className="text-xs">Medicine</Label>
                  <RxMedicineInput value={med.name} onChange={(name) => setMed((m) => ({ ...m, name }))} placeholder="Search medicine…" />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs">Dose</Label>
                  <Input value={med.dose} onChange={(e) => setMed((m) => ({ ...m, dose: e.target.value }))} placeholder="1 tab" />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs">Frequency</Label>
                  <Select value={med.frequency} onValueChange={(v) => setMed((m) => ({ ...m, frequency: v }))}>
                    <SelectTrigger><SelectValue placeholder="BD" /></SelectTrigger>
                    <SelectContent>{FREQUENCIES.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs">Duration</Label>
                  <Input value={med.duration} onChange={(e) => setMed((m) => ({ ...m, duration: e.target.value }))} placeholder="5 days" />
                </div>
                <div className="sm:col-span-2">
                  <Button className="w-full" variant="secondary" onClick={addMedicine} disabled={!med.name.trim()}>
                    <Plus className="h-4 w-4 mr-1" /> Add
                  </Button>
                </div>
                <div className="sm:col-span-12">
                  <Input value={med.instructions} onChange={(e) => setMed((m) => ({ ...m, instructions: e.target.value }))} placeholder="Instructions (after food, at bedtime…)" />
                </div>
              </div>
            </div>

            {/* 6. Follow-up */}
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>Follow-up Date</Label>
                <DateInput value={form.followUpDate} onChange={(v) => set("followUpDate", v)} />
              </div>
              <div>
                <Label>Follow-up Instructions</Label>
                <Input value={form.followUpInstructions} onChange={(e) => set("followUpInstructions", e.target.value)} placeholder="Review in OPD with reports" />
              </div>
            </div>

            {/* 7. Additional instructions */}
            <div>
              <Label>Additional Instructions</Label>
              <Textarea rows={3} value={form.additionalInstructions} onChange={(e) => set("additionalInstructions", e.target.value)} placeholder="Diet, precautions, wound care, warning signs…" />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => onSaveDraft(form)} disabled={saving}>Save Draft</Button>
              <Button variant="destructive" onClick={() => setConfirm(true)} disabled={saving || !canDischarge}>Discharge Patient</Button>
            </div>
          </DialogFooter>
          {!canDischarge && (
            <p className="text-xs text-muted-foreground -mt-2">Condition at discharge and final diagnosis are required to discharge.</p>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmation */}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-destructive" /> Are you sure you want to discharge this patient?</DialogTitle>
            <DialogDescription>The bed will be released and the patient removed from active IPD. All clinical records are kept.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-border bg-muted/30">
            <Info label="Patient" value={patient.patientName} />
            <Info label="IPD No." value={patient.registrationNumber} />
            <Info label="Ward / Bed" value={`${patient.wardName} / ${patient.bedNumber}`} />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirm(false)} disabled={saving}>Cancel</Button>
            <Button variant="destructive" onClick={() => { setConfirm(false); onDischarge(form); }} disabled={saving}>
              {saving ? "Discharging…" : "Yes, Discharge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
