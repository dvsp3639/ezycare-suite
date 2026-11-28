import { useState, useMemo, useRef, useEffect } from "react";
import { persistConsultationInOrder } from "@/modules/clinic/consultation";
import { useNavigate } from "react-router-dom";
import { format, startOfDay, isBefore, addDays, isSameDay } from "date-fns";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import {
  Calendar as CalendarIcon, Clock, Users, Search, Plus, Minus, Eye, FileText, Pill, ClockIcon,
  CalendarDays, Monitor, Stethoscope, X, Heart, Thermometer, Weight, Activity, FlaskConical,
  CalendarPlus, Trash2, CheckCircle2, Save, Download, Sun, BedDouble,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { istNow, istDateStr } from "@/lib/datetime";
import { generateSlotsFromRanges, validateSlotRanges, parseSlotTime, type SlotRange } from "@/modules/clinic/slotConfig";
import { HeightFtInInput } from "@/components/common/HeightFtInInput";
import { resolveLabReportUrl } from "@/lib/labReports";
import LabReportViewerDialog, { type LabReportViewerOrder } from "@/components/diagnostics/LabReportViewerDialog";
import { useClinicData } from "@/contexts/ClinicDataContext";
import { RescheduleDialog, type RescheduleTarget } from "@/components/clinic/RescheduleDialog";
import { PatientHistoryPanel } from "@/components/clinic/PatientHistoryPanel";
import { DiagnosisSelect } from "@/components/clinic/DiagnosisSelect";
import { usePatients } from "@/modules/patients/hooks";
import { useDoctorSchedules } from "@/modules/clinic/hooks";
import { clinicService } from "@/modules/clinic/services";
import { daycareService } from "@/modules/daycare/services";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  type DoctorSchedule,
  type QueueEntry,
  type ClinicPatient,
  type PrescriptionItem,
  type LabOrder,
  type LabCategory,
  type Vitals,
} from "@/data/mockClinicData";
import { labCategoryColors } from "@/data/mockDiagnosticsData";
import { useLabTestCatalog, useLabOrders } from "@/modules/diagnostics/hooks";
import { RxMedicineInput } from "@/components/clinic/RxMedicineInput";
import { prescriptionOrderService } from "@/modules/pharmacy/prescriptionOrders";

const formatDateDisplay = (dateStr: string) => {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
};

const statusColor: Record<QueueEntry["status"], string> = {
  Waiting: "bg-warning/10 text-warning border-warning/20",
  "In Consultation": "bg-info/10 text-info border-info/20",
  "Day Care": "bg-primary/10 text-primary border-primary/20",
  "Converted to IPD": "bg-info/10 text-info border-info/20",
  Completed: "bg-success/10 text-success border-success/20",
  "No Show": "bg-destructive/10 text-destructive border-destructive/20",
  Cancelled: "bg-destructive/10 text-destructive border-destructive/20",
};

const opdTypeColor: Record<string, string> = {
  Normal: "bg-muted text-muted-foreground",
  Emergency: "bg-destructive/10 text-destructive",
  "Follow Up": "bg-info/10 text-info",
};

const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const h24 = Math.floor(i / 2);
  const min = i % 2 === 0 ? "00" : "30";
  const period = h24 < 12 ? "AM" : "PM";
  const h12 = h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24;
  return `${h12}:${min} ${period}`;
});

const emptyPrescriptionItem = (): PrescriptionItem => ({
  medicine: "", dosage: "", frequency: "", duration: "", instructions: "", quantity: 1, medicineId: null, availableStock: null,
});

const emptyVitals = (): Vitals => ({
  bp: "", temperature: "", weight: "", height: "", spo2: "", pulse: "",
});

// Vitals input sanitization — numbers only, BP allows a single slash
const sanitizeNumeric = (value: string, allowDecimal = true) => {
  if (!value) return "";
  let cleaned = value.replace(/[^\d.]/g, "");
  const parts = cleaned.split(".");
  if (parts.length > 2) cleaned = parts[0] + "." + parts.slice(1).join("");
  if (allowDecimal && parts.length === 2 && parts[1].length > 2) {
    cleaned = parts[0] + "." + parts[1].slice(0, 2);
  }
  if (!allowDecimal && cleaned.includes(".")) cleaned = cleaned.split(".")[0];
  return cleaned;
};

const sanitizeBp = (value: string) => {
  if (!value) return "";
  let cleaned = value.replace(/[^\d/]/g, "");
  const parts = cleaned.split("/");
  if (parts.length > 2) cleaned = parts[0] + "/" + parts.slice(1).join("");
  return cleaned;
};

const setVitalField = (
  setter: React.Dispatch<React.SetStateAction<Vitals>>,
  field: keyof Vitals,
  value: string
) => {
  setter((prev) => ({ ...prev, [field]: field === "bp" ? sanitizeBp(value) : sanitizeNumeric(value) }));
};

