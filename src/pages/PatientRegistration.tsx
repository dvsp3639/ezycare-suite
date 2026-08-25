import { useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { istDateStr } from "@/lib/datetime";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Search, UserPlus, Save, Printer, Calendar, Clock, X, Loader2, Gift, Stethoscope, Pill, FlaskConical, Activity, Pencil } from "lucide-react";
import { useCreatePatient, useUpdatePatient } from "@/modules/patients/hooks";
import { patientService } from "@/modules/patients/services";
import { useDoctorSchedules, useAppointments, useCreateAppointment } from "@/modules/clinic/hooks";
import { clinicService } from "@/modules/clinic/services";
import { snakeToCamel } from "@/lib/caseConverter";
import { cn, toTitleCaseName, toTitleCaseNameLive } from "@/lib/utils";
import TimeSlotPicker from "@/components/TimeSlotPicker";
import ChronicConditionsSelect from "@/components/patients/ChronicConditionsSelect";
import PatientProblemSelect from "@/components/patients/PatientProblemSelect";

import { buildLetterhead, printHtmlDocument } from "@/lib/letterhead";
import { renderOpdReceiptBody, opdReceiptStyles, type OpdReceiptTemplate } from "@/lib/printTemplates";
import { useHospitalProfile } from "@/modules/diagnostics/useHospitalProfile";
import { escapeHtml } from "@/lib/escapeHtml";


const formatDateDisplay = (dateStr: string) => {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
};

// Convert ISO yyyy-mm-dd -> dd/mm/yyyy for display in text input
const isoToDisplay = (iso: string) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return "";
  return `${d}/${m}/${y}`;
};

// Auto-format user input as dd/mm/yyyy while typing
const maskDobInput = (raw: string) => {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  const parts: string[] = [];
  if (digits.length > 0) parts.push(digits.slice(0, 2));
  if (digits.length >= 3) parts.push(digits.slice(2, 4));
  if (digits.length >= 5) parts.push(digits.slice(4, 8));
  return parts.join("/");
};

// Convert dd/mm/yyyy -> yyyy-mm-dd; returns "" if invalid/incomplete
const displayToIso = (display: string) => {
  const m = display.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return "";
  const [, dd, mm, yyyy] = m;
  const d = parseInt(dd, 10), mo = parseInt(mm, 10), y = parseInt(yyyy, 10);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900) return "";
  return `${yyyy}-${mm}-${dd}`;
};

interface UIPatient {
  id: string;
  registrationNumber: string;
  name: string;
  mobile: string;
  dob: string;
  age: number | null;
  gender: string;
  emergencyContact: string;
  bloodGroup: string;
  address: string;
  chronicConditions: string;
}

const emptyForm = {
  name: "", mobile: "", age: "", gender: "Male", emergencyContact: "",
  bloodGroup: "", address: "", chronicConditions: "",
};

