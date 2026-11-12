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
import { Plus, Trash2, Pill, AlertTriangle, Pencil, Check, X, RefreshCw, IndianRupee, CheckCircle2, Circle, ChevronDown, ChevronRight, Receipt } from "lucide-react";
import { istDateStr, istDisplayDate } from "@/lib/datetime";
import { toast } from "sonner";
import type { Medicine } from "@/modules/pharmacy/types";
import type { IpdFinancials } from "@/modules/ipd/dischargeSummary";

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
  dueReason?: string;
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
  /** Read-only financial summary computed from existing billing records. */
  financials?: IpdFinancials | null;
  financialsLoading?: boolean;
  onRefreshFinancials?: () => void;
  /** Opens the IPD Billing workspace so the balance can be collected there. */
  onCollectPayment?: () => void;
  onApprove?: (v: DischargeFormValue) => void;

  /** Builds a treatment-summary draft from the patient's actual IPD records. */
  generateSummary?: () => string;
  onSaveDraft: (v: DischargeFormValue) => void;
  onDischarge: (v: DischargeFormValue) => void;
}

const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

/** Quick follow-up intervals (days) relative to today (IST). */
const FOLLOWUP_PRESETS = [3, 5, 7, 10, 15, 30];

const addDaysIst = (days: number) => {
  const [y, m, d] = istDateStr().split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};

const FOLLOWUP_INSTRUCTION_PRESETS = [
  "Review in OPD with reports",
  "Come with all investigation reports",
  "Suture / dressing removal on follow-up",
  "Repeat blood tests before visit",
  "Continue medicines till follow-up",
  "Report earlier if symptoms worsen",
];

const ADDITIONAL_INSTRUCTION_PRESETS = [
  "Take adequate rest for 7 days",
  "High-protein diet, plenty of fluids",
  "Keep wound clean and dry",
  "Avoid heavy lifting and strenuous activity",
  "Monitor temperature twice daily",
  "Report immediately if fever, bleeding or breathlessness",
];

/** Appends a line to a multi-line field without duplicating it. */
const appendLine = (current: string, line: string) => {
  const lines = current.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.includes(line)) return lines.filter((l) => l !== line).join("\n");
  return [...lines, line].join("\n");
};

const statusStyles: Record<string, string> = {
  PAID: "bg-success/10 text-success border-success/30",
  "PARTIALLY PAID": "bg-warning/10 text-warning border-warning/30",
  DUE: "bg-destructive/10 text-destructive border-destructive/30",
};


const ReviewRow = ({ ok, label, detail }: { ok: boolean; label: string; detail: string }) => (
  <div className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1.5">
    <span className="flex items-center gap-2">
      {ok ? <CheckCircle2 className="h-4 w-4 text-success" /> : <Circle className="h-4 w-4 text-muted-foreground" />}
      {label}
    </span>
    <span className="text-xs text-muted-foreground text-right">{detail}</span>
  </div>
);

const Info = ({ label, value }: { label: string; value: string }) => (
  <div>
    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
    <p className="text-sm font-medium text-foreground truncate">{value || "—"}</p>
  </div>
);

/** Categories that must always appear on the pre-discharge final bill summary. */
const CANONICAL_CATEGORIES = [
  "Diagnostics / Laboratory",
  "Medicines",
  "Doctor / Consultation Charges",
  "Ward / Bed Charges",
  "Other IPD Services",
  "Other Charges",
];

