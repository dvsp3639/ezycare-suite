import { supabase } from "@/integrations/supabase/client";
import { snakeToCamel, camelToSnake } from "@/lib/caseConverter";
import type { DoctorSchedule, Appointment, Vitals, Prescription } from "./types";

export const clinicService = {
  // ─── Doctor Schedules ───
  async getSchedules(date?: string): Promise<DoctorSchedule[]> {
    let query = supabase
      .from("doctor_schedules")
      .select("*, time_slots(*)")
      .order("doctor_name");
    if (date) query = query.eq("schedule_date", date);
    const { data, error } = await query;
    if (error) throw error;
    return snakeToCamel(data || []) as DoctorSchedule[];
  },

  async createSchedule(schedule: Partial<DoctorSchedule>): Promise<DoctorSchedule> {
    const { data, error } = await supabase
      .from("doctor_schedules")
      .insert(camelToSnake(schedule) as any)
      .select()
      .single();
    if (error?.code === "23505" && schedule.scheduleDate && schedule.doctorName) {
      const existing = (await clinicService.getSchedules(schedule.scheduleDate)).find(s => s.doctorName.toLowerCase() === schedule.doctorName?.toLowerCase());
      if (existing) return existing;
    }
    if (error) throw error;
    return snakeToCamel(data) as DoctorSchedule;
  },

  async saveSlotConfig(scheduleId: string, scheduleDate: string, from: string, to: string, slots: { time: string; maxPatients: number }[]) {
    if (!scheduleId || !scheduleDate) throw new Error("Select a doctor and date before saving slots");
    const { error } = await (supabase as any).rpc("save_clinic_slot_config", {
      _schedule_id: scheduleId, _schedule_date: scheduleDate,
      _available_from: from, _available_to: to, _slots: slots,
    });
    if (error) throw error;
  },

  async updateSchedule(id: string, updates: Partial<DoctorSchedule>): Promise<DoctorSchedule> {
    const { data, error } = await supabase
      .from("doctor_schedules")
      .update(camelToSnake(updates) as any)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return snakeToCamel(data) as DoctorSchedule;
  },

  // ─── Time Slots ───
  async createTimeSlot(slot: { scheduleId: string; time: string; maxPatients?: number; isActive?: boolean }) {
    const { data, error } = await supabase
      .from("time_slots")
      .insert(camelToSnake(slot) as any)
      .select()
      .single();
    if (error) throw error;
    return snakeToCamel(data);
  },

  async deleteTimeSlotsBySchedule(scheduleId: string): Promise<void> {
    const { error } = await supabase
      .from("time_slots")
      .delete()
      .eq("schedule_id", scheduleId);
    if (error) throw error;
  },

  async updateTimeSlot(slotId: string, updates: { maxPatients?: number; isActive?: boolean }): Promise<void> {
    const { error } = await supabase
      .from("time_slots")
      .update(camelToSnake(updates) as any)
      .eq("id", slotId);
    if (error) throw error;
  },

  async incrementSlotBooked(slotId: string): Promise<void> {
    const { data: slot } = await supabase
      .from("time_slots")
      .select("booked_patients")
      .eq("id", slotId)
      .single();
    if (slot) {
      await supabase
        .from("time_slots")
        .update({ booked_patients: (slot.booked_patients || 0) + 1 } as any)
        .eq("id", slotId);
    }
  },

  // ─── Appointments (OP Queue) ───
  async getAppointments(date?: string): Promise<Appointment[]> {
    let query = supabase
      .from("appointments")
      .select("*, vitals(*), prescriptions(*)")
      .order("token_no");
    if (date) query = query.eq("appointment_date", date);
    const { data, error } = await query;
    if (error) throw error;
    return snakeToCamel(data || []) as Appointment[];
  },

  async createAppointment(appointment: Partial<Appointment>): Promise<Appointment> {
    const { data, error } = await supabase
      .from("appointments")
      .insert(camelToSnake(appointment) as any)
      .select()
      .single();
    if (error) throw error;
    return snakeToCamel(data) as Appointment;
  },

  // Atomic OPD booking — validates slot capacity, blocks duplicates and assigns
  // the next token for that date (works for today and future dates).
  async bookAppointment(params: {
    doctorScheduleId: string;
    timeSlot: string;
    appointmentDate: string;
    patientName: string;
    registrationNumber: string;
    patientId?: string | null;
    opdType?: string;
    consultationFee?: number;
    paymentMode?: string;
    paymentStatus?: string;
    checkInTime?: string;
    chiefComplaint?: string;
  }) {
    const { data, error } = await (supabase as any).rpc("book_opd_appointment", {
      _doctor_schedule_id: params.doctorScheduleId,
      _time_slot: params.timeSlot,
      _appointment_date: params.appointmentDate,
      _patient_name: params.patientName,
      _registration_number: params.registrationNumber,
      _patient_id: params.patientId || null,
      _opd_type: params.opdType || "Normal",
      _consultation_fee: params.consultationFee ?? 0,
      _payment_mode: params.paymentMode || "Cash",
      _payment_status: params.paymentStatus || "Paid",
      _check_in_time: params.checkInTime || "",
      _chief_complaint: params.chiefComplaint || null,
    });

    if (error) throw error;
    return data as { appointment_id: string; token_no: number; doctor_name: string; appointment_date: string; time_slot: string };
  },

  async getAppointment(id: string): Promise<Appointment> {
    const { data, error } = await supabase
      .from("appointments")
      .select("*, vitals(*), prescriptions(*)")
      .eq("id", id)
      .single();
    if (error) throw error;
    return snakeToCamel(data) as Appointment;
  },

  async updateAppointment(id: string, updates: Partial<Appointment>, expectedStatus?: Appointment["status"]): Promise<Appointment> {
    if (!id) throw new Error("Select an appointment before updating its status");
    let query = supabase
      .from("appointments")
      .update(camelToSnake(updates) as any)
      .eq("id", id);
    if (expectedStatus) query = query.eq("status", expectedStatus);
    const { data, error } = await supabase
      // Compare-and-set prevents a stale queue from overwriting another session.
      // The database trigger also validates Start/Cancel on every write path.
      // Keep the existing update API and appointment ledger.
      // query already carries hospital isolation through RLS.
      // Returned rows, not the requested status, are the source of truth.
      // (Use the builder below rather than starting a second update.)
      auth.getSession();
    void data;
    void error;
    const { data: updated, error: updateError } = await query
      .select()
      .single();
    if (updateError?.code === "PGRST116") throw new Error("Appointment changed or is unavailable. Refresh the queue and try again.");
    if (updateError) throw updateError;
    return snakeToCamel(updated) as Appointment;
  },

  // ─── Vitals ───
  // ─── Reschedule ───
  async getAvailableSlots(doctorName: string, date: string) {
    const { data, error } = await supabase
      .from("doctor_schedules")
      .select("id, doctor_name, schedule_date, time_slots(*)")
      .eq("schedule_date", date);
    if (error) throw error;
    const match = (data || []).find(
      (s: any) => (s.doctor_name || "").toLowerCase().trim() === (doctorName || "").toLowerCase().trim()
    );
    const slots = ((match as any)?.time_slots || []).map((ts: any) => ({
      id: ts.id,
      time: ts.time as string,
      maxPatients: ts.max_patients ?? 0,
      bookedPatients: ts.booked_patients ?? 0,
      isActive: ts.is_active ?? true,
    }));
    return slots as { id: string; time: string; maxPatients: number; bookedPatients: number; isActive: boolean }[];
  },

  async rescheduleAppointment(params: { appointmentId: string; newDate: string; newTimeSlot: string; reason?: string }) {
    const { data, error } = await (supabase as any).rpc("reschedule_appointment", {
      _appointment_id: params.appointmentId,
      _new_date: params.newDate,
      _new_time_slot: params.newTimeSlot,
      _reason: params.reason || "",
    });
    if (error) throw error;
    return data as { new_token_no: number; new_date: string; new_time_slot: string; old_token_no: number };
  },

  async getRescheduleHistory(appointmentId: string) {
    const { data, error } = await (supabase as any)
      .from("appointment_reschedules")
      .select("*")
      .eq("appointment_id", appointmentId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return snakeToCamel(data || []);
  },

  async saveVitals(vitals: Omit<Vitals, "id" | "recordedAt">): Promise<Vitals> {
    const { data, error } = await supabase
      .from("vitals")
      .insert(camelToSnake(vitals) as any)
      .select()
      .single();
    if (error) throw error;
    return snakeToCamel(data) as Vitals;
  },

  // ─── Prescriptions ───
  async savePrescriptions(appointmentId: string, prescriptions: Omit<Prescription, "id" | "createdAt" | "appointmentId">[]): Promise<void> {
    await supabase.from("prescriptions").delete().eq("appointment_id", appointmentId);
    if (prescriptions.length > 0) {
      const rows = prescriptions.map((p) => ({ ...camelToSnake(p), appointment_id: appointmentId }));
      const { error } = await supabase.from("prescriptions").insert(rows as any);
      if (error) throw error;
    }
  },
};
