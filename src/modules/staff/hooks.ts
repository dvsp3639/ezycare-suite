import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { staffCacheScope } from "./validation";
import { staffService } from "./services";
import type { StaffMember, SalaryRecord, SalaryAdvance, AttendanceRecord, LeaveRequest } from "./types";

const KEYS = {
  staff: (filters?: any) => ["staff", "members", filters] as const,
  salary: (month?: string) => ["staff", "salary", month] as const,
  advances: ["staff", "advances"] as const,
  attendance: (date?: string) => ["staff", "attendance", date] as const,
  leaves: (status?: string) => ["staff", "leaves", status] as const,
};

function useStaffScope() {
  const { user, roles, loading } = useAuth();
  return { scope: staffCacheScope(user?.id, roles.map(role => role.hospital_id)), enabled: !!user && !loading };
}

export function useStaffMembers(filters?: { role?: string; status?: string }) {
  const { scope, enabled } = useStaffScope();
  return useQuery({ queryKey: [...KEYS.staff(filters), scope], queryFn: () => staffService.getStaff(filters), enabled, refetchOnWindowFocus: true });
}

export function useSalaryRecords(month?: string) {
  const { scope, enabled } = useStaffScope();
  return useQuery({ queryKey: [...KEYS.salary(month), scope], queryFn: () => staffService.getSalaryRecords(month), enabled, refetchOnWindowFocus: true });
}

export function useSalaryAdvances() {
  const { scope, enabled } = useStaffScope();
  return useQuery({ queryKey: [...KEYS.advances, scope], queryFn: staffService.getAdvances, enabled, refetchOnWindowFocus: true });
}

export function useAttendance(date?: string) {
  const { scope, enabled } = useStaffScope();
  return useQuery({ queryKey: [...KEYS.attendance(date), scope], queryFn: () => staffService.getAttendance(date), enabled: enabled && !!date, refetchOnWindowFocus: true });
}

export function useLeaveRequests(status?: string) {
  const { scope, enabled } = useStaffScope();
  return useQuery({ queryKey: [...KEYS.leaves(status), scope], queryFn: () => staffService.getLeaveRequests(status), enabled, refetchOnWindowFocus: true });
}

export function useCreateStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (staff: Partial<StaffMember>) => staffService.createStaff(staff),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff"] }),
  });
}

export function useUpdateStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<StaffMember> }) => staffService.updateStaff(id, updates),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff"] }),
  });
}

export function useCreateSalaryRecord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (record: Partial<SalaryRecord>) => staffService.createSalaryRecord(record),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "salary"] }),
  });
}

export function useDeleteStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => staffService.deleteStaff(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff"] }),
  });
}

export function useUpdateSalaryRecord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<SalaryRecord> }) => staffService.updateSalaryRecord(id, updates),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "salary"] }),
  });
}

export function useCreateAttendance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (record: Partial<AttendanceRecord>) => staffService.createAttendance(record),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "attendance"] }),
  });
}

export function useUpdateAttendance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<AttendanceRecord> }) => staffService.updateAttendance(id, updates),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "attendance"] }),
  });
}

export function useCreateLeaveRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (request: Partial<LeaveRequest>) => staffService.createLeaveRequest(request),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "leaves"] }),
  });
}

export function useUpdateLeaveRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<LeaveRequest> }) => staffService.updateLeaveRequest(id, updates),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "leaves"] }),
  });
}

export function useCreateAdvance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (advance: Partial<SalaryAdvance>) => staffService.createAdvance(advance),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS.advances }),
  });
}

export function useUpdateAdvance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<SalaryAdvance> }) => staffService.updateAdvance(id, updates),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS.advances }),
  });
}
