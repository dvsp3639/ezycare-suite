import { useState, useMemo, useRef, useEffect } from "react";
import { istDateStr, istDisplayDate, istDisplayDateTime } from "@/lib/datetime";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { PatientSearchSelect, type SelectablePatient } from "@/components/common/PatientSearchSelect";
import {
  BedDouble, Search, Plus, User, Phone, Stethoscope, FileText, ArrowLeftRight,
  IndianRupee, Clock, CheckCircle, AlertTriangle, Edit, Trash2, Eye, Activity,
  ClipboardList, Pill, Scissors, Microscope, Receipt, ChevronRight, Printer,
  UserPlus, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  bedStatusColors, wardTypeColors,
  type Ward, type Bed, type BedStatus, type IPDAdmission, type AdmissionStatus,
  type DoctorVisitNote, type NurseNote, type MedicineEntry, type SurgicalEntry,
  type DiagnosticEntry, type BedTransfer, type DischargeSummary,
} from "@/data/mockIPDData";
import { useWardsBeds } from "@/contexts/WardsBedContext";
import { useAdmissions } from "@/modules/ipd/hooks";
import { ipdService } from "@/modules/ipd/services";
import { usePatients } from "@/modules/patients/hooks";
import { useStaffMembers } from "@/modules/staff/hooks";
import { useHospitalProfile } from "@/modules/diagnostics/useHospitalProfile";
import { buildLetterhead, printHtmlDocument } from "@/lib/letterhead";
import { useAuth } from "@/contexts/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import {
  VISIT_TEMPLATES, GENERAL_NOTES_TEMPLATE, templateForSpecialty, buildTemplateText,
  type VisitTemplate,
} from "@/modules/ipd/visitTemplates";
import { NurseNoteDialog, NurseNotesCard, type NurseNoteRow } from "@/components/ipd/NurseNoteDialog";
import { IpdMedicationOrderDialog, IpdMedicationOrdersCard } from "@/components/ipd/IpdMedicationOrderDialog";
import { SurgicalCaseDialog, SurgicalCasesCard } from "@/components/ipd/SurgicalCase";
import { IpdLabOrderDialog, IpdLabOrdersCard } from "@/components/ipd/IpdLabOrderDialog";
import { ipdLabService } from "@/modules/ipd/labs";
import { DischargeDialog, EMPTY_DISCHARGE_FORM, CONDITION_OPTIONS, frequencyLabel, type DischargeFormValue, type DischargeMedicine } from "@/components/ipd/DischargeDialog";
import { prescriptionOrderService } from "@/modules/pharmacy/prescriptionOrders";
import { fetchDischargeContext, computeFinancials, buildTreatmentSummary, loadBillFinancials, type IpdFinancials } from "@/modules/ipd/dischargeSummary";
import { IpdBillingPanel } from "@/components/ipd/IpdBillingPanel";
import { ipdBillingService } from "@/modules/ipd/billing";
import { IpdMonitoring } from "@/components/ipd/IpdMonitoring";
import { IpdReconciliation } from "@/components/ipd/IpdReconciliation";



import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";




const admissionStatusColors: Record<AdmissionStatus, string> = {
  Active: "bg-success/10 text-success border-success/30",
  Discharged: "bg-info/10 text-info border-info/30",
  LAMA: "bg-warning/10 text-warning border-warning/30",
  Expired: "bg-destructive/10 text-destructive border-destructive/30",
};

const QUICK_INSTRUCTIONS = [
  { icon: "🚫", text: "NPO (Nil per oral)" },
  { icon: "🩺", text: "Vitals 4 hourly" },
  { icon: "💧", text: "IV fluids as advised" },
  { icon: "🛌", text: "Strict bed rest" },
  { icon: "🚶", text: "Ambulation as tolerated" },
  { icon: "🍲", text: "Diet as tolerated" },
  { icon: "🧻", text: "Monitor intake/output" },
  { icon: "💊", text: "SOS medications as needed" },
  { icon: "✅", text: "Continue current medications" },
  { icon: "🩹", text: "Wound dressing" },
  { icon: "🌬️", text: "Maintain SpO2 > 92%" },
  { icon: "🌡️", text: "Temperature monitoring" },
  { icon: "🥣", text: "Light diet" },
  { icon: "🍚", text: "Soft diet" },
  { icon: "🧂", text: "Salt restriction" },
  { icon: "🍰", text: "Sugar restriction" },
  { icon: "🌙", text: "Night observations" },
  { icon: "☀️", text: "Morning rounds" },
];

