import { supabase } from "@/integrations/supabase/client";
import { readAllPages } from "@/modules/accounts/reporting";
import { normalizeEmployeeId, leaveDays, validateAdvance } from "./validation";
import type { StaffMember, SalaryRecord, SalaryAdvance, AttendanceRecord, LeaveRequest } from "./types";

const STAFF_LIST_FIELDS = "id,hospital_id,employee_id,name,role,department,designation,employment_type,joining_date,phone,email,address,emergency_contact,blood_group,qualification,specialization,base_salary,consultation_fee,status,created_at,updated_at";

export const staffService = {
  // ─── Staff Members ───
  async getStaff(filters?: { role?: string; status?: string }): Promise<StaffMember[]> {
    let query = supabase.from("staff_members").select(STAFF_LIST_FIELDS).order("name");
    if (filters?.role) query = query.eq("role", filters.role);
    if (filters?.status) query = query.eq("status", filters.status);
    const data = await readAllPages<any>((start, end) => query.order("id").range(start, end));
    return (data || []) as unknown as StaffMember[];
  },

  async getStaffDetail(id: string): Promise<StaffMember> {
    const { data, error } = await supabase.from("staff_members").select("*").eq("id", id).single();
    if (error) throw error;
    return data as unknown as StaffMember;
  },

  async createStaff(staff: Partial<StaffMember>): Promise<StaffMember> {
    staff = { ...staff, employee_id: normalizeEmployeeId(staff.employee_id || ""), name: staff.name?.trim() };
    if (!staff.name) throw new Error("Employee name is required");
    const { data, error } = await supabase.from("staff_members").insert(staff as any).select().single();
    if (error) throw error;
    return data as unknown as StaffMember;
  },

  async updateStaff(id: string, updates: Partial<StaffMember>): Promise<void> {
    if (updates.employee_id !== undefined) updates = { ...updates, employee_id: normalizeEmployeeId(updates.employee_id) };
    const { data, error } = await supabase.from("staff_members").update(updates as any).eq("id", id).select("id").single();
    if (error || !data) throw new Error(error?.message || "Employee changed or is unavailable");
  },

  async deleteStaff(id: string): Promise<void> {
    // Compatibility entry point: never physically delete employee history.
    await staffService.updateStaff(id, { status: "Inactive" });
  },

  // ─── Salary Records ───
  async getSalaryRecords(month?: string): Promise<SalaryRecord[]> {
    let query = supabase.from("salary_records").select("*").order("created_at", { ascending: false });
    if (month) query = query.eq("month", month);
    const data = await readAllPages<any>((start, end) => query.order("id").range(start, end));
    return (data || []) as unknown as SalaryRecord[];
  },

  async createSalaryRecord(record: Partial<SalaryRecord>): Promise<SalaryRecord> {
    throw new Error("Payroll generation requires the verified backend calculation and approval workflow");
  },

  async updateSalaryRecord(id: string, updates: Partial<SalaryRecord>): Promise<void> {
    throw new Error("Salary processing and payments require persisted, authorized payroll events; status-only changes are disabled");
  },

  // ─── Salary Advances ───
  async getAdvances(): Promise<SalaryAdvance[]> {
    const query = supabase.from("salary_advances").select("*").order("created_at", { ascending: false });
    const data = await readAllPages<any>((start, end) => query.order("id").range(start, end));
    return (data || []) as unknown as SalaryAdvance[];
  },

  async createAdvance(advance: Partial<SalaryAdvance>): Promise<SalaryAdvance> {
    validateAdvance(advance.amount ?? 0, advance.repayment_months ?? 0);
    const { data, error } = await supabase.from("salary_advances").insert(advance as any).select().single();
    if (error) throw error;
    return data as unknown as SalaryAdvance;
  },

  async updateAdvance(id: string, updates: Partial<SalaryAdvance>): Promise<void> {
    throw new Error("Advance decisions require an audited approval and separate disbursement workflow");
  },

  // ─── Attendance ───
  async getAttendance(date?: string): Promise<AttendanceRecord[]> {
    let query = supabase.from("attendance_records").select("*").order("staff_name");
    if (date) query = query.eq("attendance_date", date);
    const data = await readAllPages<any>((start, end) => query.order("id").range(start, end));
    return (data || []) as unknown as AttendanceRecord[];
  },

  async createAttendance(record: Partial<AttendanceRecord>): Promise<AttendanceRecord> {
    const { data, error } = await supabase.from("attendance_records").insert(record as any).select().single();
    if (error) throw error;
    return data as unknown as AttendanceRecord;
  },

  async updateAttendance(id: string, updates: Partial<AttendanceRecord>): Promise<void> {
    const { data, error } = await supabase.from("attendance_records").update(updates as any).eq("id", id).select("id").single();
    if (error || !data) throw new Error(error?.message || "Attendance changed or is unavailable");
  },

  // ─── Leave Requests ───
  async getLeaveRequests(status?: string): Promise<LeaveRequest[]> {
    let query = supabase.from("leave_requests").select("*").order("created_at", { ascending: false });
    if (status) query = query.eq("status", status);
    const data = await readAllPages<any>((start, end) => query.order("id").range(start, end));
    return (data || []) as unknown as LeaveRequest[];
  },

  async createLeaveRequest(request: Partial<LeaveRequest>): Promise<LeaveRequest> {
    request = { ...request, days: leaveDays(request.from_date || "", request.to_date || "") };
    const { data, error } = await supabase.from("leave_requests").insert(request as any).select().single();
    if (error) throw error;
    return data as unknown as LeaveRequest;
  },

  async updateLeaveRequest(id: string, updates: Partial<LeaveRequest>): Promise<void> {
    throw new Error("Leave decisions require an audited approval workflow and configured payroll policy");
  },
};
