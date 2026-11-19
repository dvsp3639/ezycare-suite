import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from "react";
import { istDateStr } from "@/lib/datetime";
import { useQueryClient } from "@tanstack/react-query";
import { clinicService } from "@/modules/clinic/services";
import { staffService } from "@/modules/staff/services";
import { diagnosticsService } from "@/modules/diagnostics/services";
import type { Appointment } from "@/modules/clinic/types";
import {
  type DoctorSchedule,
  type QueueEntry,
  type ClinicPatient,
  type Vitals,
  type LabOrder,
  type LabResult,
  type PrescriptionItem,
} from "@/data/mockClinicData";

interface ClinicDataContextType {
  schedules: DoctorSchedule[];
  setSchedules: React.Dispatch<React.SetStateAction<DoctorSchedule[]>>;
  queue: QueueEntry[];
  setQueue: React.Dispatch<React.SetStateAction<QueueEntry[]>>;
  clinicPatients: ClinicPatient[];
  addToQueue: (entry: Omit<QueueEntry, "id" | "tokenNo">) => void;
  updateQueueStatus: (id: string, status: QueueEntry["status"]) => Promise<void>;
  pendingQueueUpdates: ReadonlySet<string>;
  updateQueueConsultation: (id: string, data: { diagnosis: string; prescription: string[]; structuredPrescription: PrescriptionItem[]; notes: string }, opts?: { complete?: boolean }) => Promise<void>;
  updateQueueVitals: (id: string, vitals: Vitals) => Promise<void>;
  updateQueueLabOrders: (id: string, labOrders: LabOrder[]) => Promise<LabOrder[]>;
  updateQueueFollowUp: (id: string, followUpDate: string) => Promise<void>;
  incrementSlotBooked: (doctorId: string, slotTime: string) => void;
  allLabOrders: LabOrder[];
  updateLabOrderStatus: (labOrderId: string, status: LabOrder["status"]) => void;
  updateLabOrderResults: (labOrderId: string, results: LabResult[], reportNotes?: string, reportFiles?: { name: string; url: string; type: string }[]) => void;
  updateLabOrderPayment: (labOrderId: string, paymentMode: "Cash" | "Credit") => void;
  isLoading: boolean;
  refreshData: () => Promise<void>;
  queueDate: string;
  setQueueDate: (date: string) => void;
}

const ClinicDataContext = createContext<ClinicDataContextType | null>(null);

export const useClinicData = () => {
  const ctx = useContext(ClinicDataContext);
  if (!ctx) throw new Error("useClinicData must be used within ClinicDataProvider");
  return ctx;
};

// Map DB schedule to mock DoctorSchedule shape
function mapDbSchedule(s: any): DoctorSchedule {
  return {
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
  };
}

// Map DB appointment to QueueEntry shape
function mapDbAppointment(a: any): QueueEntry {
  const vitalsArr = a.vitals || [];
  const v = vitalsArr[0];
  const prescriptions = a.prescriptions || [];
  return {
    id: a.id,
    tokenNo: a.tokenNo,
    patientName: a.patientName,
    registrationNumber: a.registrationNumber,
    doctorName: a.doctorName,
    timeSlot: a.timeSlot || "",
    opdType: a.opdType || "Normal",
    status: a.status || "Waiting",
    checkInTime: a.checkInTime || "",
    chiefComplaint: a.chiefComplaint || undefined,
    diagnosis: a.diagnosis || undefined,
    doctorNotes: a.doctorNotes || undefined,
    followUpDate: a.followUpDate || undefined,
    vitals: v ? { bp: v.bp || "", temperature: v.temperature || "", weight: v.weight || "", height: v.height || "", spo2: v.spo2 || "", pulse: v.pulse || "" } : undefined,
    structuredPrescription: prescriptions.length > 0 ? prescriptions.map((p: any) => ({
      medicine: p.medicine || "",
      dosage: p.dosage || "",
      frequency: p.frequency || "",
      duration: p.duration || "",
      instructions: p.instructions || "",
    })) : undefined,
    prescription: prescriptions.length > 0 ? prescriptions.map((p: any) =>
      `${p.medicine} ${p.dosage} – ${p.frequency}${p.duration ? ` for ${p.duration}` : ""}${p.instructions ? ` (${p.instructions})` : ""}`
    ) : undefined,
  };
}

