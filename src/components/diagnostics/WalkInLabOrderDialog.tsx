import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, UserPlus, X, IndianRupee, FlaskConical, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSearchPatients, useCreatePatient } from "@/modules/patients/hooks";
import { patientService } from "@/modules/patients/services";
import { useCreateLabOrder } from "@/modules/diagnostics/hooks";
import type { LabTestCatalogItem } from "@/modules/diagnostics/types";
import type { Patient } from "@/modules/patients/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: LabTestCatalogItem[];
  onCreated?: () => void;
}

type Mode = "search" | "new";

export function WalkInLabOrderDialog({ open, onOpenChange, catalog, onCreated }: Props) {
  const [mode, setMode] = useState<Mode>("search");
  const [patientQuery, setPatientQuery] = useState("");
  const [patient, setPatient] = useState<Patient | null>(null);
  const [newPatient, setNewPatient] = useState({ name: "", mobile: "", age: "", gender: "Male", address: "" });
  const [registering, setRegistering] = useState(false);

  const [testQuery, setTestQuery] = useState("");
  const [selectedTests, setSelectedTests] = useState<LabTestCatalogItem[]>([]);

  const [referredBy, setReferredBy] = useState("");
  const [referralNotes, setReferralNotes] = useState("");
  const [paymentMode, setPaymentMode] = useState<"Cash" | "UPI" | "Card" | "Credit">("Cash");
  const [sampleType, setSampleType] = useState<string>("Auto");
  const [discount, setDiscount] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data: searchResults = [], isFetching: searching } = useSearchPatients(patientQuery.trim());
  const createPatient = useCreatePatient();
  const createLabOrder = useCreateLabOrder();

  const testResults = useMemo(() => {
    const q = testQuery.trim().toLowerCase();
    if (!q) return [];
    return (catalog || [])
      .filter((t) => t.name?.toLowerCase().includes(q))
      .filter((t) => !selectedTests.some((s) => s.id === t.id))
      .slice(0, 8);
  }, [catalog, testQuery, selectedTests]);

  const gross = selectedTests.reduce((sum, t) => sum + (Number(t.price) || 0), 0);
  const discountVal = Math.min(Math.max(Number(discount) || 0, 0), gross);
  const netAmount = gross - discountVal;

  const reset = () => {
    setMode("search");
    setPatientQuery("");
    setPatient(null);
    setNewPatient({ name: "", mobile: "", age: "", gender: "Male", address: "" });
    setTestQuery("");
    setSelectedTests([]);
    setReferredBy("");
    setReferralNotes("");
    setPaymentMode("Cash");
    setDiscount("");
  };

  const close = (v: boolean) => {
    if (!v) reset();
    onOpenChange(v);
  };

  const handleRegister = async () => {
    if (!newPatient.name.trim()) { toast.error("Patient name is required"); return; }
    if (!/^\d{10}$/.test(newPatient.mobile.trim())) { toast.error("Enter a valid 10-digit mobile number"); return; }
    setRegistering(true);
    try {
      const registrationNumber = await patientService.generateRegistrationNumber();
      const created = await createPatient.mutateAsync({
        registrationNumber,
        name: newPatient.name.trim(),
        mobile: newPatient.mobile.trim(),
        dob: null,
        age: newPatient.age ? Number(newPatient.age) : null,
        gender: newPatient.gender as Patient["gender"],
        emergencyContact: "",
        bloodGroup: "",
        address: newPatient.address.trim(),
        chronicConditions: "",
      } as any);
      setPatient(created);
      setMode("search");
      toast.success(`Registered ${created.name} — ${created.registrationNumber}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to register patient");
    } finally {
      setRegistering(false);
    }
  };

  const handleSubmit = async () => {
    if (!patient) { toast.error("Select or register a patient first"); return; }
    if (selectedTests.length === 0) { toast.error("Select at least one test"); return; }
    setSubmitting(true);
    const ratio = gross > 0 ? netAmount / gross : 1;
    try {
      for (const t of selectedTests) {
        await createLabOrder.mutateAsync({
          appointment_id: null,
          testName: t.name,
          category: t.category,
          priority: "Routine",
          status: "Ordered",
          price: Math.round((Number(t.price) || 0) * ratio),
          payment_status: paymentMode === "Credit" ? "Credit" : "Paid",
          payment_mode: paymentMode,
          clinical_notes: referralNotes.trim(),
          ordered_by: referredBy.trim() || "Walk-in (Self)",
          patientName: patient.name,
          patientRegNo: patient.registrationNumber,
          patientAge: patient.age ?? null,
          patientGender: patient.gender ?? null,
          patientMobile: patient.mobile ?? null,
          patientAddress: patient.address ?? null,
          patient_source: "Walk-in",
          ...(sampleType !== "Auto" ? { sample_type: sampleType } : {}),
          ordered_at: new Date().toISOString(),
          sample_collected_at: null,
          completed_at: null,
          report_notes: "",
        } as any);
      }
      toast.success(`${selectedTests.length} walk-in lab order(s) created for ${patient.name}`);
      onCreated?.();
      close(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to create lab orders");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-primary" /> Walk-in Lab Test
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* ─── Patient ─── */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">Patient</Label>
              <Button
                type="button" size="sm" variant="ghost"
                onClick={() => { setMode(mode === "new" ? "search" : "new"); setPatient(null); }}
              >
                <UserPlus className="h-3.5 w-3.5 mr-1" />
                {mode === "new" ? "Search existing" : "Register new"}
              </Button>
            </div>

            {patient ? (
              <div className="flex items-center justify-between rounded-md border border-primary/30 bg-primary/5 p-3">
                <div className="text-sm">
                  <p className="font-medium">{patient.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {patient.registrationNumber} · {patient.age ?? "—"} yrs · {patient.gender} · {patient.mobile}
                  </p>
                </div>
                <Button size="icon" variant="ghost" onClick={() => setPatient(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : mode === "search" ? (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={patientQuery}
                    onChange={(e) => setPatientQuery(e.target.value)}
                    placeholder="Search by name, mobile or registration no..."
                    className="pl-9"
                  />
                </div>
                {patientQuery.trim().length >= 2 && (
                  <div className="max-h-48 overflow-y-auto rounded-md border divide-y">
                    {searching && <p className="p-3 text-xs text-muted-foreground">Searching...</p>}
                    {!searching && searchResults.length === 0 && (
                      <p className="p-3 text-xs text-muted-foreground">No patients found. Register a new patient.</p>
                    )}
                    {searchResults.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => { setPatient(p); setPatientQuery(""); }}
                        className="w-full text-left p-2.5 hover:bg-muted/60 transition-colors"
                      >
                        <p className="text-sm font-medium">{p.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {p.registrationNumber} · {p.mobile} · {p.age ?? "—"} yrs · {p.gender}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <Label className="text-xs">Full name *</Label>
                  <Input value={newPatient.name} onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })} placeholder="Patient name" />
                </div>
                <div>
                  <Label className="text-xs">Mobile *</Label>
                  <Input
                    value={newPatient.mobile} inputMode="numeric" maxLength={10}
                    onChange={(e) => setNewPatient({ ...newPatient, mobile: e.target.value.replace(/\D/g, "") })}
                    placeholder="10-digit mobile"
                  />
                </div>
                <div>
                  <Label className="text-xs">Age</Label>
                  <Input
                    value={newPatient.age} inputMode="numeric"
                    onChange={(e) => setNewPatient({ ...newPatient, age: e.target.value.replace(/\D/g, "").slice(0, 3) })}
                    placeholder="Years"
                  />
                </div>
                <div>
                  <Label className="text-xs">Gender</Label>
                  <Select value={newPatient.gender} onValueChange={(v) => setNewPatient({ ...newPatient, gender: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Male">Male</SelectItem>
                      <SelectItem value="Female">Female</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Address</Label>
                  <Input value={newPatient.address} onChange={(e) => setNewPatient({ ...newPatient, address: e.target.value })} placeholder="Address" />
                </div>
                <div className="col-span-2">
                  <Button type="button" onClick={handleRegister} disabled={registering} className="w-full">
                    {registering ? "Registering..." : "Register & Continue"}
                  </Button>
                </div>
              </div>
            )}
          </section>

          {/* ─── Tests ─── */}
          <section className="space-y-2">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Tests</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={testQuery} onChange={(e) => setTestQuery(e.target.value)} placeholder="Search test catalog..." className="pl-9" />
            </div>
            {testResults.length > 0 && (
              <div className="max-h-44 overflow-y-auto rounded-md border divide-y">
                {testResults.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => { setSelectedTests((prev) => [...prev, t]); setTestQuery(""); }}
                    className="w-full flex items-center justify-between p-2.5 hover:bg-muted/60 transition-colors text-left"
                  >
                    <span className="text-sm">{t.name} <span className="text-xs text-muted-foreground">· {t.category}</span></span>
                    <span className="text-xs font-medium">₹{Number(t.price || 0).toLocaleString("en-IN")}</span>
                  </button>
                ))}
              </div>
            )}
            {selectedTests.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {selectedTests.map((t) => (
                  <Badge key={t.id} variant="secondary" className="gap-1">
                    {t.name} · ₹{Number(t.price || 0).toLocaleString("en-IN")}
                    <button type="button" onClick={() => setSelectedTests((prev) => prev.filter((s) => s.id !== t.id))}>
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </section>

          {/* ─── Referral ─── */}
          <section className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Referred by (paper prescription)</Label>
              <Input value={referredBy} onChange={(e) => setReferredBy(e.target.value)} placeholder="Dr. name / clinic" />
            </div>
            <div>
              <Label className="text-xs">Discount (₹)</Label>
              <Input
                value={discount} inputMode="numeric"
                onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0"
              />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Sample type</Label>
              <Select value={sampleType} onValueChange={setSampleType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["Auto", "Blood", "Serum", "Plasma", "Urine", "Stool", "Swab", "Sputum", "Tissue", "Imaging"].map((s) => (
                    <SelectItem key={s} value={s}>{s === "Auto" ? "Auto (from test category)" : s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Prescription / referral notes</Label>
              <Textarea
                value={referralNotes} onChange={(e) => setReferralNotes(e.target.value)}
                placeholder="Paper prescription reference, clinical notes..." rows={2}
              />
            </div>
          </section>

          {/* ─── Payment ─── */}
          <section className="space-y-2">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Payment</Label>
            <div className="grid grid-cols-4 gap-2">
              {(["Cash", "UPI", "Card", "Credit"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMode(m)}
                  className={cn(
                    "rounded-md border py-2 text-sm transition-colors",
                    paymentMode === m ? "border-primary bg-primary/10 text-primary font-medium" : "hover:bg-muted/60"
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-1">
              <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>₹{gross.toLocaleString("en-IN")}</span></div>
              {discountVal > 0 && (
                <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span>− ₹{discountVal.toLocaleString("en-IN")}</span></div>
              )}
              <div className="flex justify-between font-semibold">
                <span>Net payable</span>
                <span className="text-primary flex items-center"><IndianRupee className="h-3.5 w-3.5" />{netAmount.toLocaleString("en-IN")}</span>
              </div>
            </div>
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={submitting || !patient || selectedTests.length === 0}>
            <CheckCircle2 className="h-4 w-4 mr-1.5" />
            {submitting
              ? "Creating..."
              : paymentMode === "Credit"
                ? `Bill ₹${netAmount.toLocaleString("en-IN")} to Credit & Create`
                : `Collect ₹${netAmount.toLocaleString("en-IN")} & Create Order`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}