export function DischargeDialog({ open, onOpenChange, patient, initial, isDraft, saving, financials, financialsLoading, onRefreshFinancials, onCollectPayment, onApprove, generateSummary, onSaveDraft, onDischarge }: Props) {
  const [form, setForm] = useState<DischargeFormValue>(EMPTY_DISCHARGE_FORM);
  const [confirm, setConfirm] = useState(false);
  const [med, setMed] = useState<DischargeMedicine>(emptyMed());
  const [qtyTouched, setQtyTouched] = useState(false);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [summaryConfirmed, setSummaryConfirmed] = useState(false);
  const [autoDrafted, setAutoDrafted] = useState(false);
  const [paidOpen, setPaidOpen] = useState(false);
  const [txnOpen, setTxnOpen] = useState(false);

  useEffect(() => {
    if (open) {
      const base = { ...EMPTY_DISCHARGE_FORM, ...(initial || {}) };
      let drafted = false;
      if (!base.treatmentSummary?.trim() && generateSummary) {
        const draft = generateSummary();
        if (draft) { base.treatmentSummary = draft; drafted = true; }
      }
      setForm(base);
      setAutoDrafted(drafted);
      setMed(emptyMed());
      setQtyTouched(false);
      setEditIndex(null);
      setReviewed(false);
      setSummaryConfirmed(false);
      setConfirm(false);
      setPaidOpen(false);
      setTxnOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = <K extends keyof DischargeFormValue>(k: K, v: DischargeFormValue[K]) => setForm((f) => ({ ...f, [k]: v }));

  // IPD records may still be loading when the dialog opens — draft as soon as they arrive.
  useEffect(() => {
    if (!open || !generateSummary || financialsLoading) return;
    setForm((f) => {
      if (f.treatmentSummary.trim()) return f;
      const draft = generateSummary();
      if (!draft) return f;
      setAutoDrafted(true);
      return { ...f, treatmentSummary: draft };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, financialsLoading]);

  const regenerate = () => {
    if (!generateSummary) return;
    const draft = generateSummary();
    if (!draft) { toast.info("No IPD records available to generate a summary yet"); return; }
    set("treatmentSummary", draft);
    setAutoDrafted(true);
    setSummaryConfirmed(false);
    toast.success("Treatment summary regenerated from IPD records");
  };

  const conditionValid = !!form.conditionAtDischarge && (form.conditionAtDischarge !== "Other" || !!form.conditionOther.trim());
  const medsOk = form.medicines.length === 0 || reviewed;
  const summaryOk = !form.treatmentSummary.trim() || summaryConfirmed;
  const canDischarge = conditionValid && !!form.finalDiagnosis.trim() && medsOk && summaryOk;

  /** Ledger lines plus zero rows for any canonical category with no charges yet. */
  const summaryLines = useMemo(() => {
    const lines = financials?.lines ?? [];
    const has = (c: string) => lines.some((l) => l.label.toLowerCase().startsWith(c.toLowerCase().split(" /")[0]));
    const fillers = CANONICAL_CATEGORIES.filter((c) => !has(c)).map((c) => ({ label: c, amount: 0, paid: 0, due: 0 }));
    return [...lines, ...fillers];
  }, [financials]);

  const balanceDue = Math.max(0, Number(financials?.balance || 0));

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

            {/* 4. Treatment summary — auto-drafted from IPD records */}
            <div className="rounded-lg border border-border p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Label className="text-sm font-semibold">Treatment Summary</Label>
                  {autoDrafted && <Badge variant="secondary" className="text-[10px]">Generated from IPD records</Badge>}
                </div>
                {generateSummary && (
                  <Button type="button" size="sm" variant="outline" className="h-7" onClick={regenerate}>
                    <RefreshCw className="h-3.5 w-3.5 mr-1" /> Regenerate
                  </Button>
                )}
              </div>
              <Textarea
                rows={10}
                value={form.treatmentSummary}
                onChange={(e) => { set("treatmentSummary", e.target.value); setSummaryConfirmed(false); }}
                placeholder="Course in hospital, treatment given, procedures, response…"
                className="font-mono text-xs"
              />
              <p className="text-[11px] text-muted-foreground">
                Drafted only from records that exist for this admission. Review, edit or add before confirming — the doctor remains responsible for the final summary.
              </p>
              {!!form.treatmentSummary.trim() && (
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox checked={summaryConfirmed} onCheckedChange={(v) => setSummaryConfirmed(!!v)} />
                  <span>Summary reviewed &amp; confirmed</span>
                </label>
              )}
            </div>

            {/* 5. Discharge medicines */}
            <div className="rounded-lg border border-border p-3 space-y-3">
              <p className="text-sm font-semibold flex items-center gap-2">
                <Pill className="h-4 w-4 text-primary" /> Discharge Medicines
                {form.medicines.length > 0 && <Badge variant="secondary">{form.medicines.length}</Badge>}
              </p>

              {/* Add / edit medicine */}
              <div className="grid sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-5">
                  <Label className="text-xs">Medicine (from pharmacy)</Label>
                  <RxMedicineInput
                    value={med.name}
                    onChange={(name) => updateMed({ name, medicineId: name ? med.medicineId : null })}
                    onPick={pickMedicine}
                    placeholder="Search medicine…"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Label className="text-xs">Dose</Label>
                  <Input value={med.dose} onChange={(e) => updateMed({ dose: e.target.value })} placeholder="1 tablet" />
                </div>
                <div className="sm:col-span-4">
                  <Label className="text-xs">Frequency</Label>
                  <Select value={med.frequency} onValueChange={(v) => updateMed({ frequency: v })}>
                    <SelectTrigger><SelectValue placeholder="Once daily" /></SelectTrigger>
                    <SelectContent>
                      {FREQUENCY_OPTIONS.map((f) => (
                        <SelectItem key={f.code} value={f.code}>
                          {f.label} <span className="text-xs text-muted-foreground">({f.code})</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-3">
                  <Label className="text-xs">Duration</Label>
                  <Input value={med.duration} onChange={(e) => updateMed({ duration: e.target.value })} placeholder="5 days" />
                </div>
                <div className="sm:col-span-3">
                  <Label className="text-xs">Quantity {med.unit ? <span className="text-muted-foreground">({med.unit})</span> : null}</Label>
                  <Input
                    type="number"
                    min={1}
                    value={med.quantity || ""}
                    onChange={(e) => { setQtyTouched(true); setMed((m) => ({ ...m, quantity: Number(e.target.value) || 0 })); }}
                    placeholder="Qty"
                  />
                </div>
                <div className="sm:col-span-6 flex flex-wrap gap-1.5">
                  {QUICK_QTY.map((q) => (
                    <Button
                      key={q}
                      type="button"
                      size="sm"
                      variant={med.quantity === q ? "default" : "outline"}
                      className="h-8 px-3"
                      onClick={() => { setQtyTouched(true); setMed((m) => ({ ...m, quantity: q })); }}
                    >
                      {q}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-3"
                    onClick={() => { setQtyTouched(false); const s = suggestQuantity(med.dose, med.frequency, med.duration); if (s) setMed((m) => ({ ...m, quantity: s })); }}
                  >
                    Suggested
                  </Button>
                </div>
                <div className="sm:col-span-9">
                  <Input value={med.instructions} onChange={(e) => setMed((m) => ({ ...m, instructions: e.target.value }))} placeholder="Instructions (after food, at bedtime…)" />
                </div>
                <div className="sm:col-span-3 flex gap-2">
                  <Button className="flex-1" variant="secondary" onClick={addMedicine} disabled={!med.name.trim()}>
                    {editIndex !== null ? <><Check className="h-4 w-4 mr-1" /> Update</> : <><Plus className="h-4 w-4 mr-1" /> Add Medicine</>}
                  </Button>
                  {editIndex !== null && (
                    <Button variant="ghost" size="icon" onClick={() => { setEditIndex(null); setMed(emptyMed()); setQtyTouched(false); }}>
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Review medicines */}
              {form.medicines.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Review Medicines</p>
                  <div className="overflow-x-auto rounded border border-border">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/40 text-xs text-muted-foreground">
                        <tr>
                          <th className="text-left p-2">Medicine</th>
                          <th className="text-left p-2">Dose</th>
                          <th className="text-left p-2">Frequency</th>
                          <th className="text-left p-2">Duration</th>
                          <th className="text-left p-2">Qty</th>
                          <th className="text-left p-2">Instructions</th>
                          <th className="p-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {form.medicines.map((m, i) => (
                          <tr key={i} className="border-t border-border">
                            <td className="p-2 font-medium text-foreground">{m.name}</td>
                            <td className="p-2">{m.dose || "—"}</td>
                            <td className="p-2">
                              {frequencyLabel(m.frequency)}
                              {m.frequency && <span className="block text-[10px] text-muted-foreground">{m.frequency}</span>}
                            </td>
                            <td className="p-2">{m.duration || "—"}</td>
                            <td className="p-2">{m.quantity || "—"}</td>
                            <td className="p-2 text-muted-foreground">{m.instructions || "—"}</td>
                            <td className="p-2 whitespace-nowrap">
                              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => editMedicine(i)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => removeMedicine(i)}>
                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox checked={reviewed} onCheckedChange={(v) => setReviewed(!!v)} />
                    <span>Medicines Reviewed — confirm discharge medicines</span>
                  </label>
                  <p className="text-[11px] text-muted-foreground">
                    On discharge these medicines are sent to Pharmacy as an order. Stock is deducted only when Pharmacy dispenses.
                  </p>
                </div>
              )}
            </div>



            {/* 6. Follow-up */}
            <div className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <Label>Follow-up Date</Label>
                  <DateInput value={form.followUpDate} onChange={(v) => set("followUpDate", v)} />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {FOLLOWUP_PRESETS.map((d) => {
                      const iso = addDaysIst(d);
                      const active = form.followUpDate === iso;
                      return (
                        <Button
                          key={d}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          className="h-7 px-2 text-xs"
                          onClick={() => set("followUpDate", active ? "" : iso)}
                        >
                          {d} days
                        </Button>
                      );
                    })}
                  </div>
                  {form.followUpDate && (
                    <p className="text-[11px] text-muted-foreground mt-1">Review on {istDisplayDate(form.followUpDate)}</p>
                  )}
                </div>
                <div>
                  <Label>Follow-up Instructions</Label>
                  <Textarea
                    rows={3}
                    value={form.followUpInstructions}
                    onChange={(e) => set("followUpInstructions", e.target.value)}
                    placeholder="Review in OPD with reports"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {FOLLOWUP_INSTRUCTION_PRESETS.map((p) => (
                      <Button
                        key={p}
                        type="button"
                        size="sm"
                        variant={form.followUpInstructions.includes(p) ? "secondary" : "outline"}
                        className="h-7 px-2 text-xs"
                        onClick={() => set("followUpInstructions", appendLine(form.followUpInstructions, p))}
                      >
                        {p}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* 7. Additional instructions */}
            <div>
              <Label>Additional Instructions</Label>
              <Textarea rows={3} value={form.additionalInstructions} onChange={(e) => set("additionalInstructions", e.target.value)} placeholder="Diet, precautions, wound care, warning signs…" />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {ADDITIONAL_INSTRUCTION_PRESETS.map((p) => (
                  <Button
                    key={p}
                    type="button"
                    size="sm"
                    variant={form.additionalInstructions.includes(p) ? "secondary" : "outline"}
                    className="h-7 px-2 text-xs"
                    onClick={() => set("additionalInstructions", appendLine(form.additionalInstructions, p))}
                  >
                    {p}
                  </Button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">Tap a suggestion to add or remove it. Text stays fully editable.</p>
            </div>


            {/* 8. Financial summary — read-only mirror of the IPD Billing ledger */}
            <div className="rounded-lg border border-border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold flex items-center gap-2">
                  <IndianRupee className="h-4 w-4 text-primary" /> IPD Financial Summary
                  {financials?.billNo && <span className="text-xs font-normal text-muted-foreground">({financials.billNo})</span>}
                </p>
                <div className="flex items-center gap-2">
                  {financials && (
                    <Badge variant="outline" className={statusStyles[financials.status]}>{financials.status}</Badge>
                  )}
                  {onRefreshFinancials && (
                    <Button type="button" size="sm" variant="outline" onClick={onRefreshFinancials} disabled={financialsLoading}>
                      <RefreshCw className={`h-3.5 w-3.5 mr-1 ${financialsLoading ? "animate-spin" : ""}`} /> Refresh Billing
                    </Button>
                  )}
                </div>
              </div>
              {financialsLoading && <p className="text-xs text-muted-foreground">Loading charges from billing…</p>}
              {!financialsLoading && !financials && <p className="text-xs text-muted-foreground">No billing records found for this admission.</p>}
              {financials && (
                <div className="text-sm space-y-1">
                  {financials.isEstimate && (
                    <p className="text-[11px] text-warning font-medium">
                      Estimated totals — the IPD billing ledger could not be read. Open IPD Billing to confirm.
                    </p>
                  )}
                  {!financials.isEstimate && (
                    financials.finalized ? (
                      <p className="text-[11px] text-success font-medium">
                        Final bill generated{financials.finalizedAt ? ` on ${istDisplayDate(financials.finalizedAt)}` : ""} — entries locked.
                      </p>
                    ) : (
                      <p className="text-[11px] text-warning font-medium">
                        Final bill pending — discharge can proceed; generate the final bill in IPD Billing.
                      </p>
                    )
                  )}


                  {/* Category-wise Total / Paid / Due — straight from the ledger */}
                  <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 text-xs font-medium text-muted-foreground border-b border-border pb-1">
                    <span>Charge Category</span>
                    <span className="text-right w-20">Total</span>
                    <span className="text-right w-20">Paid</span>
                    <span className="text-right w-20">Due</span>
                  </div>
                  {summaryLines.map((l: any) => {
                    const due = l.due ?? Math.max(l.amount - l.paid, 0);
                    return (
                      <div key={l.label} className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 border-b border-border/60 py-1">
                        <span className="text-muted-foreground">{l.label}{l.note ? ` (${l.note})` : ""}</span>
                        <span className="text-right w-20 font-medium">{money(l.amount)}</span>
                        <span className="text-right w-20 font-medium text-success">{money(l.paid)}</span>
                        <span className={`text-right w-20 font-medium ${due > 0 ? "text-destructive" : ""}`}>{money(due)}</span>
                      </div>
                    );
                  })}

                  <div className="flex justify-between pt-1"><span>Gross Total</span><span className="font-medium">{money(financials.gross)}</span></div>
                  <div className="flex justify-between"><span>Discount</span><span className="font-medium">{money(financials.discount)}</span></div>
                  <div className="flex justify-between border-t border-foreground/30 pt-1 text-base font-bold"><span>Net Payable</span><span>{money(financials.netPayable)}</span></div>
                  <div className="flex justify-between"><span>Advance (unallocated)</span><span className="font-medium">{money(financials.advance + (financials.unallocatedPaid || 0))}</span></div>

                  <button
                    type="button"
                    onClick={() => setPaidOpen((v) => !v)}
                    className="w-full flex justify-between items-center hover:bg-muted/50 rounded px-1 -mx-1 py-0.5"
                  >
                    <span className="flex items-center gap-1">
                      {paidOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      Total Paid
                    </span>
                    <span className="font-medium text-success">{money(financials.amountPaid)}</span>
                  </button>
                  {paidOpen && (
                    <div className="rounded-md bg-muted/40 p-2 space-y-1 text-xs">
                      <p className="font-semibold text-[11px] tracking-wide text-muted-foreground">PAYMENT BREAKDOWN</p>
                      {financials.lines.filter((l) => l.paid > 0).map((l) => (
                        <div key={l.label} className="flex justify-between">
                          <span className="text-muted-foreground">{l.label}</span>
                          <span className="font-medium">{money(l.paid)}</span>
                        </div>
                      ))}
                      {(financials.advance + (financials.unallocatedPaid || 0)) > 0 && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Advance / on account (not allocated)</span>
                          <span className="font-medium">{money(financials.advance + (financials.unallocatedPaid || 0))}</span>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-border pt-1 font-semibold">
                        <span>Total Paid</span><span>{money(financials.amountPaid)}</span>
                      </div>
                      {!!financials.transactions?.length && (
                        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 mt-1" onClick={() => setTxnOpen(true)}>
                          <Receipt className="h-3.5 w-3.5 mr-1" /> View Payment Transactions
                        </Button>
                      )}
                    </div>
                  )}

                  <div className="flex justify-between">
                    <span>Balance Due</span>
                    <span className={financials.balance > 0 ? "font-bold text-destructive" : "font-medium text-success"}>{money(financials.balance)}</span>
                  </div>
                  {balanceDue > 0 && onCollectPayment && (
                    <Button type="button" size="sm" className="w-full mt-1" onClick={onCollectPayment}>
                      <IndianRupee className="h-4 w-4 mr-1" /> Collect Payment in IPD Billing
                    </Button>
                  )}
                  <p className="text-[11px] text-muted-foreground pt-1">
                    Read-only view of the IPD Billing ledger for this admission. Charges, discounts, advances and payments are managed in IPD Billing.
                    Payments collected at another counter keep their original source and reference; unallocated money stays an advance.
                  </p>
                </div>
              )}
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
            <p className="text-xs text-muted-foreground -mt-2">
              {!conditionValid || !form.finalDiagnosis.trim()
                ? "Condition at discharge and final diagnosis are required to discharge."
                : !summaryOk
                  ? "Confirm the treatment summary before discharging."
                  : "Tick “Medicines Reviewed” to confirm the discharge medicines."}
            </p>
          )}

        </DialogContent>
      </Dialog>

      {/* Final review */}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-destructive" /> Final review before discharge</DialogTitle>
            <DialogDescription>The bed will be released and the patient removed from active IPD. All clinical records are kept.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-border bg-muted/30">
            <Info label="Patient" value={patient.patientName} />
            <Info label="IPD No." value={patient.registrationNumber} />
            <Info label="Ward / Bed" value={`${patient.wardName} / ${patient.bedNumber}`} />
          </div>
          <div className="space-y-1.5 text-sm">
            <ReviewRow ok={!!form.finalDiagnosis.trim() && summaryOk} label="Clinical Summary" detail={form.finalDiagnosis.trim() ? "Diagnosis & summary confirmed" : "Pending"} />
            <ReviewRow ok={medsOk} label="Discharge Medicines" detail={form.medicines.length ? `${form.medicines.length} medicine(s) reviewed` : "None prescribed"} />
            <ReviewRow ok label="Follow-up" detail={form.followUpDate ? istDisplayDate(form.followUpDate) : "No date set"} />
            <ReviewRow
              ok
              label="Financial Summary"
              detail={financials ? `${financials.status} · Net ${money(financials.netPayable)} · Balance ${money(financials.balance)}` : "No billing records"}
            />
          </div>
          {balanceDue > 0 && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2.5 space-y-1">
              <p className="text-sm font-bold text-destructive">Balance Due: {money(balanceDue)}</p>
              <p className="text-[11px] text-muted-foreground">
                Discharging never collects this money. Collect it in IPD Billing, or discharge with the due left open on the ledger.
              </p>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirm(false)} disabled={saving}>Cancel</Button>
            {balanceDue > 0 ? (
              <>
                {onCollectPayment && (
                  <Button variant="default" onClick={() => { setConfirm(false); onCollectPayment(); }} disabled={saving}>
                    <IndianRupee className="h-4 w-4 mr-1" /> Collect Payment
                  </Button>
                )}
                <Input aria-label="Reason for discharge with due" placeholder="Administrator's reason for discharge with due" value={form.dueReason || ""} onChange={(e) => set("dueReason", e.target.value)} />
                <Button variant="destructive" onClick={() => { setConfirm(false); onDischarge(form); }} disabled={saving || !form.dueReason?.trim()}>
                  {saving ? "Discharging…" : "Discharge With Due"}
                </Button>
              </>
            ) : (
              <Button variant="destructive" onClick={() => { setConfirm(false); onDischarge(form); }} disabled={saving}>
                {saving ? "Discharging…" : "Confirm & Discharge Patient"}
              </Button>
            )}
          </DialogFooter>
          {onApprove && <Button variant="outline" disabled={saving || !canDischarge || !form.treatmentSummary.trim()} onClick={() => onApprove(form)}>Doctor sign-off &amp; approval</Button>}
        </DialogContent>
      </Dialog>

      {/* Payment transaction history — read-only ledger view */}
      <Dialog open={txnOpen} onOpenChange={setTxnOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Receipt className="h-4 w-4 text-primary" /> Payment Transactions</DialogTitle>
            <DialogDescription>Every receipt recorded against this admission, with its original source.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground border-b border-border">
                <tr className="text-left">
                  <th className="py-1.5 pr-2">Date / time</th>
                  <th className="py-1.5 pr-2">Source</th>
                  <th className="py-1.5 pr-2">Allocated to</th>
                  <th className="py-1.5 pr-2">Mode</th>
                  <th className="py-1.5 pr-2">Reference</th>
                  <th className="py-1.5 pr-2">Staff</th>
                  <th className="py-1.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(financials?.transactions || []).map((t) => (
                  <tr key={t.id} className="border-b border-border/60">
                    <td className="py-1.5 pr-2 whitespace-nowrap">{istDisplayDate(t.paidAt)} {new Date(t.paidAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="py-1.5 pr-2">{t.sourceModule || "IPD Billing"}</td>
                    <td className="py-1.5 pr-2">{t.allocationCategory || (t.kind === "advance" ? "Advance (unallocated)" : "On account")}</td>
                    <td className="py-1.5 pr-2">{t.paymentMode}</td>
                    <td className="py-1.5 pr-2 font-mono text-[11px]">{t.referenceNo || "—"}</td>
                    <td className="py-1.5 pr-2">{t.receivedByName || "—"}</td>
                    <td className="py-1.5 text-right font-medium">{money(t.amount)}</td>
                  </tr>
                ))}
                {!financials?.transactions?.length && (
                  <tr><td colSpan={7} className="py-3 text-center text-muted-foreground">No payments recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTxnOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