const PatientRegistration = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UIPatient[] | null>(null);
  const [nameResults, setNameResults] = useState<UIPatient[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const { data: hospitalProfile } = useHospitalProfile();
  const [selectedPatient, setSelectedPatient] = useState<UIPatient | null>(null);
  const [isRegistered, setIsRegistered] = useState(false);
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [showAddNew, setShowAddNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [updating, setUpdating] = useState(false);

  // OPD Booking
  const [showOPD, setShowOPD] = useState(false);
  const [showBookConfirm, setShowBookConfirm] = useState(false);
  const [pendingPrint, setPendingPrint] = useState(false);
  const [opdDate, setOpdDate] = useState(istDateStr());
  const [opdDoctor, setOpdDoctor] = useState("");
  const [opdTimeSlot, setOpdTimeSlot] = useState("");
  const [opdProblem, setOpdProblem] = useState("");

  const [showTimePicker, setShowTimePicker] = useState(false);
  const [paymentMode, setPaymentMode] = useState("Cash");
  const [doctorFees, setDoctorFees] = useState<Record<string, number>>({});

  // Clinical history + free follow-up status
  const [history, setHistory] = useState<any[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [followup, setFollowup] = useState<any | null>(null);

  const createPatient = useCreatePatient();
  const updatePatient = useUpdatePatient();
  const createAppointment = useCreateAppointment();
  const qc = useQueryClient();
  const [bookingBusy, setBookingBusy] = useState(false);

  // Fetch schedules for the selected OPD date (today or any future date).
  // Slots are created in Clinic Management — never auto-created here, so the
  // booking screen always mirrors exactly what was configured for that date.
  const { data: rawSchedules, isLoading: schedulesLoading, refetch: refetchSchedules } = useDoctorSchedules(opdDate || undefined);
  const autoCreatingSchedules = false;

  // Only show doctors who have time slots configured (deduped by doctor name)
  const schedules = (() => {
    const withSlots = (rawSchedules || []).filter((s: any) => (s.timeSlots || []).length > 0) as any[];
    const seen = new Map<string, any>();
    for (const s of withSlots) {
      const key = (s.doctorName || "").toLowerCase().trim();
      const prev = seen.get(key);
      if (!prev || (s.timeSlots || []).length > (prev.timeSlots || []).length) seen.set(key, s);
    }
    return Array.from(seen.values());
  })();

  // Tokens still open for a doctor's schedule on the selected date
  const tokensLeft = (s: any) =>
    (s?.timeSlots || [])
      .filter((t: any) => t.isActive !== false)
      .reduce((n: number, t: any) => n + Math.max(0, (t.maxPatients ?? 0) - (t.bookedPatients ?? 0)), 0);

  const addDays = (iso: string, n: number) => {
    const d = new Date(`${iso}T00:00:00`);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  // Load doctor OPD consultation fees from staff records
  useEffect(() => {
    (async () => {
      try {
        const { staffService } = await import("@/modules/staff/services");
        const docs = await staffService.getStaff({ role: "Doctor", status: "Active" });
        const map: Record<string, number> = {};
        docs.forEach((d: any) => { map[(d.name || "").toLowerCase().trim()] = Number(d.consultation_fee) || 0; });
        setDoctorFees(map);
      } catch { /* ignore */ }
    })();
  }, []);

  // Fetch today's appointments for token calculation
  const todayStr = istDateStr();
  const { data: rawAppointments } = useAppointments(opdDate || todayStr);

  // Unified search: name (>=3 chars, non-digit) or mobile (10 digits)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setNameResults(null);
      setSearchResults(null);
      return;
    }
    const digitsOnly = /^\d+$/.test(q);
    if (digitsOnly) {
      setNameResults(null);
      if (q.length >= 10) {
        handleMobileSearch(q);
      }
      return;
    }
    if (q.length < 3) {
      setNameResults(null);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const found = await patientService.search(q);
        const uiPatients: UIPatient[] = found.map((p) => snakeToCamel(p) as UIPatient);
        setNameResults(uiPatients);
      } catch (err: any) {
        toast.error(err.message || "Error searching patients");
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleMobileSearch = async (mobile: string) => {
    if (mobile.length < 10) {
      toast.error("Enter a valid 10-digit mobile number");
      return;
    }
    setSearching(true);
    setNameResults(null);
    try {
      const found = await patientService.getByMobile(mobile);
      const uiPatients: UIPatient[] = found.map((p) => snakeToCamel(p) as UIPatient);
      setSearchResults(uiPatients);
      setSelectedPatient(null);
      setIsRegistered(false);
      setShowOPD(false);
      setShowAddNew(false);
      if (uiPatients.length === 0) {
        setForm({ ...emptyForm, mobile });
      }
    } catch (err: any) {
      toast.error(err.message || "Error searching patients");
    } finally {
      setSearching(false);
    }
  };

  const selectPatient = (p: UIPatient) => {
    setSelectedPatient(p);
    setForm({
      name: p.name, mobile: p.mobile, age: p.age != null ? String(p.age) : "", gender: p.gender,
      emergencyContact: p.emergencyContact || "", bloodGroup: p.bloodGroup || "",
      address: p.address || "", chronicConditions: p.chronicConditions || "",
    });
    setIsRegistered(true);
    setRegistrationNumber(p.registrationNumber);
    setSearchResults(null);
    setShowAddNew(false);
    setEditMode(false);
    loadPatientContext(p.id, p.registrationNumber);
  };

  const loadPatientContext = async (patientId: string | null, regNo: string) => {
    setHistoryLoading(true);
    setHistory(null);
    setFollowup(null);
    try {
      const [rows, status] = await Promise.all([
        patientService.getHistory({ patientId, registrationNumber: regNo }),
        patientService.getFollowupStatus({ patientId, registrationNumber: regNo }).catch(() => null),
      ]);
      setHistory(rows);
      setFollowup(status);
    } catch (err: any) {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleAddNewPatient = (prefillName = "") => {
    setShowAddNew(true);
    setSelectedPatient(null);
    setIsRegistered(false);
    setEditMode(false);
    setRegistrationNumber("");
    setForm({ ...emptyForm, mobile: /^\d+$/.test(searchQuery) ? searchQuery : "", name: prefillName });
  };

  const updateField = (key: string, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  // Registered patient details are read-only until "Edit Details" is clicked
  const locked = isRegistered && !editMode;

  const handleSave = async () => {
    if (!form.name || !form.mobile || !form.age || !form.address) {
      toast.error("Please fill all required fields");
      return;
    }
    const ageNum = parseInt(form.age, 10);
    if (isNaN(ageNum) || ageNum < 0 || ageNum > 120) {
      toast.error("Enter a valid age (0-120)");
      return;
    }
    setSaving(true);
    try {
      // Check for duplicates
      const existing = await patientService.getByMobile(form.mobile);
      const duplicate = existing.find(
        (p) => p.mobile === form.mobile && p.name.toLowerCase() === form.name.toLowerCase()
      );
      if (duplicate) {
        toast.error("A patient with this name and mobile number already exists");
        setSaving(false);
        return;
      }

      const regNum = await patientService.generateRegistrationNumber();
      const newPatient = await createPatient.mutateAsync({
        registrationNumber: regNum,
        name: toTitleCaseName(form.name),
        mobile: form.mobile,
        dob: null,
        age: ageNum,
        gender: form.gender as "Male" | "Female" | "Other",
        emergencyContact: form.emergencyContact,
        bloodGroup: form.bloodGroup,
        address: form.address,
        chronicConditions: form.chronicConditions,
      });

      const uiPatient = snakeToCamel(newPatient) as UIPatient;
      setRegistrationNumber(regNum);
      setIsRegistered(true);
      setSelectedPatient(uiPatient);
      setShowSaveDialog(true);
      setShowAddNew(false);
    } catch (err: any) {
      toast.error(err.message || "Error saving patient");
    } finally {
      setSaving(false);
    }
  };

  // Get selected doctor's schedule for time slots
  const selectedDoctorSchedule = schedules.find((d: any) => d.id === opdDoctor);
  const selectedDoctorName = (selectedDoctorSchedule?.doctorName || "").toLowerCase().trim();
  // A free follow-up is only valid with the SAME doctor the patient previously consulted.
  const followupApplies =
    !!followup?.eligible &&
    !!selectedDoctorName &&
    (followup.doctor_name || "").toLowerCase().trim() === selectedDoctorName;
  const opdType = followupApplies ? "Follow Up" : "Normal";
  const consultationFee = followupApplies ? 0 : (doctorFees[selectedDoctorName] ?? 0);

  const printOpdReceipt = (tokenNo: number, doctorName: string) => {
    const e = escapeHtml;
    const lh = buildLetterhead(hospitalProfile as any, { title: "OP Consultation Receipt", module: "opd" });
    const template = ((hospitalProfile as any)?.letterheadModules?.opd?.templateId ||
      "classic") as OpdReceiptTemplate;
    const data = {
      patient: form.name,
      regNo: registrationNumber,
      ageGender: `${form.age || "—"} / ${form.gender || "—"}`,
      mobile: form.mobile || "—",
      doctor: doctorName,
      date: formatDateDisplay(opdDate),
      timeSlot: opdTimeSlot,
      tokenNo: String(tokenNo),
      opdType,
      problem: opdProblem,
      paymentMode: followupApplies ? "Free Follow-up" : paymentMode || "—",
      fee: followupApplies ? "₹0 (Waived)" : `₹${consultationFee}`,
    };
    const html = `
      <html><head><title>OP Receipt – ${e(form.name)}</title>
      <style>
        ${lh.styles}
        ${opdReceiptStyles(template)}
      </style></head><body><div class="lh-doc">
      ${lh.header}
      ${renderOpdReceiptBody(template, data)}
      ${lh.footer}
      </div></body></html>`;
    printHtmlDocument(html, { title: "OP Receipt" });
  };

  const handleOPDSave = async (print: boolean) => {
    if (!opdDate || !opdType || !opdDoctor || !opdTimeSlot) {
      toast.error("Please fill all OPD booking details");
      return;
    }

    const doctor = schedules.find((d: any) => d.id === opdDoctor);
    if (!doctor) return;

    const now = new Date();
    const checkInTime = `${now.getHours() > 12 ? now.getHours() - 12 : now.getHours()}:${now.getMinutes().toString().padStart(2, "0")} ${now.getHours() >= 12 ? "PM" : "AM"}`;

    try {
      // Atomic backend booking: capacity/token-limit check, duplicate guard,
      // per-date token assignment and slot counter update in a single step.
      setBookingBusy(true);
      const booked = await clinicService.bookAppointment({
        doctorScheduleId: doctor.id,
        timeSlot: opdTimeSlot,
        appointmentDate: opdDate,
        patientName: form.name,
        registrationNumber,
        patientId: selectedPatient?.id || null,
        opdType,
        consultationFee,
        paymentMode: followupApplies ? "Free Follow-up" : paymentMode,
        paymentStatus: followupApplies ? "Waived" : "Paid",
        checkInTime,
        chiefComplaint: opdProblem,

      });
      const tokenNo = booked.token_no;
      await Promise.all([refetchSchedules(), qc.invalidateQueries({ queryKey: ["clinic"] })]);

      toast.success(`OPD booked successfully${print ? " — Printing..." : ""}`, {
        description: `${form.name} | ${formatDateDisplay(opdDate)} | ${opdTimeSlot} | Token ${tokenNo}`,
      });
      if (print) printOpdReceipt(tokenNo, doctor.doctorName);
      setShowOPD(false);
      setOpdDate("");
      setOpdDoctor("");
      setOpdTimeSlot("");
      setOpdProblem("");

    } catch (err: any) {
      toast.error(err?.message || "Error booking OPD");
    } finally {
      setBookingBusy(false);
    }
  };

  const resetForm = () => {
    setForm(emptyForm);
    setSelectedPatient(null);
    setIsRegistered(false);
    setRegistrationNumber("");
    setSearchQuery("");
    setSearchResults(null);
    setNameResults(null);
    setShowOPD(false);
    setShowAddNew(false);
    setHistory(null);
    setFollowup(null);
    setEditMode(false);
  };

  const cancelEdit = () => {
    const p = selectedPatient;
    if (p) {
      setForm({
        name: p.name, mobile: p.mobile, age: p.age != null ? String(p.age) : "", gender: p.gender,
        emergencyContact: p.emergencyContact || "", bloodGroup: p.bloodGroup || "",
        address: p.address || "", chronicConditions: p.chronicConditions || "",
      });
    }
    setEditMode(false);
  };

  const handleUpdate = async () => {
    if (!selectedPatient) return;
    if (!form.name.trim() || !form.mobile || !form.age || !form.address.trim()) {
      toast.error("Please fill all required fields");
      return;
    }
    if (!/^\d{10}$/.test(form.mobile)) {
      toast.error("Enter a valid 10-digit mobile number");
      return;
    }
    const ageNum = parseInt(form.age, 10);
    if (isNaN(ageNum) || ageNum < 0 || ageNum > 120) {
      toast.error("Enter a valid age (0-120)");
      return;
    }
    setUpdating(true);
    try {
      const updated = await updatePatient.mutateAsync({
        id: selectedPatient.id,
        updates: {
          name: toTitleCaseName(form.name),
          mobile: form.mobile,
          age: ageNum,
          gender: form.gender as "Male" | "Female" | "Other",
          emergencyContact: form.emergencyContact,
          bloodGroup: form.bloodGroup,
          address: form.address.trim(),
          chronicConditions: form.chronicConditions,
        },
      });
      setSelectedPatient(snakeToCamel(updated) as UIPatient);
      setEditMode(false);
      toast.success("Patient details updated");
    } catch (err: any) {
      toast.error(err?.message || "Error updating patient details");
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-display font-bold text-foreground">Patient Registration</h1>
          <p className="text-sm text-muted-foreground">Search or register new patients</p>
        </div>
        <div className="flex gap-2">
          {isRegistered && (
            <Button onClick={() => setShowOPD(true)} size="sm">
              <Calendar className="mr-2 h-4 w-4" />
              Book OPD
            </Button>
          )}
        </div>
      </div>

      {/* Free follow-up status */}
      {isRegistered && followup && (
        <div
          className={cn(
            "rounded-xl border p-4 mb-6 flex flex-wrap items-center gap-3 animate-fade-in",
            followup.eligible ? "border-primary/30 bg-primary/5" : "border-border bg-muted/30",
          )}
        >
          <Gift className={cn("h-4 w-4", followup.eligible ? "text-primary" : "text-muted-foreground")} />
          {followup.eligible ? (
            <>
              <span className="text-sm font-semibold text-foreground">Free follow-up available</span>
              <Badge variant="secondary">Valid till {formatDateDisplay(String(followup.expiry_date).slice(0, 10))}</Badge>
              <Badge variant="outline">{followup.days_left} day(s) remaining</Badge>
              {followup.doctor_name && <Badge variant="outline">Dr. {followup.doctor_name}</Badge>}
            </>
          ) : (
            <span className="text-sm text-muted-foreground">
              No free follow-up available
              {followup.reason === "expired" && followup.expiry_date
                ? ` — window closed on ${formatDateDisplay(String(followup.expiry_date).slice(0, 10))}`
                : followup.reason === "no_previous_visit"
                ? ` — first consultation (window ${followup.window_days || 15} days after visit)`
                : ""}
            </span>
          )}
        </div>
      )}

      {/* Patient Search */}
      <div className="bg-card rounded-xl border border-border p-5 mb-6">
        <Label className="text-sm font-medium text-foreground mb-2 block">Search Patient</Label>
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1 max-w-md">
            <Input
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                setSelectedPatient(null);
                setIsRegistered(false);
                setShowOPD(false);
                // Clearing the input closes both dropdowns immediately
                if (!val.trim()) {
                  setNameResults(null);
                  setSearchResults(null);
                }
              }}
              placeholder="Type name or 10-digit mobile number"
              className="h-11 pr-10"
              onKeyDown={(e) => e.key === "Enter" && /^\d{10,}$/.test(searchQuery.replace(/\D/g, "")) && handleMobileSearch(searchQuery.replace(/\D/g, "").slice(0, 10))}
            />
            {searching && <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground" />}
            {searchQuery && !searching && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setNameResults(null);
                  setSearchResults(null);
                }}
                className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            {/* Live dropdown */}
            {(nameResults !== null || searchResults !== null) && (
              <div className="absolute z-10 mt-1 w-full bg-card border border-border rounded-lg shadow-lg max-h-60 overflow-auto">
                {/* Name matches */}
                {nameResults && nameResults.length > 0 && nameResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      selectPatient(p);
                      setSearchQuery("");
                      setNameResults(null);
                      setSearchResults(null);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-accent border-b border-border last:border-0 flex flex-col transition-colors"
                  >
                    <span className="font-medium text-foreground">{p.name}</span>
                    <span className="text-xs text-muted-foreground">{p.mobile} · {p.registrationNumber}</span>
                  </button>
                ))}
                {/* Mobile matches */}
                {searchResults && searchResults.length > 0 && searchResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      selectPatient(p);
                      setSearchQuery("");
                      setNameResults(null);
                      setSearchResults(null);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-accent border-b border-border last:border-0 flex flex-col transition-colors"
                  >
                    <span className="font-medium text-foreground">{p.name}</span>
                    <span className="text-xs text-muted-foreground">{p.mobile} · {p.registrationNumber}</span>
                  </button>
                ))}
                {/* No matches - register new */}
                {nameResults && nameResults.length === 0 && searchQuery.trim().length >= 3 && !/^\d+$/.test(searchQuery.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleAddNewPatient(searchQuery.trim());
                      setSearchQuery("");
                      setNameResults(null);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-accent text-sm text-foreground flex items-center gap-2"
                  >
                    <UserPlus className="h-4 w-4" />
                    Register new patient: {searchQuery.trim()}
                  </button>
                )}
                {searchResults && searchResults.length === 0 && /^\d{10}$/.test(searchQuery.replace(/\D/g, "")) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleAddNewPatient("");
                      setSearchQuery("");
                      setSearchResults(null);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-accent text-sm text-foreground flex items-center gap-2"
                  >
                    <UserPlus className="h-4 w-4" />
                    Register new patient for {searchQuery.replace(/\D/g, "").slice(0, 10)}
                  </button>
                )}
              </div>
            )}
          </div>

          {(selectedPatient || form.name || searchQuery) && (
            <Button variant="outline" onClick={resetForm} className="h-11">
              <X className="mr-2 h-4 w-4" />
              Clear
            </Button>
          )}
        </div>
      </div>

      {/* Search Results */}
      {searchResults !== null && searchResults.length > 0 && !selectedPatient && !showAddNew && (
        <div className="bg-card rounded-xl border border-border p-5 mb-6 animate-fade-in">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-medium text-foreground">
              {searchResults.length} patient(s) found
            </p>
            <Button variant="outline" size="sm" onClick={() => handleAddNewPatient()}>
              <UserPlus className="mr-2 h-4 w-4" />
              Add New Patient
            </Button>
          </div>
          <div className="space-y-2">
            {searchResults.map((p) => (
              <button
                key={p.id}
                onClick={() => selectPatient(p)}
                className="w-full text-left p-4 rounded-lg border border-border hover:border-primary/30 hover:bg-accent/50 transition-all flex items-center justify-between"
              >
                <div>
                  <p className="font-semibold text-foreground">{p.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.registrationNumber} · {p.gender}
                    {p.age != null ? ` · Age: ${p.age}` : p.dob ? ` · DOB: ${formatDateDisplay(p.dob)}` : ""}
                  </p>
                </div>
                <span className="text-xs text-primary font-medium">Select →</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* No Results */}
      {searchResults !== null && searchResults.length === 0 && !showAddNew && (
        <div className="bg-card rounded-xl border border-border p-5 mb-6 animate-fade-in text-center">
          <UserPlus className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm font-medium text-foreground">No patient found</p>
          <p className="text-xs text-muted-foreground">Fill the form below to register a new patient</p>
        </div>
      )}

      {/* Registration Number Badge */}
      {isRegistered && (
        <div className="bg-success/10 border border-success/20 rounded-lg p-3 mb-6 flex items-center gap-3 animate-fade-in">
          <span className="text-sm font-medium text-success">✓ Registered</span>
          <span className="text-sm font-mono text-foreground font-semibold">{registrationNumber}</span>
        </div>
      )}

      {/* Patient Form */}
      {(searchResults !== null || selectedPatient || showAddNew) && (
        <div className="bg-card rounded-xl border border-border p-5 mb-6 animate-fade-in">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-foreground">Patient Details</h3>
            {isRegistered && selectedPatient && !editMode && (
              <Button variant="outline" size="sm" onClick={() => setEditMode(true)}>
                <Pencil className="mr-2 h-3.5 w-3.5" />
                Edit Details
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Full Name *</Label>
              <Input
                value={form.name}
                disabled={locked}
                onChange={(e) => updateField("name", toTitleCaseNameLive(e.target.value))}
                onBlur={(e) => updateField("name", toTitleCaseName(e.target.value))}
                placeholder="Patient name"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Mobile *</Label>
              <Input value={form.mobile} disabled={locked} onChange={(e) => updateField("mobile", e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="Mobile" />
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Age *</Label>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={120}
                placeholder="Age in years"
                value={form.age}
                disabled={locked}
                onChange={(e) => updateField("age", e.target.value.replace(/\D/g, "").slice(0, 3))}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Gender *</Label>
              <Select value={form.gender} disabled={locked} onValueChange={(v) => updateField("gender", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Male">Male</SelectItem>
                  <SelectItem value="Female">Female</SelectItem>
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Emergency Contact</Label>
              <Input value={form.emergencyContact} disabled={locked} onChange={(e) => updateField("emergencyContact", e.target.value)} placeholder="Optional" />
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Blood Group</Label>
              <Select value={form.bloodGroup} disabled={locked} onValueChange={(v) => updateField("bloodGroup", v)}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((bg) => (
                    <SelectItem key={bg} value={bg}>{bg}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-2 space-y-2">
              <Label className="text-xs text-muted-foreground">Address *</Label>
              <Textarea value={form.address} disabled={locked} onChange={(e) => updateField("address", e.target.value)} placeholder="Full address" rows={2} />
            </div>
            <div className="md:col-span-2 space-y-2">
              <Label className="text-xs text-muted-foreground">Chronic Conditions</Label>
              <div className={cn(locked && "pointer-events-none opacity-60")}>
                <ChronicConditionsSelect
                  value={form.chronicConditions}
                  onChange={(v) => updateField("chronicConditions", v)}
                />
              </div>
            </div>
          </div>
          {isRegistered && editMode && (
            <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-border">
              <Button variant="outline" onClick={cancelEdit} disabled={updating}>Cancel</Button>
              <Button onClick={handleUpdate} disabled={updating}>
                {updating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Update Details
              </Button>
            </div>
          )}
          {((form.name && !isRegistered) || showAddNew) && (
            <div className="flex justify-end mt-6 pt-4 border-t border-border">
              <Button onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Details
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Medical History */}
      {isRegistered && selectedPatient && (
        <div className="bg-card rounded-xl border border-border p-5 mb-6 animate-fade-in">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-foreground">Medical History</h3>
            {history && <span className="text-xs text-muted-foreground">{history.length} visit(s)</span>}
          </div>
          {historyLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading history...
            </div>
          ) : !history || history.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">No previous visits recorded for this patient.</p>
          ) : (
            <div className="space-y-3">
              {history.map((v: any) => (
                <div key={v.id} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <Badge variant="outline">{formatDateDisplay(v.appointmentDate)}</Badge>
                    <span className="text-sm font-semibold text-foreground">Dr. {v.doctorName}</span>
                    <Badge variant="secondary" className="text-[10px]">{v.opdType}</Badge>
                    <Badge variant="outline" className="text-[10px]">{v.status}</Badge>
                    {v.tokenNo ? <span className="text-xs text-muted-foreground">Token {v.tokenNo}</span> : null}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1 mb-1">
                        <Stethoscope className="h-3 w-3" /> Diagnosis & Notes
                      </p>
                      <p className="text-sm text-foreground whitespace-pre-wrap">
                        {v.diagnosis || "—"}
                      </p>
                      {v.chiefComplaint && (
                        <p className="text-xs text-muted-foreground mt-1">
                          <span className="uppercase tracking-wide">Patient problem: </span>
                          {v.chiefComplaint}
                        </p>
                      )}
                      {v.doctorNotes && (
                        <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">{v.doctorNotes}</p>
                      )}
                      {(v.vitals || []).length > 0 && (
                        <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                          <Activity className="h-3 w-3" />
                          {[
                            v.vitals[0].bp && `BP ${v.vitals[0].bp}`,
                            v.vitals[0].temperature && `Temp ${v.vitals[0].temperature}`,
                            v.vitals[0].pulse && `Pulse ${v.vitals[0].pulse}`,
                            v.vitals[0].spo2 && `SpO2 ${v.vitals[0].spo2}`,
                            v.vitals[0].weight && `Wt ${v.vitals[0].weight}`,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "No vitals"}
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1 mb-1">
                        <Pill className="h-3 w-3" /> Prescription
                      </p>
                      {(v.prescriptions || []).length === 0 ? (
                        <p className="text-sm text-muted-foreground">—</p>
                      ) : (
                        <ul className="space-y-1">
                          {v.prescriptions.map((rx: any) => (
                            <li key={rx.id} className="text-sm text-foreground">
                              {rx.medicine}
                              <span className="text-xs text-muted-foreground">
                                {[rx.dosage, rx.frequency, rx.duration].filter(Boolean).length
                                  ? ` — ${[rx.dosage, rx.frequency, rx.duration].filter(Boolean).join(" · ")}`
                                  : ""}
                                {rx.instructions ? ` (${rx.instructions})` : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {(v.labOrders || []).length > 0 && (
                        <>
                          <p className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1 mt-3 mb-1">
                            <FlaskConical className="h-3 w-3" /> Investigations
                          </p>
                          <ul className="space-y-1">
                            {v.labOrders.map((lo: any) => (
                              <li key={lo.id} className="text-sm text-foreground">
                                {lo.testName}
                                <span className="text-xs text-muted-foreground"> — {lo.status}</span>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Book OPD Confirmation */}
      <Dialog open={showBookConfirm} onOpenChange={setShowBookConfirm}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">Confirm OPD Booking</DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-1">
            <p className="text-sm text-foreground font-medium">{form.name}</p>
            <p className="text-xs font-mono text-muted-foreground">{registrationNumber}</p>
            <div className="text-sm text-muted-foreground pt-2 space-y-1">
              <p>Type: <span className="font-semibold text-foreground">{opdType}</span>{followupApplies ? " (free follow-up)" : ""}</p>
              {selectedDoctorSchedule && <p>Doctor: <span className="font-semibold text-foreground">{selectedDoctorSchedule.doctorName}</span></p>}
              <p>Date & time: <span className="font-semibold text-foreground">{formatDateDisplay(opdDate)} · {opdTimeSlot || "—"}</span></p>
              <p>
                Fee: <span className="font-semibold text-foreground">₹{consultationFee.toLocaleString()}</span>
                {!followupApplies && <span> · {paymentMode}</span>}
              </p>
              {pendingPrint && <p className="text-xs">Receipt will be printed after saving.</p>}
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="outline" className="flex-1" onClick={() => setShowBookConfirm(false)}>
              Cancel
            </Button>
            <Button
              className="flex-1"
              disabled={bookingBusy}
              onClick={async () => {
                setShowBookConfirm(false);
                await handleOPDSave(pendingPrint);
              }}
            >
              Confirm
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* OPD Booking Modal */}
      <Dialog open={showOPD} onOpenChange={setShowOPD}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display">Book OPD Appointment</DialogTitle>
            <p className="text-sm text-muted-foreground">{form.name} · {registrationNumber}</p>
          </DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Date *</Label>
              <DateInput
                showCalendar
                value={opdDate}
                onChange={(v) => { setOpdDate(v); setOpdTimeSlot(""); setOpdDoctor(""); }}
                min={istDateStr()}
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Today", d: istDateStr() },
                  { label: "Tomorrow", d: addDays(istDateStr(), 1) },
                  { label: "+2 days", d: addDays(istDateStr(), 2) },
                  { label: "+7 days", d: addDays(istDateStr(), 7) },
                ].map((q) => (
                  <Button
                    key={q.label}
                    type="button"
                    size="sm"
                    variant={opdDate === q.d ? "default" : "outline"}
                    className="h-7 px-2 text-[11px]"
                    onClick={() => { setOpdDate(q.d); setOpdTimeSlot(""); setOpdDoctor(""); }}
                  >
                    {q.label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">OPD Type *</Label>
              <div className="h-10 flex items-center gap-2 rounded-md border border-input bg-muted/40 px-3">
                <span className="text-sm font-medium text-foreground">{opdType}</span>
                {followupApplies && <Badge variant="secondary" className="text-[10px]">Free</Badge>}
              </div>
              <p className="text-[11px] text-muted-foreground">Set automatically from follow-up eligibility</p>
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Doctor *</Label>
              <Select value={opdDoctor} onValueChange={(v) => { setOpdDoctor(v); setOpdTimeSlot(""); }}>
                <SelectTrigger><SelectValue placeholder="Select doctor" /></SelectTrigger>
                <SelectContent>
                  {(schedulesLoading || autoCreatingSchedules) && (
                    <div className="p-2 text-xs text-muted-foreground text-center flex items-center gap-2 justify-center">
                      <Loader2 className="h-3 w-3 animate-spin" /> Loading doctors...
                    </div>
                  )}
                  {!schedulesLoading && schedules.length === 0 && (
                    <div className="p-2 text-xs text-muted-foreground text-center">
                      {opdDate ? "No doctor slots configured for this date. Please set up slots in Clinic Management first." : "Select a date first"}
                    </div>
                  )}
                  {schedules.map((d: any) => (
                    <SelectItem key={d.id} value={d.id} disabled={tokensLeft(d) === 0}>
                      {d.doctorName} — {d.specialization || "General"} · {tokensLeft(d) > 0 ? `${tokensLeft(d)} tokens left` : "Full"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Time Slot *</Label>
              {!opdDoctor ? (
                <p className="text-xs text-muted-foreground pt-2">Select a doctor first</p>
              ) : (
                <>
                  <Button
                    variant="outline"
                    className="w-full justify-between h-10"
                    onClick={() => setShowTimePicker(true)}
                  >
                    <span className={opdTimeSlot ? "text-foreground" : "text-muted-foreground"}>
                      {opdTimeSlot || "Select time slot"}
                    </span>
                    <Clock className="h-4 w-4 text-muted-foreground" />
                  </Button>
                  {selectedDoctorSchedule && (
                    <TimeSlotPicker
                      open={showTimePicker}
                      onOpenChange={setShowTimePicker}
                      onSelect={setOpdTimeSlot}
                      selectedTime={opdTimeSlot}
                      slots={selectedDoctorSchedule.timeSlots || []}
                      doctorName={selectedDoctorSchedule.doctorName}
                      selectedDate={opdDate}
                    />
                  )}
                </>
              )}
            </div>
          </div>
          {opdTimeSlot && selectedDoctorSchedule && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              <span>
                {selectedDoctorSchedule.doctorName} · {opdTimeSlot} · {selectedDoctorSchedule.consultationDuration || 30} min consultation
              </span>
            </div>
          )}

          {opdDoctor && (
            <div className="rounded-lg border border-border p-4">
              <PatientProblemSelect
                specialty={selectedDoctorSchedule?.specialization || ""}
                doctorName={selectedDoctorSchedule?.doctorName || ""}
                value={opdProblem}
                onChange={setOpdProblem}
              />
            </div>
          )}



          {opdDoctor && (
            <div className="rounded-lg border border-border p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Consultation Fee</span>
                <span className="text-base font-semibold text-foreground">
                  ₹{consultationFee.toLocaleString()}
                  {followupApplies && <span className="ml-2 text-xs font-normal text-primary">Free follow-up</span>}
                </span>
              </div>
              {!followupApplies && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Mode of Payment *</Label>
                  <div className="flex gap-2">
                    {["Cash", "Card", "UPI"].map((m) => (
                      <Button
                        key={m}
                        type="button"
                        size="sm"
                        variant={paymentMode === m ? "default" : "outline"}
                        className="flex-1"
                        onClick={() => setPaymentMode(m)}
                      >
                        {m}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="flex gap-3 mt-4 pt-4 border-t border-border">
            <Button onClick={() => { setPendingPrint(false); setShowBookConfirm(true); }} disabled={bookingBusy}>
              {bookingBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save
            </Button>
            <Button variant="outline" onClick={() => { setPendingPrint(true); setShowBookConfirm(true); }} disabled={bookingBusy}>
              <Printer className="mr-2 h-4 w-4" />
              Save & Print
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Save Confirmation Dialog */}
      <Dialog open={showSaveDialog} onOpenChange={setShowSaveDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">Patient Registered</DialogTitle>
          </DialogHeader>
          <div className="text-center py-4">
            <div className="w-14 h-14 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-3">
              <span className="text-2xl">✓</span>
            </div>
            <p className="font-semibold text-foreground">{form.name}</p>
            <p className="text-sm font-mono text-primary mt-1">{registrationNumber}</p>
            <p className="text-xs text-muted-foreground mt-2">Registration saved successfully</p>
          </div>
          <Button onClick={() => setShowSaveDialog(false)} className="w-full">
            Continue
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PatientRegistration;