const ClinicManagement = () => {
  const {
    schedules, setSchedules, queue, setQueue,
    updateQueueStatus, updateQueueConsultation, updateQueueVitals, updateQueueLabOrders, updateQueueFollowUp,
    refreshData, queueDate, setQueueDate, pendingQueueUpdates,
  } = useClinicData();
  const navigate = useNavigate();
  const { roles } = useAuth();
  const hospitalId = roles?.[0]?.hospital_id || "";

  const { data: labTestCatalog = [] } = useLabTestCatalog();
  const labCatEmojis: Record<string, string> = { Blood: "🩸", Urine: "🧪", Radiology: "📷", Serology: "🔬" };
  const labCategories = useMemo(() => {
    const defaults = ["Blood", "Urine", "Radiology", "Serology"];
    const fromCatalog = labTestCatalog.map((t: any) => t.category).filter(Boolean);
    return Array.from(new Set([...defaults, ...fromCatalog]));
  }, [labTestCatalog]);
  const [activeTab, setActiveTab] = useState("slots");
  const [selectedDoctor, setSelectedDoctor] = useState<string>("all");
  const [queueFilter, setQueueFilter] = useState<string>("all");
  const [patientSearch, setPatientSearch] = useState("");
  const [editSlotDoctorId, setEditSlotDoctorId] = useState<string | null>(null);
  const [slotDate, setSlotDate] = useState<Date>(() => istNow());
  const [selectedPatient, setSelectedPatient] = useState<any | null>(null);

  // Fetch schedules for selected slotDate (independent of context which is today-only)
  const slotDateStr = format(slotDate, "yyyy-MM-dd");
  const { data: dateSchedulesRaw, error: scheduleLoadError, isLoading: schedulesLoading, refetch: refetchDateSchedules } = useDoctorSchedules(slotDateStr);
  const [autoCreating, setAutoCreating] = useState(false);

  // Refresh OP Queue data when component mounts or tab switches to queue
  useEffect(() => {
    refreshData();
  }, []);

  // Also refresh when switching to the OP Queue tab
  useEffect(() => {
    if (activeTab === "queue") {
      refreshData();
    }
  }, [activeTab]);

  // Auto-create schedules for selected date if doctors don't have entries yet
  useEffect(() => {
    if (slotDateStr < istDateStr() || dateSchedulesRaw === undefined || autoCreating) return; // still loading or already creating
    const autoCreate = async () => {
      try {
        const staffDoctors = await (await import("@/modules/staff/services")).staffService.getStaff({ role: "Doctor", status: "Active" });
        const scheduledNames = new Set((dateSchedulesRaw || []).map((s: any) => (s.doctorName || "").toLowerCase()));
        const missingDoctors = staffDoctors.filter((d) => !scheduledNames.has((d.name || "").toLowerCase()));
        if (missingDoctors.length > 0) {
          setAutoCreating(true);
          await Promise.all(
            missingDoctors.map((doc) =>
              clinicService.createSchedule({
                doctorName: doc.name,
                specialization: doc.specialization || doc.designation || "",
                scheduleDate: slotDateStr,
                availableFrom: "9:00 AM",
                availableTo: "5:00 PM",
                consultationDuration: 30,
              } as any)
            )
          );
          refetchDateSchedules();
          setAutoCreating(false);
        }
      } catch (err) {
        console.warn("Could not auto-sync staff doctors for date:", err);
        setAutoCreating(false);
      }
    };
    autoCreate();
  }, [dateSchedulesRaw, slotDateStr]);

  const dateSchedules: DoctorSchedule[] = useMemo(() => {
    const deduped = (() => {
      const seen = new Map<string, any>();
      for (const s of (dateSchedulesRaw || []) as any[]) {
        const key = (s.doctorName || "").toLowerCase().trim();
        const prev = seen.get(key);
        if (!prev || (s.timeSlots || []).length > (prev.timeSlots || []).length) seen.set(key, s);
      }
      return Array.from(seen.values());
    })();
    return deduped.map((s: any) => ({
      id: s.id,
      doctorName: s.doctorName,
      specialization: s.specialization || "",
      availableFrom: s.availableFrom || "9:00 AM",
      availableTo: s.availableTo || "5:00 PM",
      consultationDuration: s.consultationDuration || 30,
      timeSlots: (s.timeSlots || []).map((ts: any) => ({
        id: ts.id,
        time: ts.time,
        maxPatients: ts.maxPatients ?? 5,
        bookedPatients: ts.bookedPatients ?? 0,
        isActive: ts.isActive ?? true,
      })),
    }));
  }, [dateSchedulesRaw]);

  // Multi-range slot management
  const [slotRanges, setSlotRanges] = useState<SlotRange[]>([]);
  const [savingSlots, setSavingSlots] = useState(false);
  const slotSaveInFlight = useRef(false);
  useEffect(() => { setEditSlotDoctorId(null); }, [slotDateStr]);

  // Removed: Add Doctor button and dialog - doctors auto-pull from staff

  // Consultation dialog state
  const [consultPatient, setConsultPatient] = useState<QueueEntry | null>(null);
  const [consultTab, setConsultTab] = useState("vitals");
  const [dayCareReferral, setDayCareReferral] = useState(false);
  const [consultDiagnosis, setConsultDiagnosis] = useState("");
  const [consultNotes, setConsultNotes] = useState("");
  const [consultVitals, setConsultVitals] = useState<Vitals>(emptyVitals());
  const [consultPrescriptions, setConsultPrescriptions] = useState<PrescriptionItem[]>([emptyPrescriptionItem()]);
  const [consultLabOrders, setConsultLabOrders] = useState<LabOrder[]>([]);
  /** Raw DB lab orders (by id) so the in-app report viewer gets full details. */
  const [labOrderDetails, setLabOrderDetails] = useState<Record<string, any>>({});
  const [reportViewerOrder, setReportViewerOrder] = useState<LabReportViewerOrder | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [consultFollowUp, setConsultFollowUp] = useState<Date | undefined>();
  const [newLabTest, setNewLabTest] = useState("");
  const [newLabPriority, setNewLabPriority] = useState<"Routine" | "Urgent">("Routine");
  const [newLabCategory, setNewLabCategory] = useState<LabCategory>("Blood");
  const [selectedLabTests, setSelectedLabTests] = useState<string[]>([]);
  const [labSearch, setLabSearch] = useState("");
  const [labCatFilter, setLabCatFilter] = useState<string>("All");

  const [newLabClinicalNotes, setNewLabClinicalNotes] = useState("");

  // Vitals dialog (separate for nurse entry from queue)
  const [vitalsPatient, setVitalsPatient] = useState<QueueEntry | null>(null);
  const [pendingAction, setPendingAction] = useState<{ type: "consult" | "daycare"; entry: QueueEntry } | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<RescheduleTarget | null>(null);
  const [cancelTarget, setCancelTarget] = useState<QueueEntry | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [completeConfirmOpen, setCompleteConfirmOpen] = useState(false);

  // Consultations already opened once in this session — reopening skips the confirmation prompt
  const [openedConsults, setOpenedConsults] = useState<Set<string>>(new Set());
  const [nurseVitals, setNurseVitals] = useState<Vitals>(emptyVitals());

  // Day Care sessions started from an OP encounter (keyed by appointment id)
  const [daycareByAppointment, setDaycareByAppointment] = useState<Record<string, { id: string; status: string }>>({});

  // IPD admissions started from an OP encounter (keyed by appointment id)
  const [ipdByAppointment, setIpdByAppointment] = useState<Record<string, { id: string; status: string; wardName?: string; bedNumber?: string }>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ids = queue.map((q) => q.id);
        if (ids.length === 0) { setIpdByAppointment({}); return; }
        const { data, error } = await supabase
          .from("ipd_admissions")
          .select("id, status, ward_name, bed_number, appointment_id")
          .in("appointment_id", ids);
        if (error) throw error;
        if (cancelled) return;
        const map: Record<string, { id: string; status: string; wardName?: string; bedNumber?: string }> = {};
        for (const a of (data || []) as any[]) {
          if (a.appointment_id) map[a.appointment_id] = { id: a.id, status: a.status, wardName: a.ward_name, bedNumber: a.bed_number };
        }
        setIpdByAppointment(map);
      } catch (err) {
        console.warn("Could not load IPD admissions for queue:", err);
      }
    })();
    return () => { cancelled = true; };
  }, [queueDate, queue]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const sessions = await daycareService.getSessions(queueDate);
        if (cancelled) return;
        const map: Record<string, { id: string; status: string }> = {};
        for (const s of (sessions || []) as any[]) {
          const apptId = s.appointmentId || s.appointment_id;
          if (apptId) map[apptId] = { id: s.id, status: s.status };
        }
        setDaycareByAppointment(map);
      } catch (err) {
        console.warn("Could not load Day Care sessions for queue:", err);
      }
    })();
    return () => { cancelled = true; };
  }, [queueDate, queue.length]);

  const printRef = useRef<HTMLDivElement>(null);

  // Date helpers
  const isPastDate = slotDateStr < istDateStr();
  const isTodayDate = slotDateStr === istDateStr();

  // Live clock (minutes since midnight) so slots freeze in realtime without a reload
  const [nowMinutes, setNowMinutes] = useState(() => {
    const n = istNow();
    return n.getHours() * 60 + n.getMinutes();
  });
  useEffect(() => {
    const id = setInterval(() => {
      const n = istNow();
      setNowMinutes(n.getHours() * 60 + n.getMinutes());
    }, 30000);
    return () => clearInterval(id);
  }, []);

  // A slot is only frozen once its 30-minute window has fully elapsed.
  // e.g. at 6:00 PM the 5:30 PM slot is closed, but at 6:20 PM the 6:00 PM slot is still open.
  const SLOT_LENGTH_MIN = 30;
  const isSlotPast = (slotTime: string): boolean => {
    if (isPastDate) return true;
    if (!isTodayDate) return false; // future dates are never frozen
    const [time, period] = slotTime.split(" ");
    const [h, m] = time.split(":").map(Number);
    let hours = h;
    if (period === "PM" && h !== 12) hours += 12;
    if (period === "AM" && h === 12) hours = 0;
    return nowMinutes >= hours * 60 + m + SLOT_LENGTH_MIN;
  };

  const editSlotDoctor = editSlotDoctorId ? dateSchedules.find((d) => d.id === editSlotDoctorId) ?? null : null;

  const parseTime12 = parseSlotTime;

  // Extract ranges from existing time slots for editing
  const extractRangesFromSlots = (doc: DoctorSchedule): SlotRange[] => {
    const activeSlots = doc.timeSlots.filter(s => s.isActive).sort((a, b) => parseTime12(a.time) - parseTime12(b.time));
    if (activeSlots.length === 0) return [{ from: "9:00 AM", to: "5:00 PM", tokensPerSlot: 5 }];
    const ranges: SlotRange[] = [];
    let rangeStart = activeSlots[0];
    let prevMin = parseTime12(rangeStart.time);
    let prevTokens = rangeStart.maxPatients;
    for (let i = 1; i < activeSlots.length; i++) {
      const currMin = parseTime12(activeSlots[i].time);
      const currTokens = activeSlots[i].maxPatients;
      // Break range if gap > 30min or token count changes
      if (currMin - prevMin > 30 || currTokens !== prevTokens) {
        // Close previous range
        const endMin = prevMin + 30;
        const endH24 = Math.floor((endMin % 1440) / 60);
        const endM = endMin % 60;
        const endPeriod = endH24 < 12 ? "AM" : "PM";
        const endH12 = endH24 === 0 ? 12 : endH24 > 12 ? endH24 - 12 : endH24;
        ranges.push({ from: rangeStart.time, to: `${endH12}:${endM.toString().padStart(2, "0")} ${endPeriod}`, tokensPerSlot: prevTokens });
        rangeStart = activeSlots[i];
      }
      prevMin = currMin;
      prevTokens = currTokens;
    }
    // Close last range
    const endMin2 = prevMin + 30;
    const endH242 = Math.floor((endMin2 % 1440) / 60);
    const endM2 = endMin2 % 60;
    const endPeriod2 = endH242 < 12 ? "AM" : "PM";
    const endH122 = endH242 === 0 ? 12 : endH242 > 12 ? endH242 - 12 : endH242;
    ranges.push({ from: rangeStart.time, to: `${endH122}:${endM2.toString().padStart(2, "0")} ${endPeriod2}`, tokensPerSlot: prevTokens });
    return ranges;
  };

  // Open manage slots dialog
  const openManageSlots = (docId: string) => {
    const doc = dateSchedules.find(d => d.id === docId);
    if (doc) {
      setSlotRanges(extractRangesFromSlots(doc));
    } else {
      setSlotRanges([{ from: "9:00 AM", to: "5:00 PM", tokensPerSlot: 5 }]);
    }
    setEditSlotDoctorId(docId);
  };

  const addSlotRange = () => setSlotRanges(prev => [...prev, { from: "9:00 AM", to: "5:00 PM", tokensPerSlot: 5 }]);

  // 30-min time options — full 24 hours, round the clock
  const timeOptions = useMemo(() => {
    const opts: string[] = [];
    for (let mins = 0; mins < 24 * 60; mins += 30) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      const period = h >= 12 ? "PM" : "AM";
      const h12 = h % 12 === 0 ? 12 : h % 12;
      opts.push(`${h12}:${m.toString().padStart(2, "0")} ${period}`);
    }
    return opts;
  }, []);
  const slotValidationError = validateSlotRanges(slotRanges);
  const removeSlotRange = (idx: number) => setSlotRanges(prev => prev.filter((_, i) => i !== idx));
  const updateSlotRange = (idx: number, field: keyof SlotRange, value: string | number) => {
    setSlotRanges(prev => prev.map((r, i) => i === idx ? { ...r, [field]: value } : r));
  };

  // Save slot configuration to DB
  const handleSaveSlotConfig = async () => {
    if (slotSaveInFlight.current) return;
    if (!editSlotDoctor || isPastDate) {
      toast.error("Select an editable doctor schedule before saving");
      return;
    }
    const validationError = validateSlotRanges(slotRanges);
    if (validationError) { toast.error(validationError); return; }
    slotSaveInFlight.current = true;
    setSavingSlots(true);
    try {
      await clinicService.saveSlotConfig(
        editSlotDoctor.id, slotDateStr,
        slotRanges[0]?.from || editSlotDoctor.availableFrom,
        slotRanges[slotRanges.length - 1]?.to || editSlotDoctor.availableTo,
        generateSlotsFromRanges(slotRanges),
      );

      toast.success("Slot configuration saved");
      setEditSlotDoctorId(null);
      refetchDateSchedules();
      refreshData();
    } catch (err: any) {
      toast.error(err.message || "Error saving slot configuration");
    } finally {
      slotSaveInFlight.current = false;
      setSavingSlots(false);
    }
  };

  // Queue actions
  const handleStartConsultation = async (entry: QueueEntry) => {
    try {
      await updateQueueStatus(entry.id, "In Consultation");
      toast.success(`Started consultation for ${entry.patientName}`);
    } catch (err: any) {
      toast.error("Could not start consultation: " + (err.message || "Please refresh the queue and try again."));
    }
  };

  const handleSendToDayCare = async (entry: QueueEntry) => {
    try {
      // Prevent duplicate Day Care sessions for the same patient on the same day
      const today = format(new Date(), "yyyy-MM-dd");
      const existing = await daycareService.getSessions(today);
      const dup = (existing || []).some(
        (s: any) =>
          (s.registration_number || s.registrationNumber) === entry.registrationNumber &&
          !["Discharged", "Cancelled", "Completed"].includes(s.status)
      );
      if (dup) {
        toast.error(`${entry.patientName} already has an active Day Care session today`);
        return;
      }
      // Pull identity from the patient master so Day Care shows the same details.
      const { data: patient } = await supabase
        .from("patients")
        .select("id, age, gender, mobile")
        .eq("registration_number", entry.registrationNumber)
        .maybeSingle();
      const created = await daycareService.createSession({
        patient_id: patient?.id ?? null,
        appointment_id: entry.id,
        patient_name: entry.patientName,
        registration_number: entry.registrationNumber,
        doctor_name: entry.doctorName,
        status: "In Progress",
        diagnosis: entry.diagnosis || "",
        session_date: format(new Date(), "yyyy-MM-dd"),
        hospital_id: hospitalId,
        admission_time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        gender: patient?.gender || "",
        mobile: patient?.mobile || "",
        age: patient?.age ?? null,
      } as any);
      // The OP encounter stays intact but leaves the active queue.
      await updateQueueStatus(entry.id, "Day Care");
      setDaycareByAppointment((prev) => ({
        ...prev,
        [entry.id]: { id: (created as any).id, status: "In Progress" },
      }));
      setConsultPatient(null);
      toast.success(`${entry.patientName} sent to Day Care`);
    } catch (err: any) {
      toast.error("Failed to send to Day Care: " + (err.message || "Unknown error"));
    }
  };

  const handleOpenVitalsDialog = (entry: QueueEntry) => {
    setVitalsPatient(entry);
    setNurseVitals(entry.vitals || emptyVitals());
  };

  const handleSaveVitals = () => {
    if (!vitalsPatient) return;
    const target = vitalsPatient;
    updateQueueVitals(target.id, nurseVitals)
      .then(() => { toast.success(`Vitals saved for ${target.patientName}`); setVitalsPatient(null); })
      .catch((e: any) => toast.error("Vitals were not saved: " + (e?.message || "please retry")));
  };

  const handleOpenConsultDialog = async (entry: QueueEntry) => {
    setConsultPatient(entry);
    setOpenedConsults((prev) => new Set(prev).add(entry.id));
    setConsultTab("vitals");
    setConsultDiagnosis(entry.diagnosis || "");
    setConsultNotes(entry.doctorNotes || "");
    setConsultVitals(entry.vitals || emptyVitals());
    setConsultPrescriptions(entry.structuredPrescription?.length ? [...entry.structuredPrescription] : [emptyPrescriptionItem()]);
    setConsultFollowUp(entry.followUpDate ? new Date(entry.followUpDate) : undefined);

    // Fetch lab orders from DB filtered by appointment_id
    try {
      const { diagnosticsService } = await import("@/modules/diagnostics/services");
      const dbOrders = await diagnosticsService.getLabOrders({ appointmentId: entry.id });
      const appointmentOrders = dbOrders.map((o: any): LabOrder => ({
        id: o.id,
        sent: true,
        testName: o.testName,
        category: o.category as LabCategory,
        priority: o.priority as "Routine" | "Urgent",
        status: o.status as LabOrder["status"],
        price: o.price,
        paymentStatus: o.paymentStatus as any,
        paymentMode: o.paymentMode as any,
        clinicalNotes: o.clinicalNotes,
        orderedBy: o.orderedBy,
        orderedAt: o.orderedAt ? new Date(o.orderedAt).toLocaleTimeString() : "",
        patientName: o.patientName,
        patientRegNo: o.patientRegNo,
        sampleCollectedAt: o.sampleCollectedAt ? new Date(o.sampleCollectedAt).toLocaleTimeString() : undefined,
        completedAt: o.completedAt ? new Date(o.completedAt).toLocaleTimeString() : undefined,
        results: (o.results || []).map((r: any) => ({
          parameter: r.parameter,
          value: r.value || "",
          unit: r.unit || "",
          normalRange: r.normalRange || "",
          isAbnormal: r.isAbnormal || false,
        })),
        reportNotes: o.reportNotes,
        reportFileUrl: o.reportFileUrl || "",
        reportFileName: o.reportFileName || "",
      }));
      setLabOrderDetails(Object.fromEntries(dbOrders.map((o: any) => [o.id, o])));
      setConsultLabOrders(appointmentOrders.length > 0 ? appointmentOrders : (entry.labOrders || []));
    } catch {
      setConsultLabOrders(entry.labOrders || []);
    }
  };

  const buildPrescriptionLines = () => consultPrescriptions
    .filter((p) => p.medicine.trim())
    .map((p) => `${p.medicine} ${p.dosage} – ${p.frequency}${p.duration ? ` for ${p.duration}` : ""}${p.instructions ? ` (${p.instructions})` : ""}`);

  /** Persists every consultation field. Throws if any write fails. Never changes status unless `complete`. */
  const persistConsultation = async (complete: boolean) => {
    if (!consultPatient) return;
    const id = consultPatient.id;
    await persistConsultationInOrder({
      saveVitals: consultVitals.bp || consultVitals.temperature ? () => updateQueueVitals(id, consultVitals) : undefined,
      saveLabOrders: consultLabOrders.length > 0
        ? async () => setConsultLabOrders(await updateQueueLabOrders(id, consultLabOrders))
        : undefined,
      saveFollowUp: consultFollowUp ? () => updateQueueFollowUp(id, format(consultFollowUp, "yyyy-MM-dd")) : undefined,
      syncPrescription: syncPrescriptionOrder,
      saveConsultation: (done) => updateQueueConsultation(id, {
        diagnosis: consultDiagnosis,
        prescription: buildPrescriptionLines(),
        structuredPrescription: consultPrescriptions.filter((p) => p.medicine.trim()),
        notes: consultNotes,
      }, { complete: done }),
    }, complete);
  };

  const handleSaveData = async () => {
    if (!consultPatient || isSaving) return;
    setIsSaving(true);
    try {
      await persistConsultation(false);
      toast.success(`Progress saved for ${consultPatient.patientName}`);
    } catch (e: any) {
      toast.error("Progress was not saved: " + (e?.message || "please retry"));
    } finally {
      setIsSaving(false);
    }
  };

  /** Labs tab: saves and sends only the lab orders to Diagnostics. */
  const handleSendLabOrders = async () => {
    if (!consultPatient || isSaving || consultLabOrders.length === 0) return;
    setIsSaving(true);
    try {
      const persisted = await updateQueueLabOrders(consultPatient.id, consultLabOrders);
      setConsultLabOrders(persisted);
      toast.success(`Lab orders sent to Diagnostics for ${consultPatient.patientName}`);
    } catch (e: any) {
      toast.error("Lab orders were not sent: " + (e?.message || "please retry"));
    } finally {
      setIsSaving(false);
    }
  };

  /** Creates/updates the Pharmacy prescription order for this visit (no stock deduction here). */
  const syncPrescriptionOrder = async () => {
    if (!consultPatient) return;
    const rx = consultPrescriptions.filter((p) => p.medicine.trim());
    try {
      await prescriptionOrderService.syncFromConsultation(
        consultPatient.id,
        rx.map((p) => ({
          medicineName: p.medicine,
          medicineId: p.medicineId || null,
          quantity: p.quantity && p.quantity > 0 ? p.quantity : undefined,
          dosage: p.dosage,
          frequency: p.frequency,
          duration: p.duration,
          instructions: p.instructions,
        })),
        consultDiagnosis,
      );
    } catch (e) {
      console.error("prescription order sync failed", e);
      throw e;
    }
  };

  const handleCompleteConsultation = () => {
    if (!consultPatient || isSaving) return;
    setCompleteConfirmOpen(true);
  };

  const handleConfirmComplete = async () => {
    if (!consultPatient) return;
    setCompleteConfirmOpen(false);
    if (isSaving) return;
    setIsSaving(true);
    try {
    await persistConsultation(true);
    toast.success(`Consultation completed for ${consultPatient.patientName}`);
    setConsultPatient(null);
    } catch (e: any) {
      toast.error("Consultation was not completed: " + (e?.message || "please retry"));
    } finally {
      setIsSaving(false);
    }
  };


  const addPrescriptionRow = () => setConsultPrescriptions((prev) => [...prev, emptyPrescriptionItem()]);
  const removePrescriptionRow = (idx: number) => setConsultPrescriptions((prev) => prev.filter((_, i) => i !== idx));
  const updatePrescriptionRow = (idx: number, field: keyof PrescriptionItem, value: string | number | null) => {
    setConsultPrescriptions((prev) => prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)));
  };

  /** Sets quantity, capped by available inventory stock (no deduction happens here). */
  const setPrescriptionQty = (idx: number, qty: number) => {
    setConsultPrescriptions((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const stock = item.availableStock ?? null;
        let next = Math.max(0, Math.floor(qty || 0));
        if (stock !== null && next > stock) {
          toast.error(`Only ${stock} unit(s) available for ${item.medicine || "this medicine"}`);
          next = stock;
        }
        return { ...item, quantity: next };
      }),
    );
  };

  /** Picking a medicine already prescribed merges into the existing row instead of duplicating. */
  const handleRxPick = (idx: number, m: any) => {
    const label = m.strength ? `${m.name} ${m.strength}` : m.name;
    setConsultPrescriptions((prev) => {
      const dupIdx = prev.findIndex((p, i) => i !== idx && (p.medicineId ? p.medicineId === m.id : p.medicine.trim().toLowerCase() === label.trim().toLowerCase()));
      if (dupIdx >= 0) {
        toast.info(`${label} already prescribed — quantity updated`);
        const stock = Number(m.stock) || 0;
        return prev
          .map((p, i) => (i === dupIdx ? { ...p, quantity: Math.min(stock, (p.quantity || 0) + 1) || 1, availableStock: stock, medicineId: m.id } : p))
          .filter((_, i) => i !== idx || prev.length === 1);
      }
      return prev.map((p, i) =>
        i === idx
          ? {
              ...p,
              medicine: label,
              medicineId: m.id,
              availableStock: Number(m.stock) || 0,
              dosage: m.strength || p.dosage,
              quantity: Math.min(Number(m.stock) || 0, p.quantity && p.quantity > 0 ? p.quantity : 1),
            }
          : p,
      );
    });
  };

  const addLabOrder = () => {
    if (!consultPatient || selectedLabTests.length === 0) return;
    const existing = new Set(consultLabOrders.map((l) => l.testName.toLowerCase()));
    const patientDetails = dbPatients.find((p: any) => p.registrationNumber === consultPatient.registrationNumber);
    const orders: LabOrder[] = selectedLabTests
      .filter((name) => !existing.has(name.toLowerCase()))
      .map((name, i) => {
        const testDef: any = labTestCatalog.find((t: any) => t.name === name);
        const paramCount = (testDef?.parameters || []).length;
        return {
          id: `lab-${Date.now()}-${i}`,
          testName: name,
          category: (testDef?.category || "Blood") as LabCategory,
          testType: (testDef?.testType === "panel" ? "panel" : "single") as "single" | "panel",
          parameterCount: paramCount,
          sampleType: testDef?.sampleType || undefined,
          priority: "Routine",
          status: "Ordered",
          price: testDef?.price || 0,
          clinicalNotes: newLabClinicalNotes || undefined,
          orderedBy: consultPatient.doctorName,
          orderedAt: new Date().toLocaleTimeString(),
          patientName: consultPatient.patientName,
          patientRegNo: consultPatient.registrationNumber,
          patientAge: patientDetails?.age ?? null,
          patientGender: patientDetails?.gender ?? null,
          patientMobile: patientDetails?.mobile ?? null,
          patientAddress: patientDetails?.address ?? null,
        } as LabOrder;
      });
    if (orders.length === 0) return;
    setConsultLabOrders((prev) => [...prev, ...orders]);
    setSelectedLabTests([]);
    setLabSearch("");
    setNewLabClinicalNotes("");
  };

  const removeLabOrder = (id: string) => setConsultLabOrders((prev) => prev.filter((l) => l.id !== id));

  /** Opens a completed lab report in-app (modal) without leaving the consultation. */
  const openLabReport = (lab: LabOrder) => {
    const raw = labOrderDetails[lab.id] || {};
    setReportViewerOrder({
      id: lab.id,
      testName: lab.testName,
      category: raw.category || lab.category,
      status: raw.status || lab.status,
      price: raw.price ?? lab.price,
      paymentStatus: raw.paymentStatus,
      paymentMode: raw.paymentMode,
      orderedBy: raw.orderedBy || lab.orderedBy,
      priority: raw.priority || lab.priority,
      orderedAt: raw.orderedAt,
      completedAt: raw.completedAt,
      sampleCollectedAt: raw.sampleCollectedAt,
      sampleId: raw.sampleId,
      sampleType: raw.sampleType,
      reportId: raw.reportId,
      collectedBy: raw.collectedBy,
      clinicalNotes: raw.clinicalNotes || lab.clinicalNotes,
      reportNotes: raw.reportNotes || lab.reportNotes,
      reportFileUrl: raw.reportFileUrl || lab.reportFileUrl,
      reportFileName: raw.reportFileName || lab.reportFileName,
      patientName: raw.patientName || lab.patientName,
      patientRegNo: raw.patientRegNo || lab.patientRegNo,
      patientAge: raw.patientAge ?? null,
      patientGender: raw.patientGender ?? null,
      patientMobile: raw.patientMobile ?? null,
      patientAddress: raw.patientAddress ?? null,
      patientSource: raw.patientSource || "OPD",
      results: (raw.results || lab.results || []).map((r: any) => ({
        parameter: r.parameter,
        value: r.value || "",
        unit: r.unit || "",
        normalRange: r.normalRange || "",
        isAbnormal: !!r.isAbnormal,
      })),
    });
  };

  // Active OP Queue = patients still needing OP/receptionist action.
  // Encounters moved to Day Care stay in the record but leave the active list.
  const filteredQueue =
    queueFilter === "all"
      ? queue.filter((q) => q.status !== "Day Care" && q.status !== "Converted to IPD")
      : queue.filter((q) => q.status === queueFilter);

  const { data: dbPatients = [] } = usePatients();
  const filteredPatients = dbPatients.filter(
    (p: any) =>
      (p.name || "").toLowerCase().includes(patientSearch.toLowerCase()) ||
      (p.registrationNumber || "").toLowerCase().includes(patientSearch.toLowerCase()) ||
      (p.mobile || "").includes(patientSearch)
  );

  const waitingCount = queue.filter((q) => q.status === "Waiting").length;
  const inConsultCount = queue.filter((q) => q.status === "In Consultation").length;
  const completedCount = queue.filter((q) => q.status === "Completed").length;

  const isReadOnly = consultPatient?.status === "Completed" || consultPatient?.status === "Day Care" || consultPatient?.status === "Converted to IPD";

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-xl font-display font-bold text-foreground">Clinic Management</h1>
        <p className="text-sm text-muted-foreground">Manage doctor schedules, monitor OP queue & view patient data</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <SummaryCard label="Total Doctors" value={dateSchedules.length} icon={<Users className="h-4 w-4" />} accent="text-primary" />
        <SummaryCard label="Waiting" value={waitingCount} icon={<Clock className="h-4 w-4" />} accent="text-warning" />
        <SummaryCard label="In Consultation" value={inConsultCount} icon={<CalendarIcon className="h-4 w-4" />} accent="text-info" />
        <SummaryCard label="Completed" value={completedCount} icon={<Users className="h-4 w-4" />} accent="text-success" />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="slots"><Clock className="h-4 w-4 mr-1.5" /> Doctor Slots</TabsTrigger>
          <TabsTrigger value="queue"><Users className="h-4 w-4 mr-1.5" /> OP Queue</TabsTrigger>
          <TabsTrigger value="patients"><Search className="h-4 w-4 mr-1.5" /> Patients</TabsTrigger>
          <TabsTrigger value="token-display"><Monitor className="h-4 w-4 mr-1.5" /> Token Display</TabsTrigger>
        </TabsList>

        {/* ─── Doctor Slot Management ─── */}
        <TabsContent value="slots">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <Button variant="outline" size="sm" onClick={() => setSlotDate(addDays(slotDate, -1))} disabled={isBefore(startOfDay(addDays(slotDate, -1)), startOfDay(istNow()))}>
              ‹ Prev
            </Button>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-[220px] justify-start text-left font-normal">
                  <CalendarDays className="h-4 w-4 mr-2" />
                  {format(slotDate, "EEE, dd/MM/yyyy")}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <CalendarComponent
                  mode="single"
                  selected={slotDate}
                  onSelect={(d) => d && setSlotDate(d)}
                  disabled={(date) => isBefore(startOfDay(date), startOfDay(istNow()))}
                  initialFocus
                  className="p-3 pointer-events-auto"
                />
              </PopoverContent>
            </Popover>
            <Button variant="outline" size="sm" onClick={() => setSlotDate(addDays(slotDate, 1))}>
              Next ›
            </Button>
            <div className="flex items-center gap-1 ml-1">
              <Button variant={isTodayDate ? "default" : "ghost"} size="sm" onClick={() => setSlotDate(istNow())}>Today</Button>
              <Button variant={isSameDay(slotDate, addDays(istNow(), 1)) ? "default" : "ghost"} size="sm" onClick={() => setSlotDate(addDays(istNow(), 1))}>Tomorrow</Button>
            </div>
            {!isTodayDate && !isPastDate && (
              <Badge variant="outline" className="text-xs text-primary border-primary/30 bg-primary/5">
                Creating slots for {format(slotDate, "dd MMM yyyy")}
              </Badge>
            )}
            <Select value={selectedDoctor} onValueChange={setSelectedDoctor}>
              <SelectTrigger className="w-[220px] ml-auto"><SelectValue placeholder="Filter by doctor">{selectedDoctor === "all" ? "All Doctors" : selectedDoctor}</SelectValue></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Doctors</SelectItem>
                {dateSchedules.map((d) => (<SelectItem key={d.id} value={d.doctorName}>{d.doctorName}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
          {autoCreating && (
            <p className="text-xs text-muted-foreground mb-3">Preparing schedules for {format(slotDate, "dd MMM yyyy")}…</p>
          )}

          {scheduleLoadError && <p role="alert" className="text-sm text-destructive mb-3">Could not load doctor schedules. <Button variant="link" size="sm" onClick={() => refetchDateSchedules()}>Retry</Button></p>}
          {schedulesLoading && <p role="status" className="text-sm text-muted-foreground mb-3">Loading schedules…</p>}
          <div className="space-y-4">
            {dateSchedules.filter((d) => selectedDoctor === "all" || d.doctorName === selectedDoctor).map((doc) => (
              <div key={doc.id} className="bg-card rounded-xl border border-border p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-foreground">{doc.doctorName}</h3>
                    <p className="text-xs text-muted-foreground">{doc.specialization}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => openManageSlots(doc.id)} disabled={isPastDate}>
                    <ClockIcon className="h-3.5 w-3.5 mr-1.5" /> Manage Slots
                  </Button>
                </div>
                {isPastDate && <Badge variant="outline" className="text-xs text-muted-foreground">Read Only</Badge>}
                <div className="flex items-center gap-4 text-xs text-muted-foreground mb-3">
                  <span className="flex items-center gap-1"><ClockIcon className="h-3.5 w-3.5" /> {doc.availableFrom} – {doc.availableTo}</span>
                  <span>{doc.consultationDuration} min/consultation</span>
                  <span>{doc.timeSlots.filter((s) => s.isActive).length} active slots</span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {[...doc.timeSlots].filter(s => s.isActive).sort((a, b) => parseTime12(a.time) - parseTime12(b.time)).map((slot) => {
                    const past = isSlotPast(slot.time);
                    const max = Math.max(1, slot.maxPatients);
                    const left = Math.max(0, max - slot.bookedPatients);
                    const pct = (slot.bookedPatients / max) * 100;
                    const full = left === 0;
                    // Traffic colours: green = plenty free, amber = filling, orange = almost full, red = booked out
                    const tone = full ? "full" : pct >= 80 ? "critical" : pct >= 50 ? "filling" : "open";
                    const toneBox = {
                      open: "border-success/40 bg-success/5",
                      filling: "border-warning/40 bg-warning/5",
                      critical: "border-orange-500/40 bg-orange-500/5",
                      full: "border-destructive/40 bg-destructive/10",
                    }[tone];
                    const toneText = {
                      open: "text-success",
                      filling: "text-warning",
                      critical: "text-orange-500",
                      full: "text-destructive",
                    }[tone];
                    const toneBar = {
                      open: "bg-success",
                      filling: "bg-warning",
                      critical: "bg-orange-500",
                      full: "bg-destructive",
                    }[tone];
                    return (
                      <div key={slot.time} className={cn("rounded-lg border p-3 text-center transition-all", past ? "border-border/50 bg-muted/40 opacity-50" : toneBox)}>
                        <p className={cn("text-sm font-medium", past ? "text-muted-foreground line-through" : "text-foreground")}>{slot.time}</p>
                        <p className={cn("text-xs font-semibold mt-1", past ? "text-muted-foreground" : toneText)}>
                          {past ? "Closed" : `${slot.bookedPatients}/${max}`}
                        </p>
                        {!past && (
                          <p className="text-[10px] text-muted-foreground mt-0.5">{full ? "No tokens left" : `${left} left`}</p>
                        )}
                        <div className="w-full bg-muted rounded-full h-1.5 mt-1.5">
                          <div className={cn("h-1.5 rounded-full transition-all", past ? "bg-muted-foreground/30" : toneBar)} style={{ width: `${Math.min(pct, 100)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center gap-4 text-xs text-muted-foreground mt-3 pt-3 border-t border-border">
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-success" /> Available</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-warning" /> Filling Up</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> Almost Full</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-destructive" /> Full</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/40" /> Closed (past)</span>
                </div>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* ─── OP Queue ─── */}
        <TabsContent value="queue">
          <div className="flex items-center gap-3 mb-4">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="justify-start">
                  <CalendarDays className="h-4 w-4 mr-2" />
                  {format(new Date(`${queueDate}T00:00:00`), "dd/MM/yyyy")}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <CalendarComponent
                  mode="single"
                  selected={new Date(`${queueDate}T00:00:00`)}
                  onSelect={(d) => d && setQueueDate(format(d, "yyyy-MM-dd"))}
                  initialFocus
                  className="p-3 pointer-events-auto"
                />
              </PopoverContent>
            </Popover>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => setQueueDate(format(new Date(), "yyyy-MM-dd"))}>Today</Button>
              <Button variant="ghost" size="sm" onClick={() => setQueueDate(format(addDays(istNow(), 1), "yyyy-MM-dd"))}>Tomorrow</Button>
            </div>
            <Select value={queueFilter} onValueChange={setQueueFilter}>
              <SelectTrigger className="w-[200px]"><SelectValue placeholder="Filter status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Active OP Queue</SelectItem>
                <SelectItem value="Day Care">Moved to Day Care</SelectItem>
                <SelectItem value="Converted to IPD">Converted to IPD</SelectItem>
                <SelectItem value="Waiting">Waiting</SelectItem>
                <SelectItem value="In Consultation">In Consultation</SelectItem>
                <SelectItem value="Completed">Completed</SelectItem>
                <SelectItem value="No Show">No Show</SelectItem>
                <SelectItem value="Cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="bg-card rounded-xl border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Token</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Doctor</TableHead>
                  <TableHead>Slot</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Vitals</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredQueue.map((q) => (
                  <TableRow key={q.id}>
                    <TableCell className="font-mono font-bold text-foreground">{q.tokenNo}</TableCell>
                    <TableCell>
                      <p className="font-medium text-foreground">{q.patientName}</p>
                      <p className="text-xs text-muted-foreground">{q.registrationNumber}</p>
                      {q.chiefComplaint && (
                        <p className="text-xs text-primary mt-0.5">{q.chiefComplaint}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{q.doctorName}</TableCell>
                    <TableCell className="text-sm">{q.timeSlot}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={cn("text-xs", opdTypeColor[q.opdType])}>{q.opdType}</Badge>
                    </TableCell>
                    <TableCell>
                      {q.vitals?.bp ? (
                        <Badge variant="outline" className="text-xs bg-success/10 text-success border-success/20">
                          <Heart className="h-3 w-3 mr-1" /> Done
                        </Badge>
                      ) : (
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => handleOpenVitalsDialog(q)} disabled={q.status === "Completed" || q.status === "No Show"}>
                          <Activity className="h-3 w-3 mr-1" /> Add
                        </Button>
                      )}
                    </TableCell>
                    <TableCell>
                      {q.status === "Day Care" ? (
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-xs",
                            ["Completed", "Discharged"].includes(daycareByAppointment[q.id]?.status || "")
                              ? statusColor.Completed
                              : statusColor["Day Care"]
                          )}
                        >
                          {["Completed", "Discharged"].includes(daycareByAppointment[q.id]?.status || "")
                            ? "Completed (Day Care)"
                            : "Day Care"}
                        </Badge>
                      ) : q.status === "Converted to IPD" ? (
                        <Badge variant="outline" className={cn("text-xs", statusColor["Converted to IPD"])}>
                          {ipdByAppointment[q.id]?.status === "Discharged" ? "IPD Discharged" : "Converted to IPD"}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className={cn("text-xs", statusColor[q.status])}>{q.status}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      {q.status === "Waiting" && (
                        <Button size="sm" variant="outline" disabled={pendingQueueUpdates.has(q.id)} onClick={() => handleStartConsultation(q)}>{pendingQueueUpdates.has(q.id) ? "Starting…" : "Start"}</Button>
                      )}
                      {q.status === "In Consultation" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              // Only confirm the first time; afterwards reopen the record directly
                              if (openedConsults.has(q.id) || q.diagnosis) handleOpenConsultDialog(q);
                              else setPendingAction({ type: "consult", entry: q });
                            }}
                          >
                            <Stethoscope className="h-3.5 w-3.5 mr-1" /> {openedConsults.has(q.id) || q.diagnosis ? "Resume" : "Consult"}
                          </Button>
                        </>
                      )}
                      {q.status === "Converted to IPD" && (
                        <>
                          {ipdByAppointment[q.id] && (
                            <Button size="sm" variant="outline" onClick={() => navigate("/ipd")}>
                              <BedDouble className="h-3.5 w-3.5 mr-1" /> View IPD
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => handleOpenConsultDialog(q)}>
                            <Eye className="h-3.5 w-3.5 mr-1" /> OP Record
                          </Button>
                        </>
                      )}
                      {q.status === "Day Care" && (
                        <>
                          {daycareByAppointment[q.id] && (
                            <Button size="sm" variant="outline" onClick={() => navigate(`/day-care/${daycareByAppointment[q.id].id}`)}>
                              <Sun className="h-3.5 w-3.5 mr-1" /> View Day Care
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => handleOpenConsultDialog(q)}>
                            <Eye className="h-3.5 w-3.5 mr-1" /> OP Record
                          </Button>
                        </>
                      )}
                      {q.status === "Waiting" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={pendingQueueUpdates.has(q.id)}
                            onClick={() =>
                              setRescheduleTarget({
                                id: q.id,
                                patientName: q.patientName,
                                registrationNumber: q.registrationNumber,
                                doctorName: q.doctorName,
                                timeSlot: q.timeSlot,
                                tokenNo: q.tokenNo,
                                status: q.status,
                              })
                            }
                          >
                            <CalendarPlus className="h-3.5 w-3.5 mr-1" /> Reschedule
                          </Button>
                          <Button size="sm" variant="ghost" disabled={pendingQueueUpdates.has(q.id)} className="text-destructive hover:text-destructive" onClick={() => setCancelTarget(q)}>
                            <X className="h-3.5 w-3.5 mr-1" /> Cancel
                          </Button>
                        </>
                      )}
                      {q.status === "Completed" && q.diagnosis && (
                        <Button size="sm" variant="ghost" onClick={() => handleOpenConsultDialog(q)}>
                          <Eye className="h-3.5 w-3.5 mr-1" /> View
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {filteredQueue.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">No entries found</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* ─── Patients Data ─── */}
        <TabsContent value="patients">
          <div className="flex items-center gap-3 mb-4">
            <div className="relative max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={patientSearch} onChange={(e) => setPatientSearch(e.target.value)} placeholder="Search name, reg. no., or mobile" className="pl-9 h-10" />
            </div>
          </div>
          <div className="bg-card rounded-xl border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reg. No.</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Mobile</TableHead>
                  <TableHead>Age/Gender</TableHead>
                  <TableHead>Blood Group</TableHead>
                  <TableHead>Conditions</TableHead>
                  <TableHead>Registered</TableHead>
                  <TableHead>-</TableHead>
                  <TableHead className="text-right">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPatients.map((p: any) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-sm font-medium text-foreground">{p.registrationNumber}</TableCell>
                    <TableCell className="font-medium text-foreground">{p.name}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{p.mobile}</TableCell>
                    <TableCell className="text-sm">{p.dob ? `${new Date().getFullYear() - new Date(p.dob).getFullYear()}` : "-"} / {p.gender}</TableCell>
                    <TableCell className="text-sm">{p.bloodGroup || "-"}</TableCell>
                    <TableCell className="text-sm">{p.chronicConditions || "-"}</TableCell>
                    <TableCell className="text-sm">{p.createdAt ? formatDateDisplay(p.createdAt.split("T")[0]) : "-"}</TableCell>
                    <TableCell><Badge variant="outline">-</Badge></TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => setSelectedPatient(p)}><Eye className="h-4 w-4 mr-1" /> View</Button>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredPatients.length === 0 && (
                  <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">No patients found</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* ─── Token Display Board ─── */}
        <TabsContent value="token-display">
          <TokenDisplayBoard queue={queue} schedules={schedules} />
        </TabsContent>
      </Tabs>

      {/* ─── Nurse Vitals Entry Dialog ─── */}
      {/* ─── Manage Slots Dialog ─── */}
      <Dialog open={!!editSlotDoctor} onOpenChange={(v) => !v && !savingSlots && setEditSlotDoctorId(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {editSlotDoctor && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display flex items-center gap-2">
                  <ClockIcon className="h-5 w-5 text-primary" /> Manage Slots — {editSlotDoctor.doctorName}
                </DialogTitle>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="sm" className="justify-start font-normal">
                        <CalendarDays className="h-4 w-4 mr-2" />
                        {format(slotDate, "EEE, dd/MM/yyyy")}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarComponent
                        mode="single"
                        selected={slotDate}
                        onSelect={(d) => d && setSlotDate(d)}
                        disabled={(date) => isBefore(startOfDay(date), startOfDay(istNow()))}
                        initialFocus
                        className="p-3 pointer-events-auto"
                      />
                    </PopoverContent>
                  </Popover>
                  <Button variant="ghost" size="sm" onClick={() => setSlotDate(istNow())}>Today</Button>
                  <Button variant="ghost" size="sm" onClick={() => setSlotDate(addDays(istNow(), 1))}>Tomorrow</Button>
                  <span className="text-xs text-muted-foreground">· 30-minute booking windows</span>
                </div>
              </DialogHeader>

              <div className="space-y-3">
                {slotRanges.map((range, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-muted/40 rounded-lg p-3">
                    <div className="col-span-4 space-y-1.5">
                      <Label className="text-xs">From</Label>
                      <Select value={range.from} onValueChange={(v) => updateSlotRange(idx, "from", v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent className="max-h-[260px]">
                          {timeOptions.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-4 space-y-1.5">
                      <Label className="text-xs">To</Label>
                      <Select value={range.to} onValueChange={(v) => updateSlotRange(idx, "to", v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent className="max-h-[260px]">
                          {timeOptions.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-3 space-y-1.5">
                      <Label className="text-xs">Tokens / slot</Label>
                      <Input
                        type="number"
                        min={1}
                        value={range.tokensPerSlot}
                        onChange={(e) => updateSlotRange(idx, "tokensPerSlot", Math.max(1, Number(e.target.value) || 1))}
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9"
                        disabled={slotRanges.length === 1}
                        onClick={() => removeSlotRange(idx)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={addSlotRange}>
                  <Plus className="h-3.5 w-3.5 mr-1.5" /> Add Session
                </Button>

                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs font-medium text-muted-foreground mb-2">
                    Preview — {generateSlotsFromRanges(slotRanges).length} slots
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-[160px] overflow-y-auto">
                    {generateSlotsFromRanges(slotRanges).map((s) => (
                      <Badge key={s.time} variant="outline" className="text-[11px]">{s.time}</Badge>
                    ))}
                  </div>
                </div>
              </div>

              {slotValidationError && <p role="alert" className="text-sm text-destructive">{slotValidationError}</p>}
              <DialogFooter>
                <Button variant="outline" disabled={savingSlots} onClick={() => setEditSlotDoctorId(null)}>Cancel</Button>
                <Button onClick={handleSaveSlotConfig} disabled={savingSlots || !!slotValidationError}>
                  <Save className="h-4 w-4 mr-1.5" /> {savingSlots ? "Saving…" : "Save Slots"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!vitalsPatient} onOpenChange={(v) => !v && setVitalsPatient(null)}>
        <DialogContent className="max-w-md">
          {vitalsPatient && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display flex items-center gap-2">
                  <Activity className="h-5 w-5 text-primary" /> Record Vitals
                </DialogTitle>
                <div className="flex gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">{vitalsPatient.patientName}</Badge>
                  <Badge variant="outline" className="text-xs font-mono">{vitalsPatient.registrationNumber}</Badge>
                </div>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs flex items-center gap-1"><Heart className="h-3 w-3" /> Blood Pressure</Label>
                  <Input value={nurseVitals.bp} onChange={(e) => setVitalField(setNurseVitals, "bp", e.target.value)} placeholder="120/80 mmHg" inputMode="decimal" pattern="[0-9/]*" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs flex items-center gap-1"><Thermometer className="h-3 w-3" /> Temperature</Label>
                  <Input value={nurseVitals.temperature} onChange={(e) => setVitalField(setNurseVitals, "temperature", e.target.value)} placeholder="98.6 °F" inputMode="decimal" pattern="[0-9.]*" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs flex items-center gap-1"><Weight className="h-3 w-3" /> Weight (kg)</Label>
                  <Input value={nurseVitals.weight} onChange={(e) => setVitalField(setNurseVitals, "weight", e.target.value)} placeholder="70" inputMode="decimal" pattern="[0-9.]*" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Height</Label>
                  <HeightFtInInput value={nurseVitals.height} onChange={(cm) => setVitalField(setNurseVitals, "height", cm)} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">SpO2 (%)</Label>
                  <Input value={nurseVitals.spo2} onChange={(e) => setVitalField(setNurseVitals, "spo2", e.target.value)} placeholder="98" inputMode="numeric" pattern="[0-9]*" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Pulse (bpm)</Label>
                  <Input value={nurseVitals.pulse} onChange={(e) => setVitalField(setNurseVitals, "pulse", e.target.value)} placeholder="72" inputMode="numeric" pattern="[0-9]*" />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setVitalsPatient(null)}>Cancel</Button>
                <Button onClick={handleSaveVitals}><Activity className="h-4 w-4 mr-1.5" /> Save Vitals</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Enhanced Consultation Dialog ─── */}
      <Dialog open={!!consultPatient} onOpenChange={(v) => { if (!v) { setConsultPatient(null); setDayCareReferral(false); } }}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto pb-0">
          {consultPatient && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display flex items-center gap-2">
                  <Stethoscope className="h-5 w-5 text-primary" />
                  {isReadOnly ? "Consultation Summary" : "Consultation"}
                </DialogTitle>
                <div className="flex flex-wrap gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">{consultPatient.patientName}</Badge>
                  <Badge variant="outline" className="text-xs font-mono">{consultPatient.registrationNumber}</Badge>
                  <Badge variant="outline" className={cn("text-xs", opdTypeColor[consultPatient.opdType])}>{consultPatient.opdType}</Badge>
                  <Badge variant="outline" className="text-xs">{consultPatient.timeSlot}</Badge>
                  {consultPatient.chiefComplaint && (
                    <Badge variant="secondary" className="text-xs">Problem: {consultPatient.chiefComplaint}</Badge>
                  )}
                </div>
              </DialogHeader>

              {/* Consult tabs */}
              <Tabs value={consultTab} onValueChange={setConsultTab}>
                <TabsList className="w-full grid grid-cols-6">
                  <TabsTrigger value="history" className="text-xs"><FileText className="h-3.5 w-3.5 mr-1" /> History</TabsTrigger>
                  <TabsTrigger value="vitals" className="text-xs"><Activity className="h-3.5 w-3.5 mr-1" /> Vitals</TabsTrigger>
                  <TabsTrigger value="labs" className="text-xs"><FlaskConical className="h-3.5 w-3.5 mr-1" /> Labs</TabsTrigger>
                  <TabsTrigger value="diagnosis" className="text-xs"><Stethoscope className="h-3.5 w-3.5 mr-1" /> Diagnosis</TabsTrigger>
                  <TabsTrigger value="prescription" className="text-xs"><Pill className="h-3.5 w-3.5 mr-1" /> Rx</TabsTrigger>
                  <TabsTrigger value="followup" className="text-xs"><CalendarPlus className="h-3.5 w-3.5 mr-1" /> Follow-up</TabsTrigger>
                </TabsList>

                {/* History Tab */}
                <TabsContent value="history" className="mt-4">
                  <PatientHistoryPanel
                    registrationNumber={consultPatient.registrationNumber}
                    currentAppointmentId={consultPatient.id}
                  />
                </TabsContent>

                {/* Vitals Tab */}
                <TabsContent value="vitals" className="mt-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs flex items-center gap-1"><Heart className="h-3 w-3 text-destructive" /> BP</Label>
                      <Input value={consultVitals.bp} onChange={(e) => setVitalField(setConsultVitals, "bp", e.target.value)} placeholder="120/80" disabled={isReadOnly} inputMode="decimal" pattern="[0-9/]*" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs flex items-center gap-1"><Thermometer className="h-3 w-3 text-warning" /> Temp (°F)</Label>
                      <Input value={consultVitals.temperature} onChange={(e) => setVitalField(setConsultVitals, "temperature", e.target.value)} placeholder="98.6" disabled={isReadOnly} inputMode="decimal" pattern="[0-9.]*" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Weight (kg)</Label>
                      <Input value={consultVitals.weight} onChange={(e) => setVitalField(setConsultVitals, "weight", e.target.value)} placeholder="70" disabled={isReadOnly} inputMode="decimal" pattern="[0-9.]*" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Height</Label>
                      <HeightFtInInput value={consultVitals.height} onChange={(cm) => setVitalField(setConsultVitals, "height", cm)} disabled={isReadOnly} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">SpO2 (%)</Label>
                      <Input value={consultVitals.spo2} onChange={(e) => setVitalField(setConsultVitals, "spo2", e.target.value)} placeholder="98" disabled={isReadOnly} inputMode="numeric" pattern="[0-9]*" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Pulse (bpm)</Label>
                      <Input value={consultVitals.pulse} onChange={(e) => setVitalField(setConsultVitals, "pulse", e.target.value)} placeholder="72" disabled={isReadOnly} inputMode="numeric" pattern="[0-9]*" />
                    </div>
                  </div>
                </TabsContent>

                {/* Diagnosis Tab */}
                <TabsContent value="diagnosis" className="mt-4 space-y-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-muted-foreground">Diagnosis *</Label>
                    <DiagnosisSelect
                      doctorName={consultPatient?.doctorName}
                      fallbackSpecialty={schedules.find((d) => d.doctorName === consultPatient?.doctorName)?.specialization}
                      value={consultDiagnosis}
                      onChange={setConsultDiagnosis}
                      disabled={isReadOnly}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-muted-foreground"><FileText className="h-3 w-3 inline mr-1" /> Doctor's Notes</Label>
                    <Textarea value={consultNotes} onChange={(e) => setConsultNotes(e.target.value)} placeholder="Clinical observations, follow-up instructions..." rows={4} disabled={isReadOnly} />
                  </div>
                </TabsContent>

                {/* Prescription Tab */}
                <TabsContent value="prescription" className="mt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-semibold flex items-center gap-1"><Pill className="h-4 w-4" /> Structured Prescription</Label>
                    {!isReadOnly && (
                      <Button size="sm" variant="outline" onClick={addPrescriptionRow}><Plus className="h-3.5 w-3.5 mr-1" /> Add Medicine</Button>
                    )}
                  </div>
                  <div className="space-y-3">
                    {consultPrescriptions.map((rx, idx) => (
                      <div key={idx} className="border border-border rounded-lg p-3 space-y-2 bg-muted/30">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-muted-foreground">Medicine #{idx + 1}</span>
                          {!isReadOnly && consultPrescriptions.length > 1 && (
                            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => removePrescriptionRow(idx)}><Trash2 className="h-3 w-3 text-destructive" /></Button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <RxMedicineInput
                            value={rx.medicine}
                            disabled={isReadOnly}
                            onChange={(v) => setConsultPrescriptions((prev) => prev.map((p, i) => (i === idx ? { ...p, medicine: v, medicineId: null, availableStock: null } : p)))}
                            onPick={(m) => handleRxPick(idx, m)}
                          />
                          <Input value={rx.dosage} onChange={(e) => updatePrescriptionRow(idx, "dosage", e.target.value)} placeholder="Dosage (e.g. 500mg)" disabled={isReadOnly} className="text-sm" />
                        </div>
                        {!isReadOnly && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-medium text-muted-foreground">Qty</span>
                            <Input
                              type="number"
                              min={0}
                              value={rx.quantity ?? 1}
                              onChange={(e) => setPrescriptionQty(idx, Number(e.target.value))}
                              className="h-8 w-20 text-xs"
                            />
                            {[5, 10, 15, 20].map((q) => (
                              <Button
                                key={q}
                                type="button"
                                size="sm"
                                variant={rx.quantity === q ? "default" : "outline"}
                                className="h-7 px-2.5 text-xs"
                                onClick={() => setPrescriptionQty(idx, q)}
                              >
                                {q}
                              </Button>
                            ))}
                            {rx.availableStock !== null && rx.availableStock !== undefined && (
                              <Badge variant="outline" className="text-[10px]">Available: {rx.availableStock}</Badge>
                            )}
                          </div>
                        )}
                        {isReadOnly && rx.quantity ? (
                          <p className="text-[11px] text-muted-foreground">Qty: {rx.quantity}</p>
                        ) : null}
                        <div className="grid grid-cols-3 gap-2">
                          <Select value={rx.frequency} onValueChange={(v) => updatePrescriptionRow(idx, "frequency", v)} disabled={isReadOnly}>
                            <SelectTrigger className="text-xs h-9"><SelectValue placeholder="Frequency" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Once daily">Once daily</SelectItem>
                              <SelectItem value="Twice daily">Twice daily</SelectItem>
                              <SelectItem value="Thrice daily">Thrice daily</SelectItem>
                              <SelectItem value="SOS">SOS (as needed)</SelectItem>
                              <SelectItem value="Before meals">Before meals</SelectItem>
                              <SelectItem value="After meals">After meals</SelectItem>
                              <SelectItem value="At bedtime">At bedtime</SelectItem>
                              <SelectItem value="Weekly">Weekly</SelectItem>
                            </SelectContent>
                          </Select>
                          <Input value={rx.duration} onChange={(e) => updatePrescriptionRow(idx, "duration", e.target.value)} placeholder="Duration (e.g. 7 days)" disabled={isReadOnly} className="text-xs" />
                          <Input value={rx.instructions} onChange={(e) => updatePrescriptionRow(idx, "instructions", e.target.value)} placeholder="Instructions" disabled={isReadOnly} className="text-xs" />
                        </div>
                      </div>
                    ))}
                  </div>
                </TabsContent>

                {/* Labs Tab */}
                <TabsContent value="labs" className="mt-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-semibold flex items-center gap-1"><FlaskConical className="h-4 w-4" /> Lab Test Orders</Label>
                    {isReadOnly && consultPatient && (
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => consultPatient && handleOpenConsultDialog(consultPatient)}>
                        <Clock className="h-3 w-3 mr-1" /> Refresh Status
                      </Button>
                    )}
                  </div>
                  {!isReadOnly && (
                    <div className="space-y-3 bg-muted/30 rounded-lg p-4 border border-border">
                      <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground">Browse by category</Label>
                        <div className="flex flex-wrap gap-1">
                          {["All", "Favorites", ...labCategories].map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setLabCatFilter(c)}
                              className={cn(
                                "px-2.5 py-1 rounded-full border text-[11px] transition-colors",
                                labCatFilter === c
                                  ? "bg-primary text-primary-foreground border-primary"
                                  : "bg-background border-border hover:bg-accent"
                              )}
                            >
                              {c === "Favorites" ? "⭐ Favorites" : `${labCatEmojis[c] ? `${labCatEmojis[c]} ` : ""}${c}`}
                            </button>
                          ))}
                        </div>
                        {selectedLabTests.length > 0 && (
                          <div className="flex flex-wrap gap-1 pb-1">
                            {selectedLabTests.map((name) => (
                              <Badge key={name} variant="secondary" className="text-[10px] gap-1">
                                {name}
                                <button type="button" onClick={() => setSelectedLabTests((prev) => prev.filter((n) => n !== name))} className="hover:text-destructive">×</button>
                              </Badge>
                            ))}
                          </div>
                        )}
                        <Input
                          value={labSearch}
                          onChange={(e) => setLabSearch(e.target.value)}
                          placeholder="Type to search tests (e.g. CBC, sugar, thyroid)..."
                          className="h-9 text-xs"
                        />
                        {(() => {
                          const q = labSearch.trim().toLowerCase();
                          if (!q && labCatFilter === "All") return null;
                          const matches = labTestCatalog
                            .filter((t: any) => (!q || t.name.toLowerCase().includes(q)))
                            .filter((t: any) =>
                              labCatFilter === "All" ? true : labCatFilter === "Favorites" ? !!t.isFavorite : t.category === labCatFilter
                            )
                            .slice()
                            .sort((a: any, b: any) => (Number(!!b.isFavorite) - Number(!!a.isFavorite)) || a.name.localeCompare(b.name));
                          const panels = matches.filter((t: any) => t.testType === "panel").slice(0, 40);
                          const singles = matches.filter((t: any) => t.testType !== "panel").slice(0, 80);
                          const renderRow = (t: any, isPanel: boolean) => {
                            const checked = selectedLabTests.includes(t.name);
                            const count = (t.parameters || []).length;
                            return (
                              <button
                                type="button"
                                key={t.id}
                                onClick={() => setSelectedLabTests((prev) => (checked ? prev.filter((n) => n !== t.name) : [...prev, t.name]))}
                                className={cn("w-full text-left px-3 py-2 text-xs flex items-start justify-between gap-2 hover:bg-accent", checked && "bg-accent/60")}
                              >
                                <span className="min-w-0">
                                  <span className="flex items-center gap-1.5 flex-wrap">
                                    {isPanel && <span aria-hidden>🩸</span>}
                                    <span className="font-medium">{t.isFavorite ? "⭐ " : ""}{t.name}</span>
                                    {isPanel && (
                                      <Badge variant="outline" className="text-[9px] border-primary/30 text-primary bg-primary/5">Panel</Badge>
                                    )}
                                  </span>
                                  <span className="block text-[10px] text-muted-foreground">
                                    {t.category}{isPanel && count > 0 ? ` • includes ${count} parameters` : ""}
                                  </span>
                                </span>
                                <span className="text-muted-foreground whitespace-nowrap">{t.price ? `₹${t.price}` : ""}{checked ? " ✓" : ""}</span>
                              </button>
                            );
                          };
                          return (
                            <div className="max-h-56 overflow-y-auto border border-border rounded-md bg-popover divide-y divide-border">
                              {panels.length > 0 && (
                                <>
                                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground bg-muted/50">Panels / Profiles</div>
                                  {panels.map((t: any) => renderRow(t, true))}
                                </>
                              )}
                              {singles.length > 0 && (
                                <>
                                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground bg-muted/50">Individual Tests</div>
                                  {singles.map((t: any) => renderRow(t, false))}
                                </>
                              )}
                              {matches.length === 0 && (
                                <div className="px-3 py-2 text-xs text-muted-foreground">No tests found</div>
                              )}
                            </div>
                          );
                        })()}

                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Clinical Notes (optional)</Label>
                        <Input value={newLabClinicalNotes} onChange={(e) => setNewLabClinicalNotes(e.target.value)} placeholder="e.g. Fasting sample, suspected typhoid..." className="text-xs" />
                      </div>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <Button size="sm" onClick={addLabOrder} disabled={selectedLabTests.length === 0}>
                          <Plus className="h-3.5 w-3.5 mr-1" /> Add {selectedLabTests.length > 0 ? `${selectedLabTests.length} ` : ""}Test{selectedLabTests.length > 1 ? "s" : ""}
                        </Button>
                        {selectedLabTests.length > 0 && (
                          <span className="text-xs text-muted-foreground">
                            Total ₹{selectedLabTests.reduce((s, n) => s + Number((labTestCatalog as any[]).find((t: any) => t.name === n)?.price || 0), 0)}
                          </span>
                        )}
                      </div>

                    </div>
                  )}
                  {consultLabOrders.length > 0 ? (
                    <div className="space-y-2">
                      {consultLabOrders.map((lab) => (
                        <div key={lab.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border border-border rounded-lg p-3 bg-card">
                          <div className="flex items-center gap-2 flex-wrap">
                            <FlaskConical className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm font-medium text-foreground">{lab.testName}</span>
                            {lab.testType === "panel" && (
                              <Badge variant="outline" className="text-[10px] border-primary/30 text-primary bg-primary/5">
                                Panel{lab.parameterCount ? ` • ${lab.parameterCount} params` : ""}
                              </Badge>
                            )}
                            {lab.sent ? (
                              <Badge variant="outline" className="text-[10px] text-success border-success/20 bg-success/10">
                                <CheckCircle2 className="h-3 w-3 mr-0.5" /> Sent
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] text-muted-foreground">Not sent</Badge>
                            )}
                            <Badge variant="outline" className={cn("text-[10px]", lab.status === "Completed" ? "text-success border-success/20 bg-success/10" : lab.status === "In Progress" ? "text-info border-info/20 bg-info/10" : "text-muted-foreground")}>{lab.status}</Badge>
                            {lab.status === "Completed" && (
                              <Badge variant="outline" className="text-[10px] text-success border-success/20 bg-success/10 cursor-pointer">
                                <CheckCircle2 className="h-3 w-3 mr-0.5" /> Report Ready
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1 self-end sm:self-auto">
                            {lab.status === "Completed" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => openLabReport(lab)}
                              >
                                <Eye className="h-3 w-3 mr-1" /> View Report
                              </Button>
                            )}
                            {!isReadOnly && lab.status === "Ordered" && !lab.sent && (
                              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => removeLabOrder(lab.id)}><Trash2 className="h-3 w-3 text-destructive" /></Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground text-center py-4">No lab orders yet</p>
                  )}
                  {!isReadOnly && consultLabOrders.length > 0 && (
                    <div className="flex justify-end">
                      <Button size="sm" variant="secondary" onClick={handleSendLabOrders} disabled={isSaving}>
                        <Save className="h-4 w-4 mr-1.5" /> {isSaving ? "Sending…" : "Save & Send"}
                      </Button>
                    </div>
                  )}
                </TabsContent>

                {/* Follow-up Tab */}
                <TabsContent value="followup" className="mt-4 space-y-3">
                  <Label className="text-sm font-semibold flex items-center gap-1"><CalendarPlus className="h-4 w-4" /> Schedule Follow-up</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !consultFollowUp && "text-muted-foreground")} disabled={isReadOnly}>
                        <CalendarIcon className="h-4 w-4 mr-2" />
                        {consultFollowUp ? format(consultFollowUp, "dd/MM/yyyy") : "Select follow-up date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarComponent
                        mode="single"
                        selected={consultFollowUp}
                        onSelect={setConsultFollowUp}
                        disabled={(date) => isBefore(date, startOfDay(istNow()))}
                        initialFocus
                        className="p-3 pointer-events-auto"
                      />
                    </PopoverContent>
                  </Popover>
                  {consultFollowUp && (
                    <div className="bg-muted/50 rounded-lg p-3 flex items-center justify-between">
                      <p className="text-sm text-foreground">Follow-up scheduled for <strong>{format(consultFollowUp, "dd/MM/yyyy")}</strong></p>
                      {!isReadOnly && (
                        <Button size="sm" variant="ghost" onClick={() => setConsultFollowUp(undefined)}><X className="h-3.5 w-3.5" /></Button>
                      )}
                    </div>
                  )}

                  {!isReadOnly && (
                    <div className="border-t border-border pt-3 space-y-2">
                      <Label className="text-sm font-semibold flex items-center gap-1"><Sun className="h-4 w-4" /> Day Care Referral</Label>
                      {!dayCareReferral ? (
                        <Button size="sm" variant="ghost" className="px-0 h-auto text-primary" onClick={() => setDayCareReferral(true)}>
                          Refer this patient to Day Care…
                        </Button>
                      ) : (
                        <div className="bg-muted/50 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm text-foreground">Referral started. Send the patient to Day Care Services when ready.</p>
                          <div className="flex gap-2">
                            <Button size="sm" variant="ghost" onClick={() => setDayCareReferral(false)}>Cancel referral</Button>
                            <Button size="sm" variant="outline" onClick={() => setPendingAction({ type: "daycare", entry: consultPatient })}>
                              <Sun className="h-4 w-4 mr-1.5" /> Send to Day Care
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </TabsContent>
              </Tabs>

              <div className="sticky bottom-0 -mx-6 mt-2 flex items-center justify-end gap-2 border-t border-border bg-background px-6 py-3">
                <Button variant="outline" onClick={() => { setConsultPatient(null); setDayCareReferral(false); }} disabled={isSaving}>{isReadOnly ? "Close" : "Cancel"}</Button>
                {!isReadOnly && (
                  <>
                    <Button variant="secondary" onClick={handleSaveData} disabled={isSaving}>
                      <Save className="h-4 w-4 mr-1.5" /> {isSaving ? "Saving…" : "Save Progress"}
                    </Button>
                    <Button onClick={handleCompleteConsultation} disabled={isSaving}>
                      <Stethoscope className="h-4 w-4 mr-1.5" /> Complete Consultation
                    </Button>
                  </>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Patient Detail Dialog ─── */}
      <Dialog open={!!selectedPatient} onOpenChange={(v) => !v && setSelectedPatient(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedPatient && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display">{selectedPatient.name}</DialogTitle>
                <div className="flex flex-wrap gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">{selectedPatient.registrationNumber}</Badge>
                  <Badge variant="outline" className="text-xs">{selectedPatient.dob ? `${new Date().getFullYear() - new Date(selectedPatient.dob).getFullYear()} yrs` : "-"} · {selectedPatient.gender}</Badge>
                  <Badge variant="outline" className="text-xs">{selectedPatient.mobile}</Badge>
                </div>
              </DialogHeader>
              <div className="bg-muted/50 rounded-lg p-4 grid grid-cols-3 gap-4 text-sm">
                <div><p className="text-xs text-muted-foreground">Blood Group</p><p className="font-medium text-foreground">{selectedPatient.bloodGroup || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Chronic Conditions</p><p className="font-medium text-foreground">{selectedPatient.chronicConditions || "-"}</p></div>
                <div><p className="text-xs text-muted-foreground">Address</p><p className="font-medium text-foreground">{selectedPatient.address || "-"}</p></div>
              </div>
              <div>
                <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-1.5"><FileText className="h-4 w-4" /> Patient Information</h4>
                <div className="border border-border rounded-lg p-4 space-y-2 text-sm">
                  <div className="grid grid-cols-2 gap-2">
                    <div><p className="text-xs text-muted-foreground">Emergency Contact</p><p className="text-foreground">{selectedPatient.emergencyContact || "-"}</p></div>
                    <div><p className="text-xs text-muted-foreground">Date of Birth</p><p className="text-foreground">{selectedPatient.dob ? formatDateDisplay(selectedPatient.dob) : "-"}</p></div>
                    <div><p className="text-xs text-muted-foreground">Registered On</p><p className="text-foreground">{selectedPatient.createdAt ? formatDateDisplay(selectedPatient.createdAt.split("T")[0]) : "-"}</p></div>
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirm Consult / Day Care action */}
      <Dialog open={!!pendingAction} onOpenChange={(o) => !o && setPendingAction(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">
              {pendingAction?.type === "consult" ? "Start Consultation?" : "Send to Day Care?"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {pendingAction?.type === "consult"
              ? `Open the consultation record for ${pendingAction?.entry.patientName} (Token ${pendingAction?.entry.tokenNo}).`
              : `${pendingAction?.entry.patientName} (Token ${pendingAction?.entry.tokenNo}) will be admitted to Day Care Services. Duplicate sessions for the same day are blocked.`}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingAction(null)} disabled={actionBusy}>Cancel</Button>
            <Button
              disabled={actionBusy}
              onClick={async () => {
                if (!pendingAction) return;
                const { type, entry } = pendingAction;
                setActionBusy(true);
                try {
                  if (type === "consult") {
                    await handleOpenConsultDialog(entry);
                  } else {
                    await handleSendToDayCare(entry);
                    setConsultPatient(null);
                    setDayCareReferral(false);
                  }
                  setPendingAction(null);
                } finally {
                  setActionBusy(false);
                }
              }}
            >
              {actionBusy ? "Please wait…" : pendingAction?.type === "consult" ? "Start Consultation" : "Send to Day Care"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Doctor dialog removed - doctors auto-pull from staff */}

      {/* ─── Reschedule Appointment ─── */}
      <RescheduleDialog
        target={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onDone={() => { refreshData(); refetchDateSchedules(); }}
      />

      {/* ─── Cancel Appointment confirmation ─── */}
      <Dialog open={!!cancelTarget} onOpenChange={(o) => !o && !pendingQueueUpdates.has(cancelTarget?.id || "") && setCancelTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Cancel Appointment?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {cancelTarget?.patientName} (Token {cancelTarget?.tokenNo}) will be removed from today's active queue.
          </p>
          <DialogFooter>
            <Button variant="outline" disabled={pendingQueueUpdates.has(cancelTarget?.id || "")} onClick={() => setCancelTarget(null)}>Keep Appointment</Button>
            <Button
              variant="destructive"
              disabled={pendingQueueUpdates.has(cancelTarget?.id || "")}
              onClick={async () => {
                if (!cancelTarget) return;
                try {
                  await updateQueueStatus(cancelTarget.id, "Cancelled");
                  toast.success(`Appointment cancelled for ${cancelTarget.patientName}`);
                  setCancelTarget(null);
                } catch (err: any) {
                  toast.error("Could not cancel appointment: " + (err.message || "Please refresh the queue and try again."));
                }
              }}
            >
              {pendingQueueUpdates.has(cancelTarget?.id || "") ? "Cancelling…" : "Cancel Appointment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Complete Consultation confirmation ─── */}
      <Dialog open={completeConfirmOpen} onOpenChange={(o) => !o && setCompleteConfirmOpen(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Complete this consultation?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            All vitals, lab orders, diagnosis, prescription and follow-up will be saved first. The consultation is marked complete only if everything saves successfully.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompleteConfirmOpen(false)} disabled={isSaving}>
              Cancel
            </Button>
            <Button onClick={handleConfirmComplete} disabled={isSaving}>
              {isSaving ? "Completing…" : "Confirm & Complete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LabReportViewerDialog order={reportViewerOrder} onClose={() => setReportViewerOrder(null)} />
    </div>
  );
};


const SummaryCard = ({ label, value, icon, accent }: { label: string; value: number; icon: React.ReactNode; accent: string }) => (
  <div className="bg-card rounded-xl border border-border p-4">
    <div className="flex items-center gap-2 mb-2">
      <span className={accent}>{icon}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
    <p className="text-2xl font-bold text-foreground">{value}</p>
  </div>
);

const TokenDisplayBoard = ({ queue, schedules }: { queue: QueueEntry[]; schedules: DoctorSchedule[] }) => {
  const doctorQueues = schedules.map((doc) => {
    const docQueue = queue.filter((q) => q.doctorName === doc.doctorName);
    const serving = docQueue.find((q) => q.status === "In Consultation");
    const waiting = docQueue.filter((q) => q.status === "Waiting");
    const completed = docQueue.filter((q) => q.status === "Completed");
    const estWaitMin = waiting.length * 10;
    return { doc, serving, waiting, completed, estWaitMin };
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Live token status — suitable for waiting area display</p>
        <Badge variant="outline" className="animate-pulse text-success border-success/30 bg-success/10">● LIVE</Badge>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {doctorQueues.map(({ doc, serving, waiting, completed, estWaitMin }) => (
          <div key={doc.id} className="bg-card rounded-xl border border-border overflow-hidden">
            <div className="bg-primary/5 border-b border-border px-5 py-3">
              <h3 className="font-semibold text-foreground">{doc.doctorName}</h3>
              <p className="text-xs text-muted-foreground">{doc.specialization}</p>
            </div>
            <div className="p-5">
              <div className="text-center mb-4">
                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Now Serving</p>
                {serving ? (
                  <div>
                    <span className="text-4xl font-bold text-primary">{serving.tokenNo}</span>
                    <p className="text-sm text-foreground mt-1">{serving.patientName}</p>
                  </div>
                ) : (
                  <span className="text-2xl font-bold text-muted-foreground">—</span>
                )}
              </div>
              {waiting.length > 0 && (
                <div className="mb-3">
                  <p className="text-xs text-muted-foreground mb-2">Up Next</p>
                  <div className="flex flex-wrap gap-2">
                    {waiting.slice(0, 6).map((w) => (
                      <Badge key={w.id} variant="outline" className="text-base font-mono font-bold px-3 py-1">{w.tokenNo}</Badge>
                    ))}
                    {waiting.length > 6 && <Badge variant="outline" className="text-xs">+{waiting.length - 6} more</Badge>}
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between text-xs text-muted-foreground pt-3 border-t border-border">
                <span>Completed: {completed.length}</span>
                <span>Waiting: {waiting.length}</span>
                <span>~{estWaitMin} min wait</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ClinicManagement;