const IPD = () => {
  const { wards, beds, setBeds } = useWardsBeds();
  const { data: dbAdmissions, refetch: refetchAdmissions } = useAdmissions();
  const { data: patientsData } = usePatients();
  const { data: staffData } = useStaffMembers();
  const { roles, profile } = useAuth();
  const hospitalId = roles?.[0]?.hospital_id || "";
  const queryClient = useQueryClient();
  const dbPatients = patientsData || [];
  const dbDoctors = (staffData || []).filter((s: any) => s.role === "Doctor" || s.designation?.toLowerCase().includes("doctor")).map((s: any) => ({ id: s.id, name: s.name, specialization: s.specialization || "" }));

  const [activeTab, setActiveTab] = useState("admissions");
  const [admissions, setAdmissions] = useState<IPDAdmission[]>([]);
  const [doctorNotes, setDoctorNotes] = useState<DoctorVisitNote[]>([]);
  const [nurseNotes, setNurseNotes] = useState<NurseNoteRow[]>([]);
  const [medicineEntries, setMedicineEntries] = useState<MedicineEntry[]>([]);
  const [surgicalEntries, setSurgicalEntries] = useState<SurgicalEntry[]>([]);
  const [diagnosticEntries, setDiagnosticEntries] = useState<DiagnosticEntry[]>([]);
  const [bedTransfers, setBedTransfers] = useState<BedTransfer[]>([]);
  const [dischargeSummaries, setDischargeSummaries] = useState<DischargeSummary[]>([]);

  useEffect(() => {
    if (dbAdmissions) {
      setAdmissions(dbAdmissions.map((a: any) => ({
        id: a.id, admissionNumber: a.admissionNumber, patientId: a.patientId || a.id, patientName: a.patientName,
        registrationNumber: a.registrationNumber, age: a.age || 0,
        gender: a.gender || "", contactNumber: a.contactNumber || "",
        referredBy: a.referredBy || "", admittingDoctor: a.admittingDoctor,
        department: a.department || "", diagnosis: a.diagnosis || "",
        wardId: a.wardId || "", wardName: a.wardName || "",
        bedId: a.bedId || "", bedNumber: a.bedNumber || "",
        admissionDate: a.admissionDate, dischargeDate: a.dischargeDate,
        status: a.status, emergencyContact: a.emergencyContact || "",
        insuranceInfo: a.insuranceInfo || "",
      })));
    }
  }, [dbAdmissions]);

  // Filters
  const [admSearch, setAdmSearch] = useState("");
  const [admStatusFilter, setAdmStatusFilter] = useState("Active");
  const [selectedAdmission, setSelectedAdmission] = useState<IPDAdmission | null>(null);
  const [bedWardFilter, setBedWardFilter] = useState("all");
  const [bedStatusFilter, setBedStatusFilter] = useState("all");

  // Load sub-entries from DB when an admission is selected
  useEffect(() => {
    if (!selectedAdmission) return;
    const admId = selectedAdmission.id;
    Promise.all([
      ipdService.getDoctorNotes(admId),
      ipdService.getNurseNotes(admId),
      ipdService.getMedicineEntries(admId),
      ipdService.getSurgicalEntries(admId),
      ipdService.getDiagnosticEntries(admId),
      ipdService.getBedTransfers(admId),
      ipdService.getDischargeSummary(admId),
    ]).then(([dn, nn, me, se, de, bt, ds]) => {
      setDoctorNotes(dn.map((n: any) => ({ id: n.id, admissionId: n.admissionId, date: n.visitDate, time: n.visitTime, doctor: n.doctor, notes: n.notes, instructions: n.instructions, signedAt: n.signedAt })));
      setNurseNotes(nn as any);
      setMedicineEntries(me.map((m: any) => ({ id: m.id, admissionId: m.admissionId, date: m.entryDate, medicineName: m.medicineName, dosage: m.dosage, frequency: m.frequency, quantity: m.quantity, unitPrice: m.unitPrice, total: m.total })));
      setSurgicalEntries(se.map((s: any) => ({ id: s.id, admissionId: s.admissionId, date: s.entryDate, procedureName: s.procedureName, surgeon: s.surgeon, notes: s.notes, cost: s.cost })));
      setDiagnosticEntries(de.map((d: any) => ({ id: d.id, admissionId: d.admissionId, date: d.entryDate, testName: d.testName, cost: d.cost, result: d.result })));
      setBedTransfers(bt.map((t: any) => ({ id: t.id, admissionId: t.admissionId, patientName: t.patientName, fromWard: t.fromWard, fromBed: t.fromBed, toWard: t.toWard, toBed: t.toBed, reason: t.reason, transferDate: t.transferDate, transferredBy: t.transferredBy, notes: t.notes } as any)));
      if (ds) {
        const d = ds as any;
        setDischargeSummaries((prev) => [...prev.filter((x: any) => x.admissionId !== d.admissionId), d]);
      }

    }).catch(() => toast.error("Could not load all clinical records. Reopen the admission to retry."));
  }, [selectedAdmission?.id]);

  // Dialogs
  const [showAdmitDialog, setShowAdmitDialog] = useState(false);
  const [showDoctorNoteDialog, setShowDoctorNoteDialog] = useState(false);
  const [showNurseNoteDialog, setShowNurseNoteDialog] = useState(false);
  const [showMedicineDialog, setShowMedicineDialog] = useState(false);
  const [medOrderToken, setMedOrderToken] = useState(0);
  const [showSurgicalDialog, setShowSurgicalDialog] = useState(false);
  const [surgicalToken, setSurgicalToken] = useState(0);
  const [showDiagnosticDialog, setShowDiagnosticDialog] = useState(false);
  const [labToken, setLabToken] = useState(0);
  const [showBedTransferDialog, setShowBedTransferDialog] = useState(false);
  const [showDischargeDialog, setShowDischargeDialog] = useState(false);
  const [showBillDialog, setShowBillDialog] = useState(false);
  const [showBedAllocateDialog, setShowBedAllocateDialog] = useState(false);
  const [showDischargeSummaryDialog, setShowDischargeSummaryDialog] = useState(false);
  const [selectedBed, setSelectedBed] = useState<Bed | null>(null);
  const [viewingDischarge, setViewingDischarge] = useState<DischargeSummary | null>(null);

  // Print ref
  const printRef = useRef<HTMLDivElement>(null);
  const { data: hospitalProfile } = useHospitalProfile();

  // Forms
  const [admitForm, setAdmitForm] = useState<Partial<IPDAdmission>>({});
  const [admitWardId, setAdmitWardId] = useState<string>("");
  const [admitBedId, setAdmitBedId] = useState<string>("");
  const [admitAutoAssign, setAdmitAutoAssign] = useState(false);
  const [noteForm, setNoteForm] = useState({ doctor: "", notes: "", instructions: "" });
  const [noteTemplateKey, setNoteTemplateKey] = useState<string>(GENERAL_NOTES_TEMPLATE.key);
  const [customInstruction, setCustomInstruction] = useState("");
  const [showCustomInstruction, setShowCustomInstruction] = useState(false);

  const [addendumParent, setAddendumParent] = useState<NurseNoteRow | null>(null);
  const [diagForm, setDiagForm] = useState({ testName: "", cost: 0 });
  const [transferForm, setTransferForm] = useState({ toWard: "", toBed: "", reason: "", notes: "" });
  const [transferring, setTransferring] = useState(false);
  const [dischargeForm, setDischargeForm] = useState<DischargeFormValue>(EMPTY_DISCHARGE_FORM);
  const [discharging, setDischarging] = useState(false);

  const [allocateForm, setAllocateForm] = useState({ patientId: "", admittingDoctor: "", department: "", diagnosis: "", referredBy: "", insuranceInfo: "" });
  const [allocatePatient, setAllocatePatient] = useState<SelectablePatient | null>(null);
  const [admitPatient, setAdmitPatient] = useState<SelectablePatient | null>(null);

  // ──── Computed ────
  const filteredAdmissions = useMemo(() => admissions.filter((a) => {
    const matchSearch = !admSearch || a.patientName.toLowerCase().includes(admSearch.toLowerCase()) || a.registrationNumber.toLowerCase().includes(admSearch.toLowerCase());
    const matchStatus = admStatusFilter === "all" || a.status === admStatusFilter;
    return matchSearch && matchStatus;
  }), [admissions, admSearch, admStatusFilter]);

  const activeAdmissions = admissions.filter((a) => a.status === "Active");
  const totalBeds = beds.length;
  const occupiedBeds = beds.filter((b) => b.status === "Occupied").length;
  const availableBeds = beds.filter((b) => b.status === "Available").length;

  // Get entries for selected admission
  const admDoctorNotes = selectedAdmission ? doctorNotes.filter((n) => n.admissionId === selectedAdmission.id) : [];
  const admNurseNotes = selectedAdmission ? nurseNotes.filter((n) => n.admissionId === selectedAdmission.id) : [];
  const admMedicines = selectedAdmission ? medicineEntries.filter((m) => m.admissionId === selectedAdmission.id) : [];
  const admSurgicals = selectedAdmission ? surgicalEntries.filter((s) => s.admissionId === selectedAdmission.id) : [];
  const admDiagnostics = selectedAdmission ? diagnosticEntries.filter((d) => d.admissionId === selectedAdmission.id) : [];
  const admTransfers = selectedAdmission ? bedTransfers.filter((t) => t.admissionId === selectedAdmission.id) : [];
  const admDischarge = selectedAdmission ? dischargeSummaries.find((d) => d.admissionId === selectedAdmission.id) : undefined;

  // ─── Discharge register: finalised summaries joined to their admission (single source of truth) ───
  const { data: finalDischarges = [], isFetching: dischargeRegisterLoading } = useQuery({
    queryKey: ["ipd", "discharge-register"],
    queryFn: () => ipdService.getFinalDischargeSummaries(),
  });

  const dischargeRegister = useMemo(() => {
    const mapAdmission = (a: any): IPDAdmission | undefined => a ? ({
      id: a.id, admissionNumber: a.admissionNumber, patientId: a.patientId || a.id, patientName: a.patientName,
      registrationNumber: a.registrationNumber, age: a.age || 0, gender: a.gender || "",
      contactNumber: a.contactNumber || "", referredBy: a.referredBy || "",
      admittingDoctor: a.admittingDoctor, department: a.department || "", diagnosis: a.diagnosis || "",
      wardId: a.wardId || "", wardName: a.wardName || "", bedId: a.bedId || "", bedNumber: a.bedNumber || "",
      admissionDate: a.admissionDate, dischargeDate: a.dischargeDate, status: a.status,
      emergencyContact: a.emergencyContact || "", insuranceInfo: a.insuranceInfo || "",
    } as IPDAdmission) : undefined;

    const rows = (finalDischarges as any[]).map((ds) => {
      const adm = admissions.find((a) => a.id === ds.admissionId) || mapAdmission(ds.admission);
      return {
        key: ds.id,
        summary: ds,
        admission: adm,
        missing: false,
        dischargeDate: ds.dischargedAt || ds.dischargeDate || adm?.dischargeDate || null,
      };
    });

    // Data-integrity: discharged admissions with no finalised summary must still be visible.
    const covered = new Set(rows.map((r) => r.summary.admissionId));
    for (const adm of admissions) {
      if (adm.status === "Discharged" && !covered.has(adm.id)) {
        rows.push({ key: `missing-${adm.id}`, summary: null as any, admission: adm, missing: true, dischargeDate: adm.dischargeDate });
      }
    }
    return rows.sort((a, b) => new Date(b.dischargeDate || 0).getTime() - new Date(a.dischargeDate || 0).getTime());
  }, [finalDischarges, admissions]);

  // Lab orders raised from this admission (shared Diagnostics engine).
  const { data: admLabOrders = [] } = useQuery({
    queryKey: ["ipd", "lab-orders", selectedAdmission?.id, labToken],
    queryFn: () => ipdLabService.getAdmissionLabOrders(selectedAdmission!.id),
    enabled: !!selectedAdmission?.id,
    refetchInterval: 15000,
  });
  // Only tests still pending block re-ordering; completed/cancelled tests may be repeated.
  const orderedLabNames = useMemo(
    () =>
      new Set(
        (admLabOrders as any[])
          .filter((o) => ["Ordered", "Sample Collected", "In Progress"].includes(o.status))
          .map((o) => (o.testName || "").toLowerCase()),
      ),
    [admLabOrders],
  );



  // Bill calculation
  const billBreakdown = useMemo(() => {
    if (!selectedAdmission) return null;
    const ward = wards.find((w) => w.id === selectedAdmission.wardId);
    const admDate = new Date(selectedAdmission.admissionDate);
    const endDate = selectedAdmission.dischargeDate ? new Date(selectedAdmission.dischargeDate) : new Date();
    const days = Math.max(1, Math.ceil((endDate.getTime() - admDate.getTime()) / (1000 * 60 * 60 * 24)));
    const wardCharges = days * (ward?.chargePerDay || 0);
    const medTotal = admMedicines.reduce((s, m) => s + m.total, 0);
    const surgTotal = admSurgicals.reduce((s, m) => s + m.cost, 0);
    const diagTotal = admDiagnostics.reduce((s, m) => s + m.cost, 0);
    return { days, wardCharges, medTotal, surgTotal, diagTotal, grandTotal: wardCharges + medTotal + surgTotal + diagTotal };
  }, [selectedAdmission, admMedicines, admSurgicals, admDiagnostics, wards]);

  // ─── Discharge: records-driven clinical draft + read-only financials ───
  const { data: dischargeCtx, isFetching: dischargeCtxLoading } = useQuery({
    queryKey: ["ipd", "discharge-context", selectedAdmission?.id, showDischargeDialog],
    queryFn: () =>
      fetchDischargeContext({
        id: selectedAdmission!.id,
        patientId: selectedAdmission!.patientId,
        patientName: selectedAdmission!.patientName,
        registrationNumber: selectedAdmission!.registrationNumber,
        admissionDate: selectedAdmission!.admissionDate,
        dischargeDate: selectedAdmission!.dischargeDate,
      }),
    enabled: !!selectedAdmission?.id && showDischargeDialog,
  });

  const legacyEntries = useMemo(
    () => ({
      medicines: admMedicines.map((m) => ({ medicineName: m.medicineName, total: m.total })),
      surgicals: admSurgicals.map((s) => ({ procedureName: s.procedureName, cost: s.cost })),
      diagnostics: admDiagnostics.map((d) => ({ testName: d.testName, cost: d.cost, result: (d as any).result })),
    }),
    [admMedicines, admSurgicals, admDiagnostics],
  );

  // Authoritative billing numbers: the same running IPD bill the Billing screen uses.
  const wardChargePerDay = useMemo(
    () => wards.find((w) => w.id === selectedAdmission?.wardId)?.chargePerDay || 0,
    [wards, selectedAdmission?.wardId],
  );

  const { data: billFinancials, isFetching: billFinancialsLoading, refetch: refetchBillFinancials } = useQuery({
    queryKey: ["ipd", "bill-financials", selectedAdmission?.id, showDischargeDialog, wardChargePerDay],
    queryFn: () =>
      loadBillFinancials(
        {
          id: selectedAdmission!.id,
          patientId: selectedAdmission!.patientId,
          patientName: selectedAdmission!.patientName,
          registrationNumber: selectedAdmission!.registrationNumber,
          admissionDate: selectedAdmission!.admissionDate,
          dischargeDate: selectedAdmission!.dischargeDate,
          wardName: selectedAdmission!.wardName,
          bedNumber: selectedAdmission!.bedNumber,
        },
        { wardChargePerDay },
      ),
    enabled: !!selectedAdmission?.id && showDischargeDialog,
    // Never show stale financials: always re-read the ledger when discharge opens.
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
  });

  // Billing status of the selected admission — drives the Bill button label.
  const { data: billStatus } = useQuery({
    queryKey: ["ipd", "bill-status", selectedAdmission?.id, showBillDialog],
    queryFn: () => ipdBillingService.statusForAdmission(selectedAdmission!.id),
    enabled: !!selectedAdmission?.id,
    staleTime: 0,
  });




  const dischargeFinancials: IpdFinancials | null = useMemo(() => {
    if (billFinancials) return billFinancials;
    // Fallback only when the authoritative bill could not be loaded.
    if (!dischargeCtx || !selectedAdmission || !billBreakdown) return null;
    return computeFinancials(dischargeCtx, {
      days: billBreakdown.days,
      wardChargePerDay,
      wardName: selectedAdmission.wardName,
      legacy: legacyEntries,
    });
  }, [billFinancials, dischargeCtx, selectedAdmission, billBreakdown, wardChargePerDay, legacyEntries]);


  const generateTreatmentSummary = () => {
    if (!selectedAdmission || !dischargeCtx) return "";
    return buildTreatmentSummary({
      admission: {
        id: selectedAdmission.id,
        patientName: selectedAdmission.patientName,
        registrationNumber: selectedAdmission.registrationNumber,
        admissionDate: selectedAdmission.admissionDate,
        dischargeDate: selectedAdmission.dischargeDate,
        diagnosis: selectedAdmission.diagnosis,
        admittingDoctor: selectedAdmission.admittingDoctor,
        wardName: selectedAdmission.wardName,
        bedNumber: selectedAdmission.bedNumber,
      },
      doctorNotes: admDoctorNotes.map((n) => ({ date: n.date, doctor: n.doctor, notes: n.notes, instructions: n.instructions, signedAt: n.signedAt })),
      nurseNotes: admNurseNotes as any[],
      transfers: admTransfers.map((t) => ({ fromWard: t.fromWard, fromBed: t.fromBed, toWard: t.toWard, toBed: t.toBed, transferDate: t.transferDate, reason: t.reason })),
      ctx: dischargeCtx,
      legacy: legacyEntries,
    });
  };

  // Bill for any admission (for discharge summary view)
  const getBillForAdmission = (adm: IPDAdmission) => {
    const ward = wards.find((w) => w.id === adm.wardId);
    const admDate = new Date(adm.admissionDate);
    const endDate = adm.dischargeDate ? new Date(adm.dischargeDate) : new Date();
    const days = Math.max(1, Math.ceil((endDate.getTime() - admDate.getTime()) / (1000 * 60 * 60 * 24)));
    const wardCharges = days * (ward?.chargePerDay || 0);
    const meds = medicineEntries.filter((m) => m.admissionId === adm.id);
    const surgs = surgicalEntries.filter((s) => s.admissionId === adm.id);
    const diags = diagnosticEntries.filter((d) => d.admissionId === adm.id);
    const medTotal = meds.reduce((s, m) => s + m.total, 0);
    const surgTotal = surgs.reduce((s, m) => s + m.cost, 0);
    const diagTotal = diags.reduce((s, m) => s + m.cost, 0);
    return { days, wardCharges, medTotal, surgTotal, diagTotal, grandTotal: wardCharges + medTotal + surgTotal + diagTotal, meds, surgs, diags };
  };

  // ──── Handlers ────
  const handleBedClick = (bed: Bed) => {
    if (bed.status === "Available") {
      setSelectedBed(bed);
      setAllocateForm({ patientId: "", admittingDoctor: "", department: "", diagnosis: "", referredBy: "", insuranceInfo: "" });
      setAllocatePatient(null);
      setShowBedAllocateDialog(true);
    } else if (bed.status === "Occupied" && bed.admissionId) {
      const adm = admissions.find((a) => a.id === bed.admissionId);
      if (adm) {
        setSelectedAdmission(adm);
        setActiveTab("daily-entries");
      }
    }
  };

  const admissionInFlight = useRef(false);
  const [admitting, setAdmitting] = useState(false);
  const admissionRetry = useRef<{ signature: string; key: string } | null>(null);
  const admissionKey = (patientId: string, bedId: string) => {
    const signature = `${patientId}:${bedId}`;
    if (admissionRetry.current?.signature !== signature) admissionRetry.current = { signature, key: crypto.randomUUID() };
    return admissionRetry.current.key;
  };

  const handleAllocateBed = async () => {
    if (admissionInFlight.current) return;
    if (!selectedBed || !allocateForm.patientId || !allocateForm.admittingDoctor) {
      toast.error("Patient and doctor are required"); return;
    }
    const patient: any = allocatePatient || dbPatients.find((p: any) => p.id === allocateForm.patientId);
    const ward = wards.find((w) => w.id === selectedBed.wardId);
    if (!patient || !ward) { toast.error("Select a valid patient and ward"); return; }
    admissionInFlight.current = true; setAdmitting(true);

    try {
      const created = await ipdService.createAdmission({
        patient_id: patient.id, patient_name: patient.name,
        registration_number: patient.registrationNumber, age: patient.age ?? null,
        gender: patient.gender, contact_number: patient.mobile, referred_by: allocateForm.referredBy,
        admitting_doctor: allocateForm.admittingDoctor, department: allocateForm.department || "General Medicine",
        diagnosis: allocateForm.diagnosis || "", ward_id: ward.id, ward_name: ward.name,
        bed_id: selectedBed.id, bed_number: selectedBed.bedNumber,
        status: "Active", emergency_contact: patient.emergencyContact, insurance_info: allocateForm.insuranceInfo || "",
      } as any, admissionKey(patient.id, selectedBed.id));
      await refetchAdmissions();
      queryClient.invalidateQueries({ queryKey: ["ipd"] });
      setBeds((prev) => prev.map((b) => b.id === selectedBed.id ? { ...b, status: "Occupied" as BedStatus, patientId: patient.id, patientName: patient.name, admissionId: created.id } : b));
      admissionRetry.current = null;
      toast.success(`${patient.name} admitted to ${ward.name} - ${selectedBed.bedNumber}`);
      setShowBedAllocateDialog(false);
      setSelectedBed(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to admit patient");
    } finally { admissionInFlight.current = false; setAdmitting(false); }
  };

  const handleAdmit = async () => {
    if (admissionInFlight.current) return;
    if (!admitForm.patientId || !admitForm.admittingDoctor) {
      toast.error("Patient and doctor are required"); return;
    }
    // Resolve the bed: explicit selection, or auto-assign for emergency admits
    let availableBed: Bed | undefined;
    if (admitAutoAssign) {
      availableBed = beds.find((b) => b.status === "Available" && (!admitWardId || b.wardId === admitWardId))
        || beds.find((b) => b.status === "Available");
    } else {
      availableBed = beds.find((b) => b.id === admitBedId && b.status === "Available");
      if (!availableBed) { toast.error("Please select an available bed."); return; }
    }
    if (!availableBed) { toast.error("No beds available. Please free up a bed first."); return; }

    const patient: any = admitPatient || dbPatients.find((p: any) => p.id === admitForm.patientId);
    const ward = wards.find((w) => w.id === availableBed.wardId);
    if (!patient || !ward) return;

    admissionInFlight.current = true; setAdmitting(true);

    try {
      const created = await ipdService.createAdmission({
        patient_id: patient.id, patient_name: patient.name,
        registration_number: patient.registrationNumber, age: patient.age ?? null,
        gender: patient.gender, contact_number: patient.mobile, referred_by: admitForm.referredBy || "",
        admitting_doctor: admitForm.admittingDoctor, department: admitForm.department || "General Medicine",
        diagnosis: admitForm.diagnosis || "", ward_id: ward.id, ward_name: ward.name,
        bed_id: availableBed.id, bed_number: availableBed.bedNumber,
        status: "Active", emergency_contact: patient.emergencyContact, insurance_info: admitForm.insuranceInfo || "",
      } as any, admissionKey(patient.id, availableBed.id));
      await refetchAdmissions();
      queryClient.invalidateQueries({ queryKey: ["ipd"] });
      setBeds((prev) => prev.map((b) => b.id === availableBed.id ? { ...b, status: "Occupied" as BedStatus, patientId: patient.id, patientName: patient.name, admissionId: created.id } : b));
      toast.success(`${patient.name} admitted — assigned to ${ward.name} / ${availableBed.bedNumber}.`);
    } catch (err: any) {
      toast.error(err.message || "Failed to admit patient");
      return;
    } finally { admissionInFlight.current = false; setAdmitting(false); }
    admissionRetry.current = null;
    setShowAdmitDialog(false);
    setAdmitForm({}); setAdmitPatient(null);
    setAdmitBedId("");
    setAdmitWardId("");
    setAdmitAutoAssign(false);
  };

  // ─── Doctor Visit Note: specialty-aware smart templates ───
  const doctorSpecialty = useMemo(() => {
    const match = dbDoctors.find((d: any) => d.name === noteForm.doctor);
    return match?.specialization || selectedAdmission?.department || "";
  }, [dbDoctors, noteForm.doctor, selectedAdmission?.department]);

  const suggestedTemplate = useMemo(() => templateForSpecialty(doctorSpecialty), [doctorSpecialty]);
  const activeTemplate: VisitTemplate =
    noteTemplateKey === GENERAL_NOTES_TEMPLATE.key
      ? GENERAL_NOTES_TEMPLATE
      : VISIT_TEMPLATES.find((t) => t.key === noteTemplateKey) || GENERAL_NOTES_TEMPLATE;

  const applyTemplate = (tpl: VisitTemplate) => {
    setNoteTemplateKey(tpl.key);
    const scaffold = buildTemplateText(tpl);
    setNoteForm((prev) => {
      const isScaffoldOnly =
        !prev.notes.trim() ||
        prev.notes === buildTemplateText(activeTemplate) ||
        VISIT_TEMPLATES.some((t) => prev.notes === buildTemplateText(t));
      return isScaffoldOnly ? { ...prev, notes: scaffold } : prev;
    });
  };

  const openDoctorNoteDialog = () => {
    const fallbackDoctor =
      dbDoctors.find((d: any) => d.name === selectedAdmission?.admittingDoctor)?.name ||
      dbDoctors.find((d: any) => d.name === profile?.full_name)?.name ||
      selectedAdmission?.admittingDoctor ||
      profile?.full_name ||
      "";
    const spec =
      dbDoctors.find((d: any) => d.name === fallbackDoctor)?.specialization ||
      selectedAdmission?.department ||
      "";
    const tpl = templateForSpecialty(spec);
    setNoteTemplateKey(tpl.key);
    setNoteForm({ doctor: fallbackDoctor, notes: buildTemplateText(tpl), instructions: "" });
    setCustomInstruction("");
    setShowCustomInstruction(false);
    setShowDoctorNoteDialog(true);
  };

  const handleDoctorChange = (name: string) => {
    const spec = dbDoctors.find((d: any) => d.name === name)?.specialization || selectedAdmission?.department || "";
    const tpl = templateForSpecialty(spec);
    setNoteForm((prev) => {
      const isScaffoldOnly =
        !prev.notes.trim() || VISIT_TEMPLATES.some((t) => prev.notes === buildTemplateText(t));
      return { ...prev, doctor: name, notes: isScaffoldOnly ? buildTemplateText(tpl) : prev.notes };
    });
    setNoteTemplateKey(tpl.key);
  };


  const selectedInstructions = useMemo(
    () => noteForm.instructions.split("\n").map((s) => s.trim()).filter(Boolean),
    [noteForm.instructions]
  );

  const setInstructionLines = (lines: string[]) =>
    setNoteForm((prev) => ({ ...prev, instructions: lines.join("\n") }));

  const toggleQuickInstruction = (text: string) => {
    setNoteForm((prev) => {
      const lines = prev.instructions.split("\n").map((s) => s.trim()).filter(Boolean);
      const exists = lines.some((l) => l.toLowerCase() === text.toLowerCase());
      const next = exists ? lines.filter((l) => l.toLowerCase() !== text.toLowerCase()) : [...lines, text];
      return { ...prev, instructions: next.join("\n") };
    });
  };

  const removeInstruction = (text: string) =>
    setInstructionLines(selectedInstructions.filter((l) => l.toLowerCase() !== text.toLowerCase()));

  const addCustomInstruction = () => {
    const val = customInstruction.trim();
    if (!val) return;
    if (!selectedInstructions.some((l) => l.toLowerCase() === val.toLowerCase())) {
      setInstructionLines([...selectedInstructions, val]);
    }
    setCustomInstruction("");
    setShowCustomInstruction(false);
  };


  const handleAddDoctorNote = async () => {
    const filled = noteForm.notes.replace(/^[^\n:]+:\s*$/gm, "").trim();
    if (!selectedAdmission || !filled) { toast.error("Notes required"); return; }

    try {
      await ipdService.createDoctorNote({
        admission_id: selectedAdmission.id, visit_date: istDateStr(),
        visit_time: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
        doctor: noteForm.doctor || "Dr. Unknown", notes: noteForm.notes, instructions: noteForm.instructions,
      } as any);
      const dn = await ipdService.getDoctorNotes(selectedAdmission.id);
      setDoctorNotes(dn.map((n: any) => ({ id: n.id, admissionId: n.admissionId, date: n.visitDate, time: n.visitTime, doctor: n.doctor, notes: n.notes, instructions: n.instructions, signedAt: n.signedAt })));
      toast.success("Doctor note added");
    } catch (err: any) { toast.error(err.message || "Failed"); }
    setShowDoctorNoteDialog(false);
    setNoteForm({ doctor: "", notes: "", instructions: "" });
    setNoteTemplateKey(GENERAL_NOTES_TEMPLATE.key);

  };

  const reloadNurseNotes = async () => {
    if (!selectedAdmission) return;
    const nn = await ipdService.getNurseNotes(selectedAdmission.id);
    setNurseNotes(nn as any);
  };



  const handleAddDiagnostic = async () => {
    if (!selectedAdmission || !diagForm.testName) { toast.error("Test name required"); return; }
    try {
      await ipdService.createDiagnosticEntry({
        admission_id: selectedAdmission.id, entry_date: istDateStr(),
        test_name: diagForm.testName, cost: diagForm.cost,
      } as any);
      const de = await ipdService.getDiagnosticEntries(selectedAdmission.id);
      setDiagnosticEntries(de.map((d: any) => ({ id: d.id, admissionId: d.admissionId, date: d.entryDate, testName: d.testName, cost: d.cost, result: d.result })));
      toast.success("Diagnostic entry added");
    } catch (err: any) { toast.error(err.message || "Failed"); }
    setShowDiagnosticDialog(false);
    setDiagForm({ testName: "", cost: 0 });
  };

  const handleBedTransfer = async () => {
    if (!selectedAdmission || !transferForm.toBed) { toast.error("Select destination bed"); return; }
    const destBed = beds.find((b) => b.id === transferForm.toBed);
    const destWard = wards.find((w) => w.id === destBed?.wardId);
    if (!destBed || !destWard) return;

    const oldBedId = selectedAdmission.bedId;
    setTransferring(true);
    try {
      const res = await ipdService.transferBed({
        admissionId: selectedAdmission.id,
        toBedId: destBed.id,
        reason: transferForm.reason,
        notes: transferForm.notes,
      });
      setBeds((prev) => prev.map((b) => {
        if (b.id === oldBedId) return { ...b, status: "Available" as BedStatus, patientId: undefined, patientName: undefined, admissionId: undefined };
        if (b.id === destBed.id) return { ...b, status: "Occupied" as BedStatus, patientId: selectedAdmission.patientId, patientName: selectedAdmission.patientName, admissionId: selectedAdmission.id };
        return b;
      }));
      const patch = { wardId: res.ward_id, wardName: res.ward_name, bedId: res.bed_id, bedNumber: res.bed_number };
      setAdmissions((prev) => prev.map((a) => a.id === selectedAdmission.id ? { ...a, ...patch } : a));
      setSelectedAdmission((prev) => prev ? { ...prev, ...patch } : null);
      const bt = await ipdService.getBedTransfers(selectedAdmission.id);
      setBedTransfers(bt.map((t: any) => ({ id: t.id, admissionId: t.admissionId, patientName: t.patientName, fromWard: t.fromWard, fromBed: t.fromBed, toWard: t.toWard, toBed: t.toBed, reason: t.reason, transferDate: t.transferDate, transferredBy: t.transferredBy, notes: t.notes } as any)));
      toast.success("Patient transferred successfully.");
      setShowBedTransferDialog(false);
      setTransferForm({ toWard: "", toBed: "", reason: "", notes: "" });
    } catch (err: any) {
      toast.error(err.message || "Transfer failed");
    } finally {
      setTransferring(false);
    }
  };

  const dischargePayload = (f: DischargeFormValue) => ({
    condition_at_discharge: f.conditionAtDischarge === "Other" ? f.conditionOther : f.conditionAtDischarge,
    final_diagnosis: f.finalDiagnosis,
    treatment_summary: f.treatmentSummary,
    follow_up_date: f.followUpDate || "",
    follow_up_instructions: f.followUpInstructions,
    additional_instructions: f.additionalInstructions,
    due_reason: f.dueReason || "",
    discharge_medicines: f.medicines,
    medications_on_discharge: f.medicines
      .map((m) => [m.name, m.dose, frequencyLabel(m.frequency), m.duration, m.quantity ? `Qty ${m.quantity}` : "", m.instructions].filter(Boolean).join(" — "))
      .join("\n"),
    // Financial figures are read-only and come from existing billing records.
    total_bill: dischargeFinancials?.netPayable ?? billBreakdown?.grandTotal ?? 0,
    paid_amount: dischargeFinancials?.amountPaid ?? 0,
    payment_status: dischargeFinancials?.status === "PAID" ? "Paid" : dischargeFinancials?.status === "PARTIALLY PAID" ? "Partial" : "Pending",
  });


  const refreshDischargeSummary = async (admissionId: string) => {
    const ds: any = await ipdService.getDischargeSummary(admissionId);
    if (!ds) return;
    setDischargeSummaries((prev) => {
      const next = prev.filter((x: any) => x.admissionId !== admissionId);
      return [...next, ds as any];
    });
  };

  const handleSaveDischargeDraft = async (f: DischargeFormValue) => {
    if (!selectedAdmission) return;
    setDischarging(true);
    try {
      await ipdService.saveDischarge({ admissionId: selectedAdmission.id, payload: dischargePayload(f), finalize: false });
      await refreshDischargeSummary(selectedAdmission.id);
      setDischargeForm(f);
      toast.success("Draft saved");
      setShowDischargeDialog(false);
    } catch (err: any) { toast.error(err.message || "Could not save draft"); }
    finally { setDischarging(false); }
  };

  const dischargeInFlight = useRef(false);
  const handleApproveDischarge = async (f: DischargeFormValue) => {
    if (!selectedAdmission || dischargeInFlight.current) return;
    dischargeInFlight.current = true; setDischarging(true);
    try {
      await ipdService.approveDischarge(selectedAdmission.id, dischargePayload(f));
      await refreshDischargeSummary(selectedAdmission.id);
      toast.success("Doctor approval recorded; finalize billing before completing discharge");
    } catch (error: any) { toast.error(error.message || "Discharge approval failed"); }
    finally { dischargeInFlight.current = false; setDischarging(false); }
  };

  const handleDischarge = async (f: DischargeFormValue) => {
    if (!selectedAdmission || dischargeInFlight.current) return;
    dischargeInFlight.current = true;
    setDischarging(true);
    try {
      const res = await ipdService.saveDischarge({ admissionId: selectedAdmission.id, payload: dischargePayload(f), finalize: true });

      await refetchAdmissions();
      await refreshDischargeSummary(selectedAdmission.id);
      await queryClient.invalidateQueries({ queryKey: ["ipd", "discharge-register"] });
      const bedId = selectedAdmission.bedId;
      setBeds((prev) => prev.map((b) => b.id === bedId ? { ...b, status: "Available" as BedStatus, patientId: undefined, patientName: undefined, admissionId: undefined } : b));
      setSelectedAdmission((prev) => prev ? { ...prev, status: "Discharged", dischargeDate: res.discharge_date } : null);
      toast.success("Patient discharged successfully");
      setShowDischargeDialog(false);
      setDischargeForm(EMPTY_DISCHARGE_FORM);
    } catch (err: any) { toast.error(err.message || "Discharge failed"); }
    finally { dischargeInFlight.current = false; setDischarging(false); }
  };

  const openDischargeDialog = () => {
    const d: any = admDischarge;
    if (d) {
      const cond = d.conditionAtDischarge || "";
      const known = CONDITION_OPTIONS.includes(cond);
      setDischargeForm({
        conditionAtDischarge: cond ? (known ? cond : "Other") : "",
        conditionOther: cond && !known ? cond : "",
        finalDiagnosis: d.finalDiagnosis || "",
        treatmentSummary: d.treatmentSummary || "",
        medicines: (d.dischargeMedicines || []) as DischargeMedicine[],
        followUpDate: d.followUpDate || "",
        followUpInstructions: d.followUpInstructions || "",
        additionalInstructions: d.additionalInstructions || "",
      });
    } else {
      setDischargeForm(EMPTY_DISCHARGE_FORM);
    }
    setShowDischargeDialog(true);
  };


  const handlePrintDischarge = () => {
    if (!printRef.current) return;
    const lh = buildLetterhead(hospitalProfile as any, { title: "Discharge Summary", module: "ipd" });
    const html = `
      <html><head><title>Discharge Summary</title>
      <style>
        ${lh.styles}
        h1 { font-size: 20px; margin-bottom: 4px; }
        h2 { font-size: 16px; color: #444; border-bottom: 2px solid #0066cc; padding-bottom: 4px; margin-top: 24px; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .label { font-size: 11px; color: #666; text-transform: uppercase; letter-spacing: 0.5px; }
        .value { font-size: 13px; font-weight: 600; }
        .section { margin-bottom: 16px; }
        .bill-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 13px; border-bottom: 1px solid #eee; }
        .bill-total { font-weight: bold; font-size: 15px; border-top: 2px solid #333; padding-top: 8px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
        th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
        th { background: #f5f5f5; font-weight: 600; }
      </style></head><body><div class="lh-doc">
      ${lh.header}
      ${printRef.current.innerHTML}
      ${lh.footer}
      </div></body></html>
    `;
    printHtmlDocument(html, { title: "Discharge Summary", closeAfter: true });
  };

  const availableBedsForTransfer = selectedAdmission ? beds.filter((b) => b.status === "Available" && b.id !== selectedAdmission.bedId) : [];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto animate-fade-in">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-display font-bold text-foreground flex items-center gap-2">
            <BedDouble className="h-5 w-5 text-primary" /> In-Patient Department (IPD)
          </h1>
          <p className="text-sm text-muted-foreground">Admissions, bed management, daily entries & discharge</p>
        </div>
        <Button size="sm" onClick={() => { setShowAdmitDialog(true); setAdmitForm({}); setAdmitPatient(null); }}>
          <Plus className="h-4 w-4 mr-1" /> Quick Admit
        </Button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <StatCard label="Active Patients" value={activeAdmissions.length} icon={<User className="h-4 w-4" />} accent="text-primary" />
        <StatCard label="Total Beds" value={totalBeds} icon={<BedDouble className="h-4 w-4" />} accent="text-info" />
        <StatCard label="Occupied" value={occupiedBeds} icon={<Activity className="h-4 w-4" />} accent="text-warning" />
        <StatCard label="Available" value={availableBeds} icon={<CheckCircle className="h-4 w-4" />} accent="text-success" />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-4 flex-wrap">
          <TabsTrigger value="admissions"><ClipboardList className="h-4 w-4 mr-1" /> Admissions</TabsTrigger>
          <TabsTrigger value="beds"><BedDouble className="h-4 w-4 mr-1" /> Bed Management</TabsTrigger>
          <TabsTrigger value="daily-entries"><FileText className="h-4 w-4 mr-1" /> Daily Entries</TabsTrigger>
          <TabsTrigger value="discharge"><Receipt className="h-4 w-4 mr-1" /> Discharge</TabsTrigger>
        </TabsList>

        {/* ════════ ADMISSIONS TAB ════════ */}
        <TabsContent value="admissions">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={admSearch} onChange={(e) => setAdmSearch(e.target.value)} placeholder="Search patient name or reg no..." className="pl-9 h-9" />
            </div>
            <Select value={admStatusFilter} onValueChange={setAdmStatusFilter}>
              <SelectTrigger className="w-[180px] h-9"><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Active">Active Admissions</SelectItem>
                <SelectItem value="Discharged">Discharged</SelectItem>
                <SelectItem value="all">All Admissions</SelectItem>
                <SelectItem value="LAMA">LAMA</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Patient</TableHead>
                  <TableHead>Reg No.</TableHead>
                  <TableHead>Doctor</TableHead>
                  <TableHead>Ward / Bed</TableHead>
                  <TableHead>Diagnosis</TableHead>
                  <TableHead>Admitted</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAdmissions.map((adm) => (
                  <TableRow key={adm.id} className="hover:bg-muted/30 cursor-pointer" onClick={() => { setSelectedAdmission(adm); setActiveTab("daily-entries"); }}>
                    <TableCell className="font-medium">{adm.patientName}<span className="block text-xs text-muted-foreground">{adm.admissionNumber || `Legacy ${adm.id.slice(0, 8).toUpperCase()}`}</span></TableCell>
                    <TableCell className="text-xs text-muted-foreground">{adm.registrationNumber}</TableCell>
                    <TableCell className="text-sm">{adm.admittingDoctor}</TableCell>
                    <TableCell className="text-sm">{adm.wardName} / {adm.bedNumber}</TableCell>
                    <TableCell className="text-sm max-w-[150px] truncate">{adm.diagnosis}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{istDisplayDateTime(adm.admissionDate)}</TableCell>
                    <TableCell><Badge variant="outline" className={cn("text-xs", admissionStatusColors[adm.status])}>{adm.status}</Badge></TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); setSelectedAdmission(adm); setActiveTab("daily-entries"); }} title="View">
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {adm.status !== "Discharged" && (
                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Transfer Bed" onClick={(e) => { e.stopPropagation(); setSelectedAdmission(adm); setTransferForm({ toWard: "", toBed: "", reason: "", notes: "" }); setShowBedTransferDialog(true); }}>
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {filteredAdmissions.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No admissions found</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {roles.some(r => r.role === "hospital_admin" || r.role === "super_admin") && <IpdReconciliation onOpenAdmission={(id) => { const a = admissions.find(a => a.id === id); if (a) { setSelectedAdmission(a); setActiveTab("daily-entries"); } }} />}
        </TabsContent>

        {/* ════════ BED MANAGEMENT TAB ════════ */}
        <TabsContent value="beds">
          <div className="flex flex-wrap items-center gap-3 mb-5">
            <Select value={bedWardFilter} onValueChange={setBedWardFilter}>
              <SelectTrigger className="w-[200px] h-9"><SelectValue placeholder="Filter by ward" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Wards</SelectItem>
                {wards.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={bedStatusFilter} onValueChange={setBedStatusFilter}>
              <SelectTrigger className="w-[170px] h-9"><SelectValue placeholder="Bed Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="Available">Available</SelectItem>
                <SelectItem value="Occupied">Occupied</SelectItem>
                <SelectItem value="Under Maintenance">Maintenance</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center gap-4 ml-auto">
              {(["Available", "Occupied", "Under Maintenance"] as BedStatus[]).map((s) => (
                <div key={s} className="flex items-center gap-1.5 text-xs">
                  <div className={cn("w-3 h-3 rounded-full border", bedStatusColors[s])} />
                  <span className="text-muted-foreground">{s}</span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-muted-foreground mb-4 flex items-center gap-1">
            <UserPlus className="h-3.5 w-3.5" /> Click on an <span className="font-semibold text-success">available</span> bed to assign a patient • Click on an <span className="font-semibold text-destructive">occupied</span> bed to view patient details
          </p>

          <div className="space-y-5">
            {wards.filter((w) => bedWardFilter === "all" || w.id === bedWardFilter).map((ward) => {
              const wardBeds = beds.filter((b) => b.wardId === ward.id && (bedStatusFilter === "all" || b.status === bedStatusFilter));
              const allWardBeds = beds.filter((b) => b.wardId === ward.id);
              const occupied = allWardBeds.filter((b) => b.status === "Occupied").length;
              const available = allWardBeds.filter((b) => b.status === "Available").length;
              const occupancyPercent = Math.round((occupied / allWardBeds.length) * 100);

              if (wardBeds.length === 0 && bedStatusFilter !== "all") return null;

              return (
                <Card key={ward.id} className="border border-border overflow-hidden">
                  <CardHeader className="pb-3 bg-muted/20">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Badge className={cn("text-xs font-semibold", wardTypeColors[ward.type])}>{ward.type}</Badge>
                        <CardTitle className="text-sm font-bold">{ward.name}</CardTitle>
                        <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">{ward.floor}</span>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span className="text-success font-semibold">{available} free</span>
                            <span>•</span>
                            <span className="text-destructive font-semibold">{occupied} used</span>
                            <span>•</span>
                            <span>{allWardBeds.length} total</span>
                          </div>
                          <div className="w-32 h-1.5 bg-muted rounded-full mt-1 overflow-hidden">
                            <div
                              className={cn("h-full rounded-full transition-all", occupancyPercent > 80 ? "bg-destructive" : occupancyPercent > 50 ? "bg-warning" : "bg-success")}
                              style={{ width: `${occupancyPercent}%` }}
                            />
                          </div>
                        </div>
                        <span className="text-xs text-muted-foreground font-medium">₹{ward.chargePerDay}/day</span>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-4">
                    <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2.5">
                      {wardBeds.map((bed) => (
                        <div key={bed.id} className="relative">
                        <button
                          onClick={() => handleBedClick(bed)}
                          disabled={bed.status === "Under Maintenance"}
                          className={cn(
                            "relative group w-full rounded-xl border-2 p-2.5 text-center transition-all duration-200",
                            "focus:outline-none focus:ring-2 focus:ring-primary/50",
                            bedStatusColors[bed.status],
                            bed.status === "Available" && "hover:scale-110 hover:shadow-lg hover:shadow-success/20 cursor-pointer hover:border-success",
                            bed.status === "Occupied" && "hover:scale-105 hover:shadow-md cursor-pointer",
                            bed.status === "Under Maintenance" && "opacity-60 cursor-not-allowed",
                          )}
                          title={bed.patientName ? `${bed.patientName} — Click to view` : bed.status === "Available" ? "Click to assign patient" : bed.status}
                        >
                          <BedDouble className={cn("h-5 w-5 mx-auto mb-1", bed.status === "Available" && "group-hover:animate-pulse")} />
                          <p className="text-[10px] font-bold leading-tight">{bed.bedNumber.split("-").pop()}</p>
                          {bed.patientName && (
                            <p className="text-[8px] truncate leading-tight mt-0.5 opacity-80 max-w-full">{bed.patientName.split(" ")[0]}</p>
                          )}
                          {bed.status === "Available" && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-success border-2 border-card opacity-0 group-hover:opacity-100 transition-opacity">
                              <Plus className="h-2 w-2 text-card m-[1px]" />
                            </div>
                          )}
                        </button>
                        {bed.status === "Occupied" && bed.admissionId && (
                          <button
                            type="button"
                            title="Transfer this patient"
                            onClick={(e) => {
                              e.stopPropagation();
                              const adm = admissions.find((a) => a.id === bed.admissionId);
                              if (!adm) { toast.error("Admission not found for this bed"); return; }
                              setSelectedAdmission(adm);
                              setTransferForm({ toWard: "", toBed: "", reason: "", notes: "" });
                              setShowBedTransferDialog(true);
                            }}
                            className="absolute -top-1.5 -right-1.5 rounded-full bg-card border border-border shadow p-1 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                          </button>
                        )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        {/* ════════ DAILY ENTRIES TAB ════════ */}
        <TabsContent value="daily-entries">
          {!selectedAdmission ? (
            <Card className="border border-border">
              <CardContent className="py-12 text-center">
                <User className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                <p className="text-muted-foreground">Select a patient from the Admissions tab to view daily entries</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {/* Patient Header */}
              <Card className="border border-border">
                <CardContent className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                        {selectedAdmission.patientName}
                        <Badge variant="outline" className={cn("text-xs", admissionStatusColors[selectedAdmission.status])}>{selectedAdmission.status}</Badge>
                      </h2>
                      <p className="text-sm text-muted-foreground">{selectedAdmission.registrationNumber} • {selectedAdmission.age}y/{selectedAdmission.gender} • {selectedAdmission.diagnosis}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        <span className="font-medium">{selectedAdmission.wardName}</span> / Bed {selectedAdmission.bedNumber} • Dr. {selectedAdmission.admittingDoctor}
                      </p>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <Button size="sm" variant="outline" onClick={openDoctorNoteDialog}><Stethoscope className="h-3.5 w-3.5 mr-1" /> Doctor Note</Button>
                      <Button size="sm" variant="outline" onClick={() => setShowNurseNoteDialog(true)}><ClipboardList className="h-3.5 w-3.5 mr-1" /> Nurse Note</Button>
                      <Button size="sm" variant="outline" onClick={() => setShowMedicineDialog(true)}><Pill className="h-3.5 w-3.5 mr-1" /> Medicine Order</Button>
                      <Button size="sm" variant="outline" onClick={() => setShowSurgicalDialog(true)}><Scissors className="h-3.5 w-3.5 mr-1" /> Surgical Case</Button>
                      <Button size="sm" variant="outline" onClick={() => setShowDiagnosticDialog(true)}><Microscope className="h-3.5 w-3.5 mr-1" /> Diagnostic</Button>
                      <Button size="sm" variant="outline" onClick={() => setShowBedTransferDialog(true)}><ArrowLeftRight className="h-3.5 w-3.5 mr-1" /> Transfer</Button>
                      {selectedAdmission.status === "Active" && (
                        <Button size="sm" variant="destructive" onClick={openDischargeDialog}>
                          <FileText className="h-3.5 w-3.5 mr-1" />
                          {(admDischarge as any)?.status === "Draft" ? "Continue Discharge" : "Discharge"}
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => setShowBillDialog(true)}>
                        <Receipt className="h-3.5 w-3.5 mr-1" />
                        {billStatus?.finalized ? "Final Bill" : "Bill — Draft"}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Discharge Summary Card (if discharged) */}
              {admDischarge && (admDischarge as any).status !== "Draft" && (

                <Card className="border-2 border-info/30 bg-info/5">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2"><Receipt className="h-4 w-4 text-info" /> Discharge Summary</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-3 text-sm mb-3">
                      <div><p className="text-[10px] text-muted-foreground uppercase">Discharge Date</p><p className="text-foreground">{admDischarge.dischargeDate}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase">Condition</p><p className="text-foreground">{admDischarge.conditionAtDischarge}</p></div>
                      <div className="col-span-2"><p className="text-[10px] text-muted-foreground uppercase">Final Diagnosis</p><p className="text-foreground">{admDischarge.finalDiagnosis}</p></div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => { setViewingDischarge(admDischarge); setShowDischargeSummaryDialog(true); }}>
                        <Eye className="h-3.5 w-3.5 mr-1" /> View Full Summary
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => { setViewingDischarge(admDischarge); setShowDischargeSummaryDialog(true); setTimeout(handlePrintDischarge, 300); }}>
                        <Printer className="h-3.5 w-3.5 mr-1" /> Print
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Doctor Visit Notes */}
              <Card className="border border-border">
                <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Stethoscope className="h-4 w-4 text-primary" /> Doctor Visit Notes ({admDoctorNotes.length})</CardTitle></CardHeader>
                <CardContent>
                  {admDoctorNotes.length === 0 ? <p className="text-sm text-muted-foreground">No doctor notes yet</p> : (
                    <div className="space-y-3">
                      {admDoctorNotes.map((n) => (
                        <div key={n.id} className="p-3 rounded-lg bg-muted/30 border border-border">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-semibold text-foreground">{n.doctor}</span>
                            <span className="text-[10px] text-muted-foreground">{n.date} {n.time}</span>
                          </div>
                          <p className="text-sm text-foreground">{n.notes}</p>
                          {n.instructions && <p className="text-xs text-info mt-1">📋 {n.instructions}</p>}
                          {(n as any).signedAt ? <Badge variant="outline">Signed {istDisplayDateTime((n as any).signedAt)}</Badge> : <Button size="sm" variant="outline" onClick={async () => {
                            const { error } = await supabase.rpc("sign_ipd_doctor_note", { _note_id: n.id });
                            if (error) { toast.error(error.message); return; }
                            setDoctorNotes(prev => prev.map(note => note.id === n.id ? { ...note, signedAt: new Date().toISOString() } : note));
                            toast.success("Doctor signature recorded");
                          }}>Doctor sign-off</Button>}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Nursing Notes */}
              <NurseNotesCard
                notes={admNurseNotes}
                canAddAddendum={selectedAdmission.status === "Active"}
                onAddAddendum={(n) => { setAddendumParent(n); setShowNurseNoteDialog(true); }}
              />


              <IpdMonitoring admissionId={selectedAdmission.id} active={selectedAdmission.status === "Active"} />

              {/* Medication Orders (ward → pharmacy) */}
              <IpdMedicationOrdersCard admissionId={selectedAdmission.id} refreshToken={medOrderToken} />

              {/* Legacy medicine entries (kept for existing billing history) */}
              {admMedicines.length > 0 && (
                <Card className="border border-border">
                  <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Pill className="h-4 w-4 text-muted-foreground" /> Earlier Medicine Entries ({admMedicines.length}) — ₹{admMedicines.reduce((s, m) => s + m.total, 0)}</CardTitle></CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader><TableRow className="bg-muted/30"><TableHead>Date</TableHead><TableHead>Medicine</TableHead><TableHead>Dosage</TableHead><TableHead>Freq</TableHead><TableHead>Qty</TableHead><TableHead>Price</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {admMedicines.map((m) => (
                          <TableRow key={m.id}><TableCell className="text-xs">{m.date}</TableCell><TableCell className="text-sm font-medium">{m.medicineName}</TableCell><TableCell className="text-xs">{m.dosage}</TableCell><TableCell className="text-xs">{m.frequency}</TableCell><TableCell className="text-xs">{m.quantity}</TableCell><TableCell className="text-xs">₹{m.unitPrice}</TableCell><TableCell className="text-right text-xs font-medium">₹{m.total}</TableCell></TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}


              {/* Surgical Cases (clinical workflow) */}
              <SurgicalCasesCard
                admissionId={selectedAdmission.id}
                actorName={profile?.full_name || "Staff"}
                refreshToken={surgicalToken}
                canEdit={selectedAdmission.status === "Active"}
              />

              {/* Legacy surgical entries (kept for existing billing history) */}
              {admSurgicals.length > 0 && (
                <Card className="border border-border">
                  <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Scissors className="h-4 w-4 text-muted-foreground" /> Earlier Surgical Entries ({admSurgicals.length}) — ₹{admSurgicals.reduce((s, m) => s + m.cost, 0)}</CardTitle></CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader><TableRow className="bg-muted/30"><TableHead>Date</TableHead><TableHead>Procedure</TableHead><TableHead>Surgeon</TableHead><TableHead>Notes</TableHead><TableHead className="text-right">Cost</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {admSurgicals.map((s) => (
                          <TableRow key={s.id}><TableCell className="text-xs">{s.date}</TableCell><TableCell className="text-sm font-medium">{s.procedureName}</TableCell><TableCell className="text-xs">{s.surgeon}</TableCell><TableCell className="text-xs max-w-[200px] truncate">{s.notes}</TableCell><TableCell className="text-right text-xs font-medium">₹{s.cost}</TableCell></TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}


              {/* Diagnostics / Labs — shared Diagnostics engine */}
              <IpdLabOrdersCard admissionId={selectedAdmission.id} refreshToken={labToken} />

              {/* Legacy diagnostic entries (kept for existing billing history) */}
              {admDiagnostics.length > 0 && (
                <Card className="border border-border">
                  <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Microscope className="h-4 w-4 text-muted-foreground" /> Earlier Diagnostic Entries ({admDiagnostics.length}) — ₹{admDiagnostics.reduce((s, m) => s + m.cost, 0)}</CardTitle></CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader><TableRow className="bg-muted/30"><TableHead>Date</TableHead><TableHead>Test</TableHead><TableHead>Result</TableHead><TableHead className="text-right">Cost</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {admDiagnostics.map((d) => (
                          <TableRow key={d.id}><TableCell className="text-xs">{d.date}</TableCell><TableCell className="text-sm font-medium">{d.testName}</TableCell><TableCell className="text-xs">{d.result || "Pending"}</TableCell><TableCell className="text-right text-xs font-medium">₹{d.cost}</TableCell></TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}


              {/* Bed History */}
              <Card className="border border-border">
                <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
                  <CardTitle className="text-sm flex items-center gap-2"><ArrowLeftRight className="h-4 w-4 text-info" /> Bed History</CardTitle>
                  <Button size="sm" variant="outline" onClick={() => setShowBedTransferDialog(true)}><ArrowLeftRight className="h-3.5 w-3.5 mr-1" /> Transfer Bed</Button>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-success/5 border border-success/20 text-sm">
                    <Badge variant="outline" className="text-xs bg-success/10 text-success">Current</Badge>
                    <span className="font-medium">{selectedAdmission.wardName} → Bed {selectedAdmission.bedNumber}</span>
                  </div>
                  {admTransfers.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No bed transfers for this admission.</p>
                  ) : (
                    admTransfers.map((t: any) => (
                      <div key={t.id} className="p-2 rounded-lg bg-muted/30 border border-border text-sm">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline" className="text-xs">{t.fromWard} / {t.fromBed}</Badge>
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          <Badge variant="outline" className="text-xs bg-primary/10 text-primary">{t.toWard} / {t.toBed}</Badge>
                          <span className="text-xs text-muted-foreground ml-auto">{istDisplayDateTime(t.transferDate)} • {t.transferredBy}</span>
                        </div>
                        {(t.reason || t.notes) && (
                          <p className="text-xs text-muted-foreground mt-1">
                            {t.reason ? `Reason: ${t.reason}` : ""}{t.reason && t.notes ? " • " : ""}{t.notes || ""}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* ════════ DISCHARGE TAB ════════ */}
        <TabsContent value="discharge">
          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Patient</TableHead>
                  <TableHead>IPD / Reg. No.</TableHead>
                  <TableHead>Diagnosis</TableHead>
                  <TableHead>Admission</TableHead>
                  <TableHead>Discharge</TableHead>
                  <TableHead>Ward / Bed</TableHead>
                  <TableHead>Doctor</TableHead>
                  <TableHead>Total Bill</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dischargeRegister.map((row) => {
                  const { summary: ds, admission: adm, missing } = row;
                  return (
                    <TableRow key={row.key} className={cn(missing && "bg-destructive/5")}>
                      <TableCell className="font-medium">{adm?.patientName || "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{adm?.registrationNumber || "—"}</TableCell>
                      <TableCell className="text-sm">
                        {missing ? (
                          <Badge variant="outline" className="text-xs bg-destructive/10 text-destructive border-destructive/30">
                            Discharge summary missing — Review
                          </Badge>
                        ) : (ds?.finalDiagnosis || adm?.diagnosis || "—")}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{adm?.admissionDate ? istDisplayDate(adm.admissionDate) : "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{row.dischargeDate ? istDisplayDate(row.dischargeDate) : "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{[adm?.wardName, adm?.bedNumber].filter(Boolean).join(" / ") || "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{adm?.admittingDoctor || "—"}</TableCell>
                      <TableCell className="text-sm font-medium">{ds ? `₹${Number(ds.totalBill || 0).toLocaleString()}` : "—"}</TableCell>
                      <TableCell>
                        {ds ? (
                          <Badge variant="outline" className={cn("text-xs", ds.paymentStatus === "Paid" ? "bg-success/10 text-success" : ds.paymentStatus === "Partial" ? "bg-warning/10 text-warning" : "bg-destructive/10 text-destructive")}>{ds.paymentStatus}</Badge>
                        ) : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {ds ? (
                          <div className="flex gap-1 justify-end">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setViewingDischarge(ds); setShowDischargeSummaryDialog(true); }} title="View Summary">
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setViewingDischarge(ds); setShowDischargeSummaryDialog(true); setTimeout(handlePrintDischarge, 300); }} title="Print">
                              <Printer className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => { if (adm) { setSelectedAdmission(adm); setActiveTab("admissions"); } }}>
                            Review
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {dischargeRegister.length === 0 && (
                  <TableRow><TableCell colSpan={10} className="text-center text-muted-foreground py-8">
                    {dischargeRegisterLoading ? "Loading discharge records…" : "No discharge summaries"}
                  </TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {/* ═══════════ DIALOGS ═══════════ */}

      {/* Bed Allocate Dialog */}
      <Dialog open={showBedAllocateDialog} onOpenChange={(v) => { if (!admitting) setShowBedAllocateDialog(v); }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-success" /> Assign Patient to Bed
            </DialogTitle>
          </DialogHeader>
          {selectedBed && (
            <div className="space-y-4">
              <div className="rounded-lg bg-success/5 border border-success/20 p-3 flex items-center gap-3">
                <BedDouble className="h-8 w-8 text-success" />
                <div>
                  <p className="text-sm font-bold text-foreground">{selectedBed.wardName} — Bed {selectedBed.bedNumber}</p>
                  <p className="text-xs text-muted-foreground">{wards.find(w => w.id === selectedBed.wardId)?.type} • ₹{wards.find(w => w.id === selectedBed.wardId)?.chargePerDay}/day</p>
                </div>
              </div>
              <PatientSearchSelect
                value={allocatePatient}
                onSelect={(p) => { setAllocatePatient(p); setAllocateForm({ ...allocateForm, patientId: p?.id || "" }); }}
              />
              <div><Label>Admitting Doctor *</Label>
                <Select value={allocateForm.admittingDoctor} onValueChange={(v) => setAllocateForm({ ...allocateForm, admittingDoctor: v })}>
                  <SelectTrigger><SelectValue placeholder="Select doctor" /></SelectTrigger>
                  <SelectContent>{dbDoctors.map((d: any) => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>Department</Label><Input value={allocateForm.department} onChange={(e) => setAllocateForm({ ...allocateForm, department: e.target.value })} placeholder="e.g. General Medicine" /></div>
              <div><Label>Diagnosis</Label><Textarea value={allocateForm.diagnosis} onChange={(e) => setAllocateForm({ ...allocateForm, diagnosis: e.target.value })} placeholder="Primary diagnosis" rows={2} /></div>
              <div><Label>Referred By</Label><Input value={allocateForm.referredBy} onChange={(e) => setAllocateForm({ ...allocateForm, referredBy: e.target.value })} /></div>
              <div><Label>Insurance (Optional)</Label><Input value={allocateForm.insuranceInfo} onChange={(e) => setAllocateForm({ ...allocateForm, insuranceInfo: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter><Button disabled={admitting} onClick={handleAllocateBed} className="bg-success hover:bg-success/90"><UserPlus className="h-4 w-4 mr-1" /> Assign & Admit</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Admit Dialog (with bed selection) */}
      <Dialog open={showAdmitDialog} onOpenChange={(v) => { if (!admitting) setShowAdmitDialog(v); }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Quick Admit Patient</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground -mt-2 mb-2">Beds come live from Bed Management. Only available beds can be selected.</p>
          <div className="space-y-3">
            <PatientSearchSelect
              value={admitPatient}
              onSelect={(p) => { setAdmitPatient(p); setAdmitForm({ ...admitForm, patientId: p?.id || "" }); }}
            />
            <div><Label>Admitting Doctor *</Label>
              <Select value={admitForm.admittingDoctor || ""} onValueChange={(v) => setAdmitForm({ ...admitForm, admittingDoctor: v })}>
                <SelectTrigger><SelectValue placeholder="Select doctor" /></SelectTrigger>
                <SelectContent>{dbDoctors.map((d: any) => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Department</Label><Input value={admitForm.department || ""} onChange={(e) => setAdmitForm({ ...admitForm, department: e.target.value })} placeholder="e.g. General Medicine" /></div>

            {/* ─── Bed / Ward allocation (source of truth: Bed Management) ─── */}
            <div className="rounded-md border p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-sm font-medium">Bed / Ward *</Label>
                <Button
                  type="button"
                  size="sm"
                  variant={admitAutoAssign ? "default" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => { setAdmitAutoAssign((v) => !v); setAdmitBedId(""); }}
                >
                  {admitAutoAssign ? "Auto-assign ON (Emergency)" : "Auto-assign bed (Emergency)"}
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs text-muted-foreground">Ward</Label>
                  <Select value={admitWardId || "all"} onValueChange={(v) => { setAdmitWardId(v === "all" ? "" : v); setAdmitBedId(""); }}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="All wards" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All wards</SelectItem>
                      {wards.map((w) => {
                        const free = beds.filter((b) => b.wardId === w.id && b.status === "Available").length;
                        return <SelectItem key={w.id} value={w.id}>{w.name} • {w.type} • {free} free</SelectItem>;
                      })}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Available Bed</Label>
                  <Select value={admitBedId} onValueChange={setAdmitBedId} disabled={admitAutoAssign}>
                    <SelectTrigger className="h-9"><SelectValue placeholder={admitAutoAssign ? "Auto" : "Select bed"} /></SelectTrigger>
                    <SelectContent>
                      {beds
                        .filter((b) => b.status === "Available" && (!admitWardId || b.wardId === admitWardId))
                        .map((b) => {
                          const w = wards.find((x) => x.id === b.wardId);
                          return <SelectItem key={b.id} value={b.id}>{b.bedNumber} — {w?.name} ({w?.type}) ₹{w?.chargePerDay || 0}/day</SelectItem>;
                        })}
                      {beds.filter((b) => b.status === "Available" && (!admitWardId || b.wardId === admitWardId)).length === 0 && (
                        <div className="px-3 py-2 text-xs text-muted-foreground">No available beds</div>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {(() => {
                const chosen = admitAutoAssign
                  ? beds.find((b) => b.status === "Available" && (!admitWardId || b.wardId === admitWardId)) || beds.find((b) => b.status === "Available")
                  : beds.find((b) => b.id === admitBedId);
                if (!chosen) return <p className="text-xs text-muted-foreground">Select an available bed to continue.</p>;
                const w = wards.find((x) => x.id === chosen.wardId);
                return (
                  <div className="rounded-md bg-success/10 border border-success/30 px-3 py-2 text-xs">
                    <span className="font-medium text-success">Selected bed:</span> {w?.name} / {chosen.bedNumber} • {w?.type} • ₹{w?.chargePerDay || 0}/day
                    {admitAutoAssign && <span className="text-muted-foreground"> (auto-assigned)</span>}
                  </div>
                );
              })()}
              <p className="text-[11px] text-muted-foreground">{availableBeds} of {totalBeds} beds available • {occupiedBeds} occupied</p>
            </div>

            <div><Label>Diagnosis</Label><Textarea value={admitForm.diagnosis || ""} onChange={(e) => setAdmitForm({ ...admitForm, diagnosis: e.target.value })} placeholder="Primary diagnosis" /></div>
            <div><Label>Referred By</Label><Input value={admitForm.referredBy || ""} onChange={(e) => setAdmitForm({ ...admitForm, referredBy: e.target.value })} /></div>
            <div><Label>Insurance Info (Optional)</Label><Input value={admitForm.insuranceInfo || ""} onChange={(e) => setAdmitForm({ ...admitForm, insuranceInfo: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button onClick={handleAdmit} disabled={admitting || (!admitAutoAssign && !admitBedId)}>{admitting ? "Admitting…" : "Admit Patient"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Discharge Summary View Dialog */}
      <Dialog open={showDischargeSummaryDialog} onOpenChange={setShowDischargeSummaryDialog}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-primary" /> Discharge Summary
            </DialogTitle>
          </DialogHeader>
          {viewingDischarge && (() => {
            const adm = admissions.find((a) => a.id === viewingDischarge.admissionId);
            if (!adm) return null;
            const bill = getBillForAdmission(adm);
            return (
              <div ref={printRef}>
                <div className="header" style={{ textAlign: "center", borderBottom: "3px solid hsl(var(--primary))", paddingBottom: "16px", marginBottom: "20px" }}>
                  <h1 style={{ fontSize: "20px", fontWeight: "bold", margin: 0 }}>🏥 Hospital Discharge Summary</h1>
                  <p style={{ fontSize: "12px", color: "#666", margin: "4px 0 0" }}>EzyOp Healthcare Management System</p>
                </div>

                <h2 style={{ fontSize: "14px", fontWeight: "bold", borderBottom: "2px solid hsl(var(--primary))", paddingBottom: "4px", marginTop: "16px" }}>Patient Information</h2>
                <div className="grid grid-cols-2 gap-2 text-sm mt-2">
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Name</span><span className="font-medium">{adm.patientName}</span></div>
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Reg. No.</span><span className="font-medium">{adm.registrationNumber}</span></div>
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Age / Gender</span><span>{adm.age}y / {adm.gender}</span></div>
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Contact</span><span>{adm.contactNumber}</span></div>
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Admission Date</span><span>{adm.admissionDate ? istDisplayDate(adm.admissionDate) : "—"}</span></div>
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Discharge Date</span><span>{viewingDischarge.dischargeDate ? istDisplayDateTime(viewingDischarge.dischargeDate) : "—"}</span></div>
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Ward / Bed</span><span>{adm.wardName} / {adm.bedNumber}</span></div>
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Doctor</span><span>{adm.admittingDoctor}</span></div>
                </div>

                <h2 style={{ fontSize: "14px", fontWeight: "bold", borderBottom: "2px solid hsl(var(--primary))", paddingBottom: "4px", marginTop: "20px" }}>Clinical Details</h2>
                <div className="space-y-2 mt-2 text-sm">
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Final Diagnosis</span><span className="font-medium whitespace-pre-wrap">{viewingDischarge.finalDiagnosis}</span></div>
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Condition at Discharge</span><span>{viewingDischarge.conditionAtDischarge}</span></div>
                  <div><span className="text-[10px] text-muted-foreground uppercase block">Treatment Summary</span><span className="whitespace-pre-wrap">{viewingDischarge.treatmentSummary}</span></div>
                </div>

                <h2 style={{ fontSize: "14px", fontWeight: "bold", borderBottom: "2px solid hsl(var(--primary))", paddingBottom: "4px", marginTop: "20px" }}>Discharge Medicines</h2>
                {((viewingDischarge as any).dischargeMedicines || []).length > 0 ? (
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", marginTop: "8px" }}>
                    <thead>
                      <tr>
                        <th style={{ border: "1px solid #ddd", padding: "6px 8px", textAlign: "left" }}>Medicine</th>
                        <th style={{ border: "1px solid #ddd", padding: "6px 8px", textAlign: "left" }}>Dose</th>
                        <th style={{ border: "1px solid #ddd", padding: "6px 8px", textAlign: "left" }}>Frequency</th>
                        <th style={{ border: "1px solid #ddd", padding: "6px 8px", textAlign: "left" }}>Duration</th>
                        <th style={{ border: "1px solid #ddd", padding: "6px 8px", textAlign: "left" }}>Quantity</th>
                        <th style={{ border: "1px solid #ddd", padding: "6px 8px", textAlign: "left" }}>Instructions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((viewingDischarge as any).dischargeMedicines as any[]).map((m, i) => (
                        <tr key={i}>
                          <td style={{ border: "1px solid #ddd", padding: "6px 8px" }}>{m.name}</td>
                          <td style={{ border: "1px solid #ddd", padding: "6px 8px" }}>{m.dose || "—"}</td>
                          <td style={{ border: "1px solid #ddd", padding: "6px 8px" }}>{m.frequency ? `${frequencyLabel(m.frequency)} (${m.frequency})` : "—"}</td>
                          <td style={{ border: "1px solid #ddd", padding: "6px 8px" }}>{m.duration || "—"}</td>
                          <td style={{ border: "1px solid #ddd", padding: "6px 8px" }}>{m.quantity || "—"}</td>
                          <td style={{ border: "1px solid #ddd", padding: "6px 8px" }}>{m.instructions || "—"}</td>

                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-sm mt-2 whitespace-pre-wrap">{viewingDischarge.medicationsOnDischarge || "No medicines prescribed at discharge"}</p>
                )}

                {(viewingDischarge.followUpDate || viewingDischarge.followUpInstructions) && (
                  <>
                    <h2 style={{ fontSize: "14px", fontWeight: "bold", borderBottom: "2px solid hsl(var(--primary))", paddingBottom: "4px", marginTop: "20px" }}>Follow-Up</h2>
                    <div className="space-y-2 mt-2 text-sm">
                      <div><span className="text-[10px] text-muted-foreground uppercase block">Follow-up Date</span><span className="font-medium">{viewingDischarge.followUpDate ? istDisplayDate(viewingDischarge.followUpDate) : "—"}</span></div>
                      <div><span className="text-[10px] text-muted-foreground uppercase block">Instructions</span><span className="whitespace-pre-wrap">{viewingDischarge.followUpInstructions}</span></div>
                    </div>
                  </>
                )}

                {(viewingDischarge as any).additionalInstructions && (
                  <>
                    <h2 style={{ fontSize: "14px", fontWeight: "bold", borderBottom: "2px solid hsl(var(--primary))", paddingBottom: "4px", marginTop: "20px" }}>Additional Instructions</h2>
                    <p className="text-sm mt-2 whitespace-pre-wrap">{(viewingDischarge as any).additionalInstructions}</p>
                  </>
                )}

                <div className="mt-4 text-xs text-muted-foreground">
                  Discharged by: <span className="font-medium text-foreground">{(viewingDischarge as any).dischargedByName || adm.admittingDoctor || "—"}</span>
                  {(viewingDischarge as any).dischargedAt ? ` • ${istDisplayDateTime((viewingDischarge as any).dischargedAt)}` : ""}
                </div>


                <h2 style={{ fontSize: "14px", fontWeight: "bold", borderBottom: "2px solid hsl(var(--primary))", paddingBottom: "4px", marginTop: "20px" }}>Financial Summary</h2>
                {(() => {
                  const netPayable = Number(viewingDischarge.totalBill || 0) || bill.grandTotal;
                  const paid = Number(viewingDischarge.paidAmount || 0);
                  const balance = Math.max(0, netPayable - paid);
                  const status = balance <= 0 && netPayable > 0 ? "PAID" : paid > 0 ? "PARTIALLY PAID" : "DUE";
                  return (
                    <div className="mt-2 space-y-1 text-sm">
                      <div className="flex justify-between py-1 border-b border-border"><span>Bed / Room Charges ({bill.days} days)</span><span className="font-medium">₹{bill.wardCharges.toLocaleString()}</span></div>
                      <div className="flex justify-between py-1 border-b border-border"><span>Medicines ({bill.meds.length} items)</span><span className="font-medium">₹{bill.medTotal.toLocaleString()}</span></div>
                      <div className="flex justify-between py-1 border-b border-border"><span>Procedures / Surgery ({bill.surgs.length})</span><span className="font-medium">₹{bill.surgTotal.toLocaleString()}</span></div>
                      <div className="flex justify-between py-1 border-b border-border"><span>Diagnostics / Laboratory ({bill.diags.length} tests)</span><span className="font-medium">₹{bill.diagTotal.toLocaleString()}</span></div>
                      <div className="flex justify-between py-2 border-t-2 border-foreground text-base font-bold"><span>Net Payable</span><span>₹{netPayable.toLocaleString()}</span></div>
                      <div className="flex justify-between py-1"><span>Amount Paid</span><span className="font-medium">₹{paid.toLocaleString()}</span></div>
                      <div className="flex justify-between py-1"><span>Balance Due</span><span className={cn("font-bold", balance > 0 ? "text-destructive" : "text-success")}>₹{balance.toLocaleString()}</span></div>
                      <div className="flex justify-between py-1"><span>Payment Status</span><span className="font-bold">{status}</span></div>
                    </div>
                  );
                })()}
              </div>
            );
          })()}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowDischargeSummaryDialog(false)}>Close</Button>
            <Button onClick={handlePrintDischarge}><Printer className="h-4 w-4 mr-1" /> Print Summary</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Doctor Note Dialog */}
      <Dialog open={showDoctorNoteDialog} onOpenChange={setShowDoctorNoteDialog}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Add Doctor Visit Note</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Doctor</Label>
              <Select value={noteForm.doctor} onValueChange={handleDoctorChange}>
                <SelectTrigger><SelectValue placeholder="Select doctor" /></SelectTrigger>
                <SelectContent>{dbDoctors.map((d: any) => <SelectItem key={d.id} value={d.name}>{d.name}{d.specialization ? ` — ${d.specialization}` : ""}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground mt-1">
                👨‍⚕️ {noteForm.doctor || "Not selected"}{doctorSpecialty ? ` • ${doctorSpecialty}` : ""} • {istDisplayDateTime()}
              </p>
            </div>

            <div>
              <Label className="text-xs">Smart Templates (optional)</Label>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {[GENERAL_NOTES_TEMPLATE, suggestedTemplate, ...VISIT_TEMPLATES.filter((t) => t.key !== suggestedTemplate.key)].map((tpl) => (
                  <button
                    key={tpl.key}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className={cn(
                      "px-2 py-1 rounded-md border text-[11px] transition-colors",
                      noteTemplateKey === tpl.key
                        ? "bg-primary/10 border-primary/40 text-primary font-medium"
                        : "bg-muted/40 border-border text-muted-foreground hover:bg-muted"
                    )}
                  >
                    {tpl.icon} {tpl.label}
                    {tpl.key === suggestedTemplate.key && noteTemplateKey !== tpl.key ? " ★" : ""}
                  </button>
                ))}
              </div>
            </div>

            <div><Label>Notes</Label>
              <Textarea value={noteForm.notes} onChange={(e) => setNoteForm({ ...noteForm, notes: e.target.value })} placeholder="Clinical notes..." rows={activeTemplate.key === GENERAL_NOTES_TEMPLATE.key ? 4 : 8} />
              {activeTemplate.key !== GENERAL_NOTES_TEMPLATE.key && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {activeTemplate.fields.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setNoteForm((prev) => ({ ...prev, notes: `${prev.notes}${prev.notes && !prev.notes.endsWith("\n") ? "\n" : ""}${f}: ` }))}
                      className="px-1.5 py-0.5 rounded border border-dashed text-[10px] text-muted-foreground hover:bg-muted"
                    >
                      + {f}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label>Instructions</Label>
              <div className="flex flex-wrap gap-1.5 mt-1.5 mb-2">
                {QUICK_INSTRUCTIONS.map((item) => {
                  const isSelected = selectedInstructions.some((l) => l.toLowerCase() === item.text.toLowerCase());
                  return (
                    <button
                      key={item.text}
                      type="button"
                      onClick={() => toggleQuickInstruction(item.text)}
                      aria-pressed={isSelected}
                      className={cn(
                        "flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] transition-colors cursor-pointer select-none",
                        isSelected
                          ? "bg-primary/10 border-primary/40 text-primary font-medium"
                          : "bg-muted/40 border-border text-muted-foreground hover:bg-muted"
                      )}
                    >
                      <span>{item.icon}</span>
                      {item.text}
                    </button>
                  );
                })}
                {!showCustomInstruction && (
                  <button
                    type="button"
                    onClick={() => setShowCustomInstruction(true)}
                    className="flex items-center gap-1 px-2 py-1 rounded-full border border-dashed border-primary/50 text-[11px] text-primary hover:bg-primary/5"
                  >
                    + Custom Instruction
                  </button>
                )}
              </div>

              {showCustomInstruction && (
                <div className="flex gap-2 mb-2">
                  <Input
                    autoFocus
                    value={customInstruction}
                    onChange={(e) => setCustomInstruction(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") { e.preventDefault(); addCustomInstruction(); }
                      if (e.key === "Escape") { setShowCustomInstruction(false); setCustomInstruction(""); }
                    }}
                    placeholder="Type a custom instruction..."
                    className="h-8 text-xs"
                  />
                  <Button type="button" size="sm" className="h-8" onClick={addCustomInstruction}>Add</Button>
                  <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => { setShowCustomInstruction(false); setCustomInstruction(""); }}>Cancel</Button>
                </div>
              )}

              {selectedInstructions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {selectedInstructions.map((line) => (
                    <span key={line} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-primary/10 border border-primary/30 text-primary text-[11px]">
                      {line}
                      <button
                        type="button"
                        aria-label={`Remove ${line}`}
                        onClick={() => removeInstruction(line)}
                        className="ml-0.5 rounded-full hover:bg-primary/20 px-1 leading-none"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <Textarea value={noteForm.instructions} onChange={(e) => setNoteForm({ ...noteForm, instructions: e.target.value })} placeholder="Instructions for staff (editable)..." rows={3} />
            </div>

          </div>

          <DialogFooter><Button onClick={handleAddDoctorNote}>Add Note</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Nurse Note Dialog */}
      {selectedAdmission && (
        <NurseNoteDialog
          open={showNurseNoteDialog}
          onOpenChange={(v) => { setShowNurseNoteDialog(v); if (!v) setAddendumParent(null); }}
          admission={selectedAdmission as any}
          nurseName={profile?.full_name || "Nurse"}
          hospitalId={hospitalProfile?.id}
          doctors={dbDoctors}
          parentNote={addendumParent}
          onSaved={reloadNurseNotes}
        />
      )}


      {/* Medication Order Dialog (ward → pharmacy) */}
      {selectedAdmission && (
        <IpdMedicationOrderDialog
          open={showMedicineDialog}
          onOpenChange={setShowMedicineDialog}
          admissionId={selectedAdmission.id}
          patientLabel={`${selectedAdmission.patientName} · ${selectedAdmission.registrationNumber}`}
          wardBed={`${selectedAdmission.wardName} / Bed ${selectedAdmission.bedNumber}`}
          doctorName={selectedAdmission.admittingDoctor}
          onSaved={() => setMedOrderToken((t) => t + 1)}
        />
      )}


      {/* Surgical Case Dialog */}
      {selectedAdmission && (
        <SurgicalCaseDialog
          open={showSurgicalDialog}
          onOpenChange={setShowSurgicalDialog}
          admission={{
            id: selectedAdmission.id,
            patientId: selectedAdmission.patientId,
            patientName: selectedAdmission.patientName,
            registrationNumber: selectedAdmission.registrationNumber,
            department: selectedAdmission.department,
            diagnosis: selectedAdmission.diagnosis,
            admittingDoctor: selectedAdmission.admittingDoctor,
          }}
          doctors={dbDoctors}
          actorName={profile?.full_name || "Staff"}
          onSaved={() => setSurgicalToken((t) => t + 1)}
        />
      )}


      {/* Diagnostics order dialog (shared Diagnostics catalog) */}
      {selectedAdmission && (
        <IpdLabOrderDialog
          open={showDiagnosticDialog}
          onOpenChange={setShowDiagnosticDialog}
          ctx={{
            admissionId: selectedAdmission.id,
            hospitalId,
            patientName: selectedAdmission.patientName,
            registrationNumber: selectedAdmission.registrationNumber,
            age: selectedAdmission.age ?? null,
            gender: selectedAdmission.gender || null,
            mobile: selectedAdmission.contactNumber || null,
            wardName: selectedAdmission.wardName,
            bedNumber: selectedAdmission.bedNumber,
            doctorName: selectedAdmission.admittingDoctor,
          }}
          actorName={profile?.full_name || "Staff"}
          alreadyOrdered={orderedLabNames}
          onSaved={() => setLabToken((t) => t + 1)}
        />
      )}


      {/* Bed Transfer Dialog */}
      <Dialog open={showBedTransferDialog} onOpenChange={(o) => { setShowBedTransferDialog(o); if (!o) setTransferForm({ toWard: "", toBed: "", reason: "", notes: "" }); }}>
        <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><ArrowLeftRight className="h-5 w-5 text-primary" /> Transfer Patient</DialogTitle></DialogHeader>
          {selectedAdmission && (
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-muted/30 p-3 grid grid-cols-2 gap-2 text-sm">
                <div><span className="text-[10px] uppercase text-muted-foreground block">Patient</span><span className="font-medium">{selectedAdmission.patientName}</span></div>
                <div><span className="text-[10px] uppercase text-muted-foreground block">IPD / Reg No.</span><span className="font-medium">{selectedAdmission.registrationNumber}</span></div>
                <div><span className="text-[10px] uppercase text-muted-foreground block">Current Ward</span><span className="font-medium">{selectedAdmission.wardName}</span></div>
                <div><span className="text-[10px] uppercase text-muted-foreground block">Current Bed</span><span className="font-medium">{selectedAdmission.bedNumber}</span></div>
              </div>

              <div><Label>Transfer To Ward *</Label>
                <Select value={transferForm.toWard} onValueChange={(v) => setTransferForm({ ...transferForm, toWard: v, toBed: "" })}>
                  <SelectTrigger><SelectValue placeholder="Select ward" /></SelectTrigger>
                  <SelectContent>
                    {wards.map((w) => {
                      const free = availableBedsForTransfer.filter((b) => b.wardId === w.id).length;
                      return <SelectItem key={w.id} value={w.id} disabled={free === 0}>{w.name} — {free} available • ₹{w.chargePerDay}/day</SelectItem>;
                    })}
                  </SelectContent>
                </Select>
              </div>

              <div><Label>Available Bed *</Label>
                <Select value={transferForm.toBed} onValueChange={(v) => setTransferForm({ ...transferForm, toBed: v })} disabled={!transferForm.toWard}>
                  <SelectTrigger><SelectValue placeholder={transferForm.toWard ? "Select available bed" : "Select a ward first"} /></SelectTrigger>
                  <SelectContent>
                    {availableBedsForTransfer.filter((b) => b.wardId === transferForm.toWard).map((b) => (
                      <SelectItem key={b.id} value={b.id}>{b.bedNumber}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {transferForm.toBed && (() => {
                const nb = beds.find((b) => b.id === transferForm.toBed);
                const nw = wards.find((w) => w.id === nb?.wardId);
                return (
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 flex items-center gap-2 text-sm flex-wrap">
                    <Badge variant="outline" className="text-xs">{selectedAdmission.wardName} / {selectedAdmission.bedNumber}</Badge>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    <Badge variant="outline" className="text-xs bg-primary/10 text-primary">{nw?.name} / {nb?.bedNumber}</Badge>
                    <span className="text-xs text-muted-foreground ml-auto">New rate ₹{nw?.chargePerDay || 0}/day from transfer time</span>
                  </div>
                );
              })()}

              <div><Label>Transfer Reason (optional)</Label><Input value={transferForm.reason} onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })} placeholder="e.g. Shifted to ICU" /></div>
              <div><Label>Notes (optional)</Label><Textarea value={transferForm.notes} onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })} rows={2} /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowBedTransferDialog(false)}>Cancel</Button>
            <Button onClick={handleBedTransfer} disabled={!transferForm.toBed || transferring}>
              {transferring ? "Transferring…" : "Confirm Transfer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Discharge Dialog */}
      <DischargeDialog
        open={showDischargeDialog}
        onOpenChange={setShowDischargeDialog}
        patient={selectedAdmission ? {
          patientName: selectedAdmission.patientName,
          registrationNumber: selectedAdmission.registrationNumber,
          wardName: selectedAdmission.wardName,
          bedNumber: selectedAdmission.bedNumber,
          admittingDoctor: selectedAdmission.admittingDoctor,
          admissionDate: selectedAdmission.admissionDate,
        } : null}
        initial={dischargeForm}
        isDraft={(admDischarge as any)?.status === "Draft"}
        financials={dischargeFinancials}
        financialsLoading={dischargeCtxLoading || billFinancialsLoading}
        onRefreshFinancials={() => { void refetchBillFinancials(); }}
        onCollectPayment={() => { setShowDischargeDialog(false); setShowBillDialog(true); }}

        generateSummary={generateTreatmentSummary}
        saving={discharging}
        onSaveDraft={handleSaveDischargeDraft}
        onDischarge={handleDischarge}
        onApprove={handleApproveDischarge}
      />


      {/* IPD Billing workspace */}
      <IpdBillingPanel
        open={showBillDialog}
        onOpenChange={setShowBillDialog}
        admission={selectedAdmission as any}
        wardChargePerDay={wards.find((w) => w.id === selectedAdmission?.wardId)?.chargePerDay || 0}
        profile={hospitalProfile}
      />

    </div>
  );
};

// ──── Stat Card ────
const StatCard = ({ label, value, icon, accent }: { label: string; value: string | number; icon: React.ReactNode; accent: string }) => (
  <Card className="border border-border">
    <CardContent className="py-3 px-4 flex items-center gap-3">
      <div className={cn("p-2 rounded-lg bg-muted/50", accent)}>{icon}</div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-bold text-foreground">{value}</p>
      </div>
    </CardContent>
  </Card>
);

export default IPD;