export const ClinicDataProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const [schedules, setSchedules] = useState<DoctorSchedule[]>([]);
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [clinicPatients] = useState<ClinicPatient[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [queueDate, setQueueDate] = useState<string>(() => istDateStr());
  const today = queueDate;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const queueDateRef = useRef(queueDate);
  queueDateRef.current = queueDate;
  const queueUpdatesInFlight = useRef(new Set<string>());
  const [pendingQueueUpdates, setPendingQueueUpdates] = useState<ReadonlySet<string>>(new Set());

  const refreshData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [dbSchedules, dbAppointments] = await Promise.all([
        clinicService.getSchedules(today),
        clinicService.getAppointments(today),
      ]);

      // Try to auto-create schedules for staff doctors without one for today
      let allSchedules = dbSchedules;
      try {
        const staffDoctors = await staffService.getStaff({ role: "Doctor", status: "Active" });
        const scheduledNames = new Set(dbSchedules.map((s: any) => (s.doctorName || "").toLowerCase()));
        const missingDoctors = staffDoctors.filter((d) => !scheduledNames.has((d.name || "").toLowerCase()));

        if (missingDoctors.length > 0) {
          const newSchedules = await Promise.all(
            missingDoctors.map((doc) =>
              clinicService.createSchedule({
                doctorName: doc.name,
                specialization: doc.specialization || doc.designation || "",
                scheduleDate: today,
                availableFrom: "9:00 AM",
                availableTo: "5:00 PM",
                consultationDuration: 30,
              } as any)
            )
          );
          allSchedules = [...dbSchedules, ...newSchedules];
        }
      } catch (staffErr) {
        console.warn("Could not auto-sync staff doctors:", staffErr);
      }

      setSchedules(allSchedules.map(mapDbSchedule));
      setQueue(dbAppointments.map(mapDbAppointment));
    } catch (err) {
      console.error("Failed to load clinic data:", err);
    } finally {
      setIsLoading(false);
    }
  }, [today]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const addToQueue = useCallback((entry: Omit<QueueEntry, "id" | "tokenNo">) => {
    setQueue((prev) => {
      const maxToken = prev.reduce((max, q) => Math.max(max, q.tokenNo), 0);
      const newEntry: QueueEntry = { ...entry, id: `q-${Date.now()}`, tokenNo: maxToken + 1 };
      return [...prev, newEntry];
    });
  }, []);

  const updateQueueStatus = useCallback(async (id: string, status: QueueEntry["status"]): Promise<void> => {
    const entry = queueRef.current.find(q => q.id === id);
    if (!entry) throw new Error("Appointment is unavailable. Refresh the queue and try again.");
    if (queueUpdatesInFlight.current.has(id)) throw new Error("This appointment is already being updated.");
    const updateDate = queueDateRef.current;
    const applyConfirmedStatus = (actual: Appointment) => {
      if (queueDateRef.current !== updateDate) return;
      setQueue(prev => prev.map(q => q.id === id ? { ...q, status: actual.status } : q));
    };
    queueUpdatesInFlight.current.add(id);
    setPendingQueueUpdates(new Set(queueUpdatesInFlight.current));
    try {
      const actual = await clinicService.updateAppointment(id, { status }, entry.status);
      applyConfirmedStatus(actual);
    } catch (error) {
      // No optimistic status was applied. Reconcile an ambiguous failure or stale session.
      try {
        applyConfirmedStatus(await clinicService.getAppointment(id));
      } catch {
        throw new Error("Update could not be confirmed and the appointment could not be refreshed. Check your connection and refresh the queue.");
      }
      throw error;
    } finally {
      queueUpdatesInFlight.current.delete(id);
      setPendingQueueUpdates(new Set(queueUpdatesInFlight.current));
    }
  }, []);

  // Refresh only appointment status (never auto-create schedules) for other sessions.
  useEffect(() => {
    let disposed = false;
    const refreshQueueStatuses = async () => {
      try {
        const actual = await clinicService.getAppointments(queueDate);
        if (disposed) return;
        const byId = new Map(actual.map(a => [a.id, a]));
        setQueue(prev => prev.map(q => {
          const persisted = byId.get(q.id);
          return persisted && !queueUpdatesInFlight.current.has(q.id) ? { ...q, status: persisted.status } : q;
        }));
      } catch { /* Keep the last confirmed status while offline. */ }
    };
    const timer = window.setInterval(refreshQueueStatuses, 15000);
    window.addEventListener("focus", refreshQueueStatuses);
    return () => { disposed = true; window.clearInterval(timer); window.removeEventListener("focus", refreshQueueStatuses); };
  }, [queueDate]);

  const updateQueueConsultation = useCallback(async (id: string, data: { diagnosis: string; prescription: string[]; structuredPrescription: PrescriptionItem[]; notes: string }, opts?: { complete?: boolean }) => {
    const complete = opts?.complete !== false;
    // Persist clinical fields first; status changes to Completed only after they are confirmed.
    if (data.structuredPrescription.length > 0) {
      await clinicService.savePrescriptions(id, data.structuredPrescription);
    }
    await clinicService.updateAppointment(id, { ...(complete ? { status: "Completed" } : {}), diagnosis: data.diagnosis, doctorNotes: data.notes } as any);
    setQueue((prev) =>
      prev.map((q) =>
        q.id === id
          ? { ...q, ...(complete ? { status: "Completed" as const } : {}), diagnosis: data.diagnosis, prescription: data.prescription, structuredPrescription: data.structuredPrescription, doctorNotes: data.notes }
          : q
      )
    );
  }, []);

  const updateQueueVitals = useCallback(async (id: string, vitals: Vitals) => {
    setQueue((prev) => prev.map((q) => (q.id === id ? { ...q, vitals } : q)));
    await clinicService.saveVitals({ appointmentId: id, ...vitals } as any);
  }, []);

  // Guards against duplicate sends across repeated clicks / retries while a send is in flight
  const labSendInFlight = useRef<Set<string>>(new Set());

  const updateQueueLabOrders = useCallback(async (id: string, labOrders: LabOrder[]): Promise<LabOrder[]> => {
    setQueue((prev) => prev.map((q) => (q.id === id ? { ...q, labOrders } : q)));

    // What already exists in the lab for this appointment (source of truth)
    const existingByName = new Map<string, string>();
    try {
      const existing = await diagnosticsService.getLabOrders({ appointmentId: id });
      for (const o of existing as any[]) {
        existingByName.set(String(o.test_name || o.testName || "").toLowerCase(), o.id);
      }
    } catch (err) {
      console.error("Failed to load existing lab orders:", err);
    }

    const persisted: LabOrder[] = [];
    for (const lab of labOrders) {
      const key = lab.testName.trim().toLowerCase();
      const flightKey = `${id}|${key}`;

      // Already persisted (real DB id) → nothing to do
      if (!lab.id.startsWith("lab-")) {
        persisted.push({ ...lab, sent: true });
        continue;
      }
      // Already exists in the lab → adopt the existing id instead of inserting again
      if (existingByName.has(key)) {
        persisted.push({ ...lab, id: existingByName.get(key)!, sent: true });
        continue;
      }
      // A send for this exact test is already running
      if (labSendInFlight.current.has(flightKey)) {
        persisted.push(lab);
        continue;
      }

      labSendInFlight.current.add(flightKey);
      try {
        const created = await diagnosticsService.createLabOrder({
            appointment_id: id,
            test_name: lab.testName,
            category: lab.category,
            test_type: (lab as any).testType || "single",
            parameter_count: (lab as any).parameterCount ?? 0,
            sample_type: (lab as any).sampleType || null,
            priority: lab.priority,
            status: "Ordered",
            price: lab.price,
            clinical_notes: lab.clinicalNotes || "",
            ordered_by: lab.orderedBy,
            patient_name: lab.patientName,
            patient_reg_no: lab.patientRegNo,
            patient_age: lab.patientAge ?? null,
            patient_gender: lab.patientGender ?? null,
            patient_mobile: lab.patientMobile ?? null,
            patient_address: lab.patientAddress ?? null,
            patient_source: (lab as any).patientSource || "OPD",
            payment_status: "Pending",
            payment_mode: null,
            report_notes: "",
            ordered_at: new Date().toISOString(),
            sample_collected_at: null,
            completed_at: null,
          });
        existingByName.set(key, created.id);
        persisted.push({ ...lab, id: created.id, sent: true });
        // Update the local ID to the DB ID
        setQueue((prev) => prev.map((q) => q.id === id ? {
          ...q,
          labOrders: q.labOrders?.map((l) => l.id === lab.id ? { ...l, id: created.id, sent: true } : l),
        } : q));
        // Invalidate diagnostics queries for cross-module sync
        queryClient.invalidateQueries({ queryKey: ["diagnostics"] });
      } catch (err: any) {
        // Unique index hit → the order already exists, adopt it instead of failing
        if (err?.code === "23505") {
          try {
            const again = await diagnosticsService.getLabOrders({ appointmentId: id });
            const match = (again as any[]).find(
              (o) => String(o.test_name || o.testName || "").toLowerCase() === key
            );
            if (match) {
              existingByName.set(key, match.id);
              persisted.push({ ...lab, id: match.id, sent: true });
              setQueue((prev) => prev.map((q) => q.id === id ? {
                ...q,
                labOrders: q.labOrders?.map((l) => l.id === lab.id ? { ...l, id: match.id, sent: true } : l),
              } : q));
              continue;
            }
          } catch { /* fall through */ }
        }
        console.error("Failed to persist lab order:", err);
        persisted.push(lab);
      } finally {
        labSendInFlight.current.delete(flightKey);
      }
    }
    return persisted;
  }, []);

  const updateQueueFollowUp = useCallback(async (id: string, followUpDate: string) => {
    setQueue((prev) => prev.map((q) => (q.id === id ? { ...q, followUpDate } : q)));
    await clinicService.updateAppointment(id, { followUpDate } as any);
  }, []);

  const incrementSlotBooked = useCallback((doctorId: string, slotTime: string) => {
    setSchedules((prev) =>
      prev.map((doc) =>
        doc.id === doctorId
          ? { ...doc, timeSlots: doc.timeSlots.map((s) => s.time === slotTime ? { ...s, bookedPatients: s.bookedPatients + 1 } : s) }
          : doc
      )
    );
  }, []);

  const allLabOrders = queue.flatMap((q) => (q.labOrders || []).map((lab) => ({ ...lab })));

  const updateLabOrderStatus = useCallback((labOrderId: string, status: LabOrder["status"]) => {
    setQueue((prev) =>
      prev.map((q) => ({
        ...q,
        labOrders: q.labOrders?.map((lab) =>
          lab.id === labOrderId
            ? { ...lab, status, ...(status === "Sample Collected" ? { sampleCollectedAt: new Date().toLocaleTimeString() } : {}), ...(status === "Completed" ? { completedAt: new Date().toLocaleTimeString() } : {}) }
            : lab
        ),
      }))
    );
    // Persist to DB
    diagnosticsService.updateLabOrderStatus(labOrderId, status).catch(console.error);
  }, []);

  const updateLabOrderResults = useCallback((labOrderId: string, results: LabResult[], reportNotes?: string, reportFiles?: { name: string; url: string; type: string }[]) => {
    setQueue((prev) =>
      prev.map((q) => ({
        ...q,
        labOrders: q.labOrders?.map((lab) =>
          lab.id === labOrderId
            ? { ...lab, results, reportNotes, reportFiles, status: "Completed" as const, completedAt: new Date().toLocaleTimeString() }
            : lab
        ),
      }))
    );
    // Persist results to DB
    const dbResults = results.map((r) => ({
      parameter: r.parameter,
      value: r.value,
      unit: r.unit,
      normal_range: r.normalRange,
      is_abnormal: r.isAbnormal,
    }));
    diagnosticsService.saveResults(labOrderId, dbResults, reportNotes).catch(console.error);
  }, []);

  const updateLabOrderPayment = useCallback((labOrderId: string, paymentMode: "Cash" | "Credit") => {
    setQueue((prev) =>
      prev.map((q) => ({
        ...q,
        labOrders: q.labOrders?.map((lab) =>
          lab.id === labOrderId
            ? { ...lab, paymentStatus: "Paid" as const, paymentMode }
            : lab
        ),
      }))
    );
    // Persist to DB
    diagnosticsService.updateLabOrderPayment(labOrderId, paymentMode).catch(console.error);
  }, []);

  return (
    <ClinicDataContext.Provider
      value={{ schedules, setSchedules, queue, setQueue, clinicPatients, addToQueue, updateQueueStatus, pendingQueueUpdates, updateQueueConsultation, updateQueueVitals, updateQueueLabOrders, updateQueueFollowUp, incrementSlotBooked, allLabOrders, updateLabOrderStatus, updateLabOrderResults, updateLabOrderPayment, isLoading, refreshData, queueDate, setQueueDate }}
    >
      {children}
    </ClinicDataContext.Provider>
  );
};
