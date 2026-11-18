import { useState, useMemo, useRef } from "react";
import { ASSIGNABLE_MODULE_IDS, MIN_PASSWORD_LENGTH } from "@/modules/users/access";
import { istDateStr, istTimeStr } from "@/lib/datetime";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import {
  Users, Search, Plus, User, Eye, Pencil, Trash2, CheckCircle, XCircle,
  Clock, IndianRupee, Calendar, FileText, ClipboardList, BadgeCheck,
  AlertTriangle, Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useStaffMembers, useSalaryRecords, useSalaryAdvances, useAttendance, useLeaveRequests,
  useCreateStaff, useUpdateStaff, useDeleteStaff, useCreateSalaryRecord, useUpdateSalaryRecord,
  useCreateAttendance, useUpdateAttendance, useCreateLeaveRequest, useUpdateLeaveRequest,
  useCreateAdvance, useUpdateAdvance,
} from "@/modules/staff/hooks";
import type { StaffMember, SalaryRecord, AttendanceRecord, LeaveRequest, SalaryAdvance } from "@/modules/staff/types";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { modules } from "@/data/modules";
import { staffService } from "@/modules/staff/services";
import { advanceSchedule, leaveDays, normalizeEmployeeId, validStaffDate, validateAdvance } from "@/modules/staff/validation";
import { sumMoney } from "@/modules/accounts/reporting";

const STAFF_ROLE_TO_AUTH_ROLE: Record<string, string> = {
  Doctor: "doctor", Nurse: "nurse", Technician: "lab_technician",
  Pharmacist: "pharmacist", Receptionist: "receptionist", Admin: "staff",
  Housekeeping: "staff", Security: "staff", Driver: "staff",
};

const accessibleModules = modules.filter((m) => (ASSIGNABLE_MODULE_IDS as readonly string[]).includes(m.id));

// Date helpers: UI uses dd/mm/yyyy, DB stores yyyy-mm-dd
const isoToDisplay = (iso: string) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return "";
  return `${d}/${m}/${y}`;
};
const maskDateInput = (raw: string) => {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  const parts: string[] = [];
  if (digits.length > 0) parts.push(digits.slice(0, 2));
  if (digits.length >= 3) parts.push(digits.slice(2, 4));
  if (digits.length >= 5) parts.push(digits.slice(4, 8));
  return parts.join("/");
};
const displayToIso = (display: string) => {
  const m = display.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return "";
  const [, dd, mm, yyyy] = m;
  const d = parseInt(dd, 10), mo = parseInt(mm, 10), y = parseInt(yyyy, 10);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900) return "";
  const iso = `${yyyy}-${mm}-${dd}`;
  return validStaffDate(iso) ? iso : "";
};

const staffRoles = ["Doctor", "Nurse", "Technician", "Pharmacist", "Admin", "Receptionist", "Housekeeping", "Security", "Driver"];
const leaveTypes = ["Casual", "Sick", "Earned", "Maternity", "Paternity", "Unpaid"];

const roleColors: Record<string, string> = {
  Doctor: "bg-primary/10 text-primary border-primary/20",
  Nurse: "bg-info/10 text-info border-info/20",
  Technician: "bg-warning/10 text-warning border-warning/20",
  Pharmacist: "bg-success/10 text-success border-success/30",
  Admin: "bg-accent text-accent-foreground border-accent",
  Receptionist: "bg-muted text-muted-foreground border-border",
  Housekeeping: "bg-muted text-muted-foreground border-border",
  Security: "bg-muted text-muted-foreground border-border",
  Driver: "bg-muted text-muted-foreground border-border",
};

const attendanceColors: Record<string, string> = {
  Present: "bg-success/10 text-success border-success/30",
  Absent: "bg-destructive/10 text-destructive border-destructive/30",
  "Half Day": "bg-warning/10 text-warning border-warning/30",
  "On Leave": "bg-info/10 text-info border-info/30",
  Holiday: "bg-muted text-muted-foreground border-border",
};

const leaveStatusColors: Record<string, string> = {
  Pending: "bg-warning/10 text-warning border-warning/30",
  Approved: "bg-success/10 text-success border-success/30",
  Rejected: "bg-destructive/10 text-destructive border-destructive/30",
};

const StaffPayroll = () => {
  const { session, isHospitalAdmin, isSuperAdmin } = useAuth();
  const canManage = isHospitalAdmin || isSuperAdmin;
  const inFlight = useRef(new Set<string>());
  const [busyKeys, setBusyKeys] = useState<string[]>([]);
  const [salaryMonth, setSalaryMonth] = useState(istDateStr().slice(0, 7));
  const runAction = async (key: string, action: () => Promise<void>) => {
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    setBusyKeys([...inFlight.current]);
    try { await action(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Operation failed; please retry"); }
    finally { inFlight.current.delete(key); setBusyKeys([...inFlight.current]); }
  };
  const [activeTab, setActiveTab] = useState("staff");
  const [staffSearch, setStaffSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
  const [attendanceDate, setAttendanceDate] = useState(istDateStr());

  // Dialogs
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<StaffMember | null>(null);
  const [showStaffProfile, setShowStaffProfile] = useState(false);
  const [showAdvanceDialog, setShowAdvanceDialog] = useState(false);
  const [showLeaveDialog, setShowLeaveDialog] = useState(false);
  const [showMarkAttendance, setShowMarkAttendance] = useState(false);

  // Forms
  const [staffForm, setStaffForm] = useState<Partial<StaffMember>>({});
  const [joiningDateDisplay, setJoiningDateDisplay] = useState("");
  const [createLogin, setCreateLogin] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [creatingUser, setCreatingUser] = useState(false);
  const [advanceForm, setAdvanceForm] = useState({ staff_id: "", amount: 0, reason: "", repayment_months: 3 });
  const [leaveForm, setLeaveForm] = useState({ staff_id: "", leave_type: "Casual", from_date: "", to_date: "", reason: "" });

  // Queries
  const staffQuery = useStaffMembers();
  const salaryQuery = useSalaryRecords(salaryMonth);
  const advanceQuery = useSalaryAdvances();
  const attendanceQuery = useAttendance(attendanceDate);
  const leaveQuery = useLeaveRequests();
  const { data: staff = [], isLoading: loadingStaff } = staffQuery;
  const { data: salaries = [] } = salaryQuery;
  const { data: advances = [] } = advanceQuery;
  const { data: attendance = [] } = attendanceQuery;
  const { data: leaves = [] } = leaveQuery;
  const activeQuery = { staff: staffQuery, salary: salaryQuery, advances: advanceQuery, attendance: attendanceQuery, leaves: leaveQuery }[activeTab];
  const queryUnavailable = (query: { isError: boolean; isPending: boolean; isFetching: boolean }) => query.isError || query.isPending;
  const activeUnavailable = !activeQuery || queryUnavailable(activeQuery) || queryUnavailable(staffQuery);

  // Mutations
  const createStaff = useCreateStaff();
  const updateStaffMut = useUpdateStaff();
  const deleteStaffMut = useDeleteStaff();
  const createAttendanceMut = useCreateAttendance();
  const updateAttendanceMut = useUpdateAttendance();
  const createLeaveMut = useCreateLeaveRequest();
  const updateLeaveMut = useUpdateLeaveRequest();
  const updateSalaryMut = useUpdateSalaryRecord();
  const createAdvanceMut = useCreateAdvance();
  const updateAdvanceMut = useUpdateAdvance();

  // Computed
  const filteredStaff = useMemo(() => staff.filter((s) => {
    if (roleFilter !== "all" && s.role !== roleFilter) return false;
    if (!staffSearch) return true;
    const q = staffSearch.toLowerCase();
    return s.name.toLowerCase().includes(q) || s.employee_id.toLowerCase().includes(q);
  }), [staff, staffSearch, roleFilter]);

  const totalStaff = staff.length;
  const activeStaff = staff.filter((s) => s.status === "Active").length;
  const totalSalaryBill = sumMoney(salaries.map(s => Number(s.net_salary) || 0));
  const pendingLeaves = leaves.filter((l) => l.status === "Pending").length;

  // Handlers
  const handleAddStaff = async () => {
    if (creatingUser || createStaff.isPending || updateStaffMut.isPending) return;
    if (!staffForm.name?.trim() || !staffForm.employee_id?.trim()) { toast.error("Name and Employee ID required"); return; }
    try {
      const employeeId = normalizeEmployeeId(staffForm.employee_id || "");
      if (staff.some(s => s.id !== editingStaffId && s.employee_id.trim().toUpperCase() === employeeId)) throw new Error("Employee ID already exists; review the existing employee instead");
      if (joiningDateDisplay && !displayToIso(joiningDateDisplay)) throw new Error("Enter a valid joining date");
      if (!Number.isFinite(staffForm.base_salary ?? 0) || (staffForm.base_salary ?? 0) < 0) throw new Error("Salary must be a valid nonnegative amount");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Invalid staff details"); return; }
    if (createLogin && (!loginEmail || !loginPassword)) { toast.error("Email and password required for login"); return; }
    if (createLogin && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(loginEmail.trim())) {
      toast.error("Enter a valid login email (e.g. name@hospital.com)");
      return;
    }
    if (createLogin && loginPassword.length < MIN_PASSWORD_LENGTH) { toast.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`); return; }
    if (createLogin && selectedModules.length === 0) { toast.error("Select at least one module for access"); return; }

    setCreatingUser(true);
    try {
      if (editingStaffId) {
        await updateStaffMut.mutateAsync({
          id: editingStaffId,
          updates: {
            employee_id: staffForm.employee_id,
            name: staffForm.name,
            role: staffForm.role,
            employment_type: staffForm.employment_type,
            joining_date: displayToIso(joiningDateDisplay) || null,
            phone: staffForm.phone || "",
            email: staffForm.email || "",
            address: staffForm.address || "",
            emergency_contact: staffForm.emergency_contact || "",
            blood_group: staffForm.blood_group || "",
            qualification: staffForm.qualification || "",
            specialization: staffForm.specialization || "",
            aadhar_no: staffForm.aadhar_no || "",
            pan_no: staffForm.pan_no || "",
            bank_account: staffForm.bank_account || "",
            bank_name: staffForm.bank_name || "",
            ifsc_code: staffForm.ifsc_code || "",
            base_salary: staffForm.base_salary || 0,
            consultation_fee: staffForm.consultation_fee || 0,
            status: staffForm.status || "Active",
          },
        });
        toast.success(`${staffForm.name} updated`);
        if (createLogin) toast.warning("Employee saved; login setup remains unverified. Review Users & Roles before retrying access creation.");
        setShowAddStaff(false);
        setEditingStaffId(null);
        setStaffForm({});
        setJoiningDateDisplay("");
        return;
      }
      const created = await createStaff.mutateAsync({
        employee_id: staffForm.employee_id,
        name: staffForm.name,
        role: staffForm.role || "Admin",
        employment_type: staffForm.employment_type || "Full-Time",
        joining_date: displayToIso(joiningDateDisplay) || null,
        phone: staffForm.phone || "",
        email: staffForm.email || "",
        address: staffForm.address || "",
        emergency_contact: staffForm.emergency_contact || "",
        blood_group: staffForm.blood_group || "",
        qualification: staffForm.qualification || "",
        specialization: staffForm.specialization || "",
        aadhar_no: staffForm.aadhar_no || "",
        pan_no: staffForm.pan_no || "",
        bank_account: staffForm.bank_account || "",
        bank_name: staffForm.bank_name || "",
        ifsc_code: staffForm.ifsc_code || "",
        base_salary: staffForm.base_salary || 0,
        consultation_fee: staffForm.consultation_fee || 0,
        status: "Active",
      });

      // Persisted employee survives login failure; retry edits this row instead of inserting another.
      setEditingStaffId(created.id);
      if (createLogin && isHospitalAdmin) {
        const authRole = STAFF_ROLE_TO_AUTH_ROLE[staffForm.role || "Admin"] || "staff";
        const { data, error } = await supabase.functions.invoke("admin-api/hospital-users", {
          headers: { Authorization: `Bearer ${session?.access_token}` },
          body: {
            email: loginEmail.trim().toLowerCase(),
            password: loginPassword,
            full_name: staffForm.name,
            phone: staffForm.phone || "",
            role: authRole,
            module_permissions: selectedModules,
          },
        });
        if (error) throw new Error("Employee saved, but login creation was not confirmed. Review Users & Roles; do not create the employee again.");
        if (data?.error) throw new Error(`Employee saved, but login creation failed: ${data.error}`);
        toast.success(`${staffForm.name} added with login access`);
      } else {
        toast.success(`${staffForm.name} added`);
      }

      setShowAddStaff(false);
      setEditingStaffId(null);
      setStaffForm({});
      setJoiningDateDisplay("");
      setCreateLogin(false);
      setLoginEmail("");
      setLoginPassword("");
      setSelectedModules([]);
    } catch (err: any) {
      toast.error(err.message || "Failed to save staff");
    } finally {
      setCreatingUser(false);
    }
  };

  const handleRequestAdvance = async () => {
    if (!advanceForm.staff_id || advanceForm.amount <= 0) { toast.error("Select staff and enter amount"); return; }
    const s = staff.find((x) => x.id === advanceForm.staff_id);
    try {
      validateAdvance(advanceForm.amount, advanceForm.repayment_months);
      if (!s || s.status !== "Active") throw new Error("Select an active employee");
      await createAdvanceMut.mutateAsync({
        staff_id: advanceForm.staff_id,
        staff_name: s?.name || "",
        amount: advanceForm.amount,
        reason: advanceForm.reason,
        repayment_months: advanceForm.repayment_months,
        monthly_deduction: null,
        status: "Pending",
      });
      toast.success("Advance request submitted");
      setShowAdvanceDialog(false);
      setAdvanceForm({ staff_id: "", amount: 0, reason: "", repayment_months: 3 });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleApproveAdvance = async (id: string) => {
    await updateAdvanceMut.mutateAsync({ id, updates: { status: "Approved" } });
    toast.success("Advance approved");
  };

  const handleRejectAdvance = async (id: string) => {
    await updateAdvanceMut.mutateAsync({ id, updates: { status: "Rejected" } });
    toast.info("Advance rejected");
  };

  const handleApplyLeave = async () => {
    if (!leaveForm.staff_id || !leaveForm.from_date || !leaveForm.to_date) { toast.error("Fill all fields"); return; }
    const s = staff.find((x) => x.id === leaveForm.staff_id);
    try {
      const days = leaveDays(leaveForm.from_date, leaveForm.to_date);
      if (!s || s.status !== "Active") throw new Error("Select an active employee");
      await createLeaveMut.mutateAsync({
        staff_id: leaveForm.staff_id,
        staff_name: s?.name || "",
        leave_type: leaveForm.leave_type as any,
        from_date: leaveForm.from_date,
        to_date: leaveForm.to_date,
        days,
        reason: leaveForm.reason,
        status: "Pending",
      });
      toast.success("Leave request submitted");
      setShowLeaveDialog(false);
      setLeaveForm({ staff_id: "", leave_type: "Casual", from_date: "", to_date: "", reason: "" });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleApproveLeave = async (id: string) => {
    await updateLeaveMut.mutateAsync({ id, updates: { status: "Approved" } });
    toast.success("Leave approved");
  };

  const handleRejectLeave = async (id: string) => {
    await updateLeaveMut.mutateAsync({ id, updates: { status: "Rejected" } });
    toast.info("Leave rejected");
  };

  const handleProcessSalary = async (id: string) => {
    await updateSalaryMut.mutateAsync({ id, updates: { status: "Processed" } });
    toast.success("Salary processed");
  };

  const handlePaySalary = async (id: string) => {
    await updateSalaryMut.mutateAsync({ id, updates: { status: "Paid", paid_date: istDateStr() } });
    toast.success("Salary marked as paid");
  };

  const handleMarkPresent = async (s: StaffMember) => {
    const now = istTimeStr();
    await createAttendanceMut.mutateAsync({
      staff_id: s.id, staff_name: s.name, attendance_date: attendanceDate, check_in: now, status: "Present",
    });
    toast.success(`${s.name} checked in at ${now}`);
  };

  const handleMarkHalfDay = async (s: StaffMember) => {
    const now = istTimeStr();
    await createAttendanceMut.mutateAsync({
      staff_id: s.id, staff_name: s.name, attendance_date: attendanceDate, check_in: now, status: "Half Day", hours_worked: 4,
    });
    toast.success(`${s.name} marked as half day`);
  };

  const handleMarkAbsent = async (s: StaffMember) => {
    await createAttendanceMut.mutateAsync({
      staff_id: s.id, staff_name: s.name, attendance_date: attendanceDate, status: "Absent",
    });
    toast.info(`${s.name} marked absent`);
  };

  const handleClockOut = async (a: AttendanceRecord) => {
    const now = istTimeStr();
    if (a.attendance_date !== istDateStr() || !a.check_in || !/^\d{2}:\d{2}$/.test(a.check_in)) throw new Error("Historical attendance requires an authorized correction");
    const start = Date.parse(`${a.attendance_date}T${a.check_in}:00+05:30`);
    const hoursWorked = Math.round((Date.now() - start) / 3_600_000 * 10) / 10;
    if (!Number.isFinite(hoursWorked) || hoursWorked < 0 || hoursWorked > 24) throw new Error("Invalid attendance duration; use an authorized correction");
    await updateAttendanceMut.mutateAsync({ id: a.id, updates: { check_out: now, hours_worked: hoursWorked } });
    toast.success(`${a.staff_name} checked out at ${now}`);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-display font-bold text-foreground flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" /> Staff Attendance & Payroll
          </h1>
          <p className="text-sm text-muted-foreground">Staff profiles, attendance, leaves & salary management</p>
        </div>
        <Button size="sm" disabled={!canManage || queryUnavailable(staffQuery)} onClick={() => { setShowAddStaff(true); setStaffForm({ role: "Nurse", employment_type: "Full-Time" }); setJoiningDateDisplay(""); setCreateLogin(false); setLoginEmail(""); setLoginPassword(""); setSelectedModules([]); }}>
          <Plus className="h-4 w-4 mr-1" /> Add Staff
        </Button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <SCard label="Total Staff" value={queryUnavailable(staffQuery) ? "—" : totalStaff} icon={<Users className="h-4 w-4" />} accent="text-primary" />
        <SCard label="Active" value={queryUnavailable(staffQuery) ? "—" : activeStaff} icon={<BadgeCheck className="h-4 w-4" />} accent="text-success" />
        <SCard label={`Net payroll · ${salaryMonth}`} value={queryUnavailable(salaryQuery) ? "—" : `₹${totalSalaryBill.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`} icon={<IndianRupee className="h-4 w-4" />} accent="text-info" />
        <SCard label="Pending Leaves" value={queryUnavailable(leaveQuery) ? "—" : pendingLeaves} icon={<AlertTriangle className="h-4 w-4" />} accent="text-warning" />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-4 grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-5 [&>button]:min-h-10 [&>button]:min-w-0">
          <TabsTrigger value="staff"><User className="h-4 w-4 mr-1" /> Staff</TabsTrigger>
          <TabsTrigger value="attendance"><Calendar className="h-4 w-4 mr-1" /> Attendance</TabsTrigger>
          <TabsTrigger value="leaves"><ClipboardList className="h-4 w-4 mr-1" /> Leaves</TabsTrigger>
          <TabsTrigger value="salary"><IndianRupee className="h-4 w-4 mr-1" /> Salary</TabsTrigger>
          <TabsTrigger value="advances"><FileText className="h-4 w-4 mr-1" /> Advances</TabsTrigger>
        </TabsList>

        {activeUnavailable && (
          <div role={activeQuery?.isError || staffQuery.isError ? "alert" : "status"} className="my-4 flex flex-wrap items-center gap-3 border border-border p-4">
            {activeQuery?.isError || staffQuery.isError ? <><AlertTriangle className="h-5 w-5 text-destructive" /><span>Unable to load records. No totals or empty results are available.</span><Button variant="outline" size="sm" onClick={() => { void activeQuery?.refetch(); void staffQuery.refetch(); }}>Retry</Button></> : <><Loader2 className="h-5 w-5 animate-spin text-primary" /><span>Loading records…</span></>}
          </div>
        )}
        {/* ════════ STAFF TAB ════════ */}
        <TabsContent value="staff"><div hidden={activeUnavailable}>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={staffSearch} onChange={(e) => setStaffSearch(e.target.value)} placeholder="Search name or ID..." className="pl-9 h-9" />
            </div>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-[150px] h-9"><SelectValue placeholder="Role" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                {staffRoles.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Employee</TableHead>
                  <TableHead>ID</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Salary</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStaff.map((s) => (
                  <TableRow key={s.id} className="hover:bg-muted/30">
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{s.employee_id}</TableCell>
                    <TableCell><Badge variant="outline" className={cn("text-xs", roleColors[s.role] || "")}>{s.role}</Badge></TableCell>
                    <TableCell className="text-xs">{s.phone}</TableCell>
                    <TableCell className="text-xs">{s.employment_type}</TableCell>
                    <TableCell className="text-sm font-medium">₹{(s.base_salary || 0).toLocaleString()}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`View ${s.name}`} onClick={() => { void runAction(`detail-${s.id}`, async () => { setSelectedStaff(await staffService.getStaffDetail(s.id)); setShowStaffProfile(true); }); }}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Edit ${s.name}`}
                        disabled={!canManage || busyKeys.includes(`detail-${s.id}`)}
                        onClick={() => { void runAction(`detail-${s.id}`, async () => {
                          const detail = await staffService.getStaffDetail(s.id);
                          setEditingStaffId(s.id);
                          setStaffForm(detail);
                          setJoiningDateDisplay(s.joining_date ? s.joining_date.split("-").reverse().join("/") : "");
                          setCreateLogin(false);
                          setShowAddStaff(true);
                        }); }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" aria-label={`Deactivate ${s.name}`} disabled={!canManage || s.status !== "Active"} onClick={() => setDeleteStaffTarget(s)}>
                        <XCircle className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredStaff.length === 0 && (
                  <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No staff members found. Click "Add Staff" to create one.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div></TabsContent>

        {/* ════════ ATTENDANCE TAB ════════ */}
        <TabsContent value="attendance"><div hidden={activeUnavailable}>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <DateInput value={attendanceDate} onChange={(v) => setAttendanceDate(v || istDateStr())} className="w-[170px] h-9" />
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground ml-2">
              <span className="text-success font-semibold">{attendance.filter((a) => a.status === "Present").length} Present</span>
              <span className="text-destructive font-semibold">{attendance.filter((a) => a.status === "Absent").length} Absent</span>
              <span className="text-info font-semibold">{attendance.filter((a) => a.status === "On Leave").length} On Leave</span>
              <span className="text-warning font-semibold">{attendance.filter((a) => a.status === "Half Day").length} Half Day</span>
            </div>
            <Button size="sm" className="ml-auto" onClick={() => setShowMarkAttendance(true)}>
              <Plus className="h-4 w-4 mr-1" /> Mark Attendance
            </Button>
          </div>

          <p className="text-xs text-muted-foreground mb-3">
            💡 <strong>How attendance works:</strong> Click "Mark Attendance" to record check-in. When staff leave, click clock-out. Hours are auto-calculated.
          </p>

          {(() => {
            const unmarkedStaff = staff.filter((s) => s.status === "Active" && !attendance.find((r) => r.staff_id === s.id));
            return (
              <div className="space-y-4">
                {unmarkedStaff.length > 0 && (
                  <div className="rounded-lg bg-warning/5 border border-warning/20 p-3">
                    <p className="text-xs font-semibold text-warning mb-2 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> {unmarkedStaff.length} staff not yet marked for {isoToDisplay(attendanceDate)}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {unmarkedStaff.map((s) => (
                        <Badge key={s.id} variant="outline" className="text-[10px] bg-warning/10 text-warning border-warning/20">{s.name}</Badge>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-lg border border-border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead>Staff</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Check In</TableHead>
                        <TableHead>Check Out</TableHead>
                        <TableHead>Hours</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Notes</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {attendance.map((a) => {
                        const staffMember = staff.find((s) => s.id === a.staff_id);
                        return (
                          <TableRow key={a.id}>
                            <TableCell className="font-medium">{a.staff_name}</TableCell>
                            <TableCell><Badge variant="outline" className={cn("text-[10px]", staffMember ? roleColors[staffMember.role] || "" : "")}>{staffMember?.role}</Badge></TableCell>
                            <TableCell className="text-sm font-medium text-success">{a.check_in || "—"}</TableCell>
                            <TableCell className="text-sm font-medium text-destructive">{a.check_out || "—"}</TableCell>
                            <TableCell className="text-sm">{a.hours_worked ? <span className="font-semibold">{a.hours_worked}h</span> : "—"}</TableCell>
                            <TableCell><Badge variant="outline" className={cn("text-xs", attendanceColors[a.status] || "")}>{a.status}</Badge></TableCell>
                            <TableCell className="text-xs text-muted-foreground max-w-[120px] truncate">{a.notes || "—"}</TableCell>
                            <TableCell className="text-right">
                              {a.check_in && !a.check_out && a.status === "Present" && (
                                <Button variant="ghost" size="sm" className="text-xs text-destructive" disabled={busyKeys.includes(`attendance-${a.staff_id}`) || !canManage || attendanceDate !== istDateStr()} onClick={() => { void runAction(`attendance-${a.staff_id}`, () => handleClockOut(a)); }}>
                                  <Clock className="h-3 w-3 mr-1" /> Clock Out
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                      {attendance.length === 0 && (
                        <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No attendance records for this date.</TableCell></TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            );
          })()}
        </div></TabsContent>

        {/* ════════ LEAVES TAB ════════ */}
        <TabsContent value="leaves"><div hidden={activeUnavailable}>
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm text-muted-foreground">{leaves.length} leave requests</p>
            <Button size="sm" onClick={() => setShowLeaveDialog(true)}><Plus className="h-4 w-4 mr-1" /> Apply Leave</Button>
          </div>
          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Staff</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Days</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leaves.length === 0 && <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">No leave requests.</TableCell></TableRow>}
                {leaves.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="font-medium">{l.staff_name}</TableCell>
                    <TableCell className="text-sm">{l.leave_type}</TableCell>
                    <TableCell className="text-xs">{isoToDisplay(l.from_date)}</TableCell>
                    <TableCell className="text-xs">{isoToDisplay(l.to_date)}</TableCell>
                    <TableCell className="text-sm">{l.days}</TableCell>
                    <TableCell className="text-xs max-w-[150px] truncate">{l.reason}</TableCell>
                    <TableCell><Badge variant="outline" className={cn("text-xs", leaveStatusColors[l.status || ""] || "")}>{l.status}</Badge></TableCell>
                    <TableCell className="text-right">
                      {l.status === "Pending" && (
                        <div className="flex gap-1 justify-end">
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-success" disabled title="Audited leave approval pending" onClick={() => { void runAction(`leave-${l.id}`, () => handleApproveLeave(l.id)); }}><CheckCircle className="h-3.5 w-3.5" /></Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" disabled title="Audited leave approval pending" onClick={() => { void runAction(`leave-${l.id}`, () => handleRejectLeave(l.id)); }}><XCircle className="h-3.5 w-3.5" /></Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div></TabsContent>

        {/* ════════ SALARY TAB ════════ */}
        <TabsContent value="salary"><div hidden={activeUnavailable}>
          <div className="mb-4 flex flex-wrap items-center gap-3"><Label htmlFor="payroll-month">Payroll period</Label><Input id="payroll-month" type="month" className="w-44" value={salaryMonth} onChange={e => setSalaryMonth(e.target.value)} /></div>
          <p className="mb-3 text-sm text-warning">Payroll processing and payment confirmation are unavailable until the audited payment workflow is verified.</p>
          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Staff</TableHead>
                  <TableHead>Month</TableHead>
                  <TableHead>Base</TableHead>
                  <TableHead>Allowances</TableHead>
                  <TableHead>Deductions</TableHead>
                  <TableHead>Net Salary</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {salaries.length === 0 && <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">No salary records for this payroll period.</TableCell></TableRow>}
                {salaries.map((s) => {
                  const allowances = (s.hra || 0) + (s.da || 0) + (s.special_allowance || 0) + (s.overtime || 0);
                  const deductions = (s.deductions || 0) + (s.pf || 0) + (s.esi || 0) + (s.tax || 0) + (s.advance || 0);
                  return (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.staff_name}</TableCell>
                      <TableCell className="text-sm">{s.month}</TableCell>
                      <TableCell className="text-sm">₹{(s.base_salary || 0).toLocaleString()}</TableCell>
                      <TableCell className="text-sm text-success">+₹{allowances.toLocaleString()}</TableCell>
                      <TableCell className="text-sm text-destructive">-₹{deductions.toLocaleString()}</TableCell>
                      <TableCell className="text-sm font-bold">₹{(s.net_salary || 0).toLocaleString()}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn("text-xs",
                          s.status === "Paid" ? "bg-success/10 text-success" : s.status === "Processed" ? "bg-info/10 text-info" : "bg-warning/10 text-warning"
                        )}>{s.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {s.status === "Pending" && <Button disabled title="Requires verified payroll approval" variant="ghost" size="sm" className="text-xs" onClick={() => handleProcessSalary(s.id)}>Process</Button>}
                        {s.status === "Processed" && <Button disabled title="Requires durable salary payment events" variant="ghost" size="sm" className="text-xs" onClick={() => handlePaySalary(s.id)}>Pay</Button>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div></TabsContent>

        {/* ════════ ADVANCES TAB ════════ */}
        <TabsContent value="advances"><div hidden={activeUnavailable}>
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm text-muted-foreground">{advances.length} advance requests</p>
            <Button size="sm" onClick={() => setShowAdvanceDialog(true)}><Plus className="h-4 w-4 mr-1" /> Request Advance</Button>
          </div>
          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Staff</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Repayment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {advances.length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No advance requests.</TableCell></TableRow>}
                {advances.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.staff_name}</TableCell>
                    <TableCell className="text-sm font-bold">₹{a.amount.toLocaleString()}</TableCell>
                    <TableCell className="text-xs">{isoToDisplay(a.request_date)}</TableCell>
                    <TableCell className="text-xs max-w-[150px] truncate">{a.reason}</TableCell>
                    <TableCell className="text-xs">{a.repayment_months ? `${a.repayment_months} months (₹${a.monthly_deduction}/mo)` : "—"}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={cn("text-xs",
                        a.status === "Approved" ? "bg-success/10 text-success" : a.status === "Pending" ? "bg-warning/10 text-warning" : a.status === "Repaid" ? "bg-info/10 text-info" : "bg-destructive/10 text-destructive"
                      )}>{a.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {a.status === "Pending" && (
                        <div className="flex gap-1 justify-end">
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-success" disabled title="Audited advance disbursement pending" onClick={() => { void runAction(`advance-${a.id}`, () => handleApproveAdvance(a.id)); }}><CheckCircle className="h-3.5 w-3.5" /></Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" disabled title="Audited advance approval pending" onClick={() => { void runAction(`advance-${a.id}`, () => handleRejectAdvance(a.id)); }}><XCircle className="h-3.5 w-3.5" /></Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div></TabsContent>
      </Tabs>

      {/* ═══════════ DIALOGS ═══════════ */}

      {/* Add Staff Dialog */}
      <Dialog open={showAddStaff} onOpenChange={(o) => { setShowAddStaff(o); if (!o) { setEditingStaffId(null); setStaffForm({}); setJoiningDateDisplay(""); } }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingStaffId ? "Edit Staff Member" : "Add Staff Member"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Name</Label><Input value={staffForm.name || ""} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} /></div>
              <div><Label>Employee ID</Label><Input value={staffForm.employee_id || ""} onChange={(e) => setStaffForm({ ...staffForm, employee_id: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Role</Label>
                <Select value={staffForm.role || "Nurse"} onValueChange={(v) => setStaffForm({ ...staffForm, role: v as any })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{staffRoles.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Employment Type</Label>
                <Select value={staffForm.employment_type || "Full-Time"} onValueChange={(v) => setStaffForm({ ...staffForm, employment_type: v as any })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="Full-Time">Full-Time</SelectItem><SelectItem value="Part-Time">Part-Time</SelectItem><SelectItem value="Contract">Contract</SelectItem><SelectItem value="Visiting">Visiting</SelectItem><SelectItem value="Temporary">Temporary</SelectItem></SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Phone</Label><Input value={staffForm.phone || ""} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} /></div>
              <div><Label>Email</Label><Input value={staffForm.email || ""} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} /></div>
            </div>
            <div><Label>Address</Label><Input value={staffForm.address || ""} onChange={(e) => setStaffForm({ ...staffForm, address: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Qualification</Label><Input value={staffForm.qualification || ""} onChange={(e) => setStaffForm({ ...staffForm, qualification: e.target.value })} /></div>
              <div><Label>Specialization</Label><Input value={staffForm.specialization || ""} onChange={(e) => setStaffForm({ ...staffForm, specialization: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div><Label>Blood Group</Label><Input value={staffForm.blood_group || ""} onChange={(e) => setStaffForm({ ...staffForm, blood_group: e.target.value })} /></div>
              <div><Label>Aadhar No</Label><Input value={staffForm.aadhar_no || ""} onChange={(e) => setStaffForm({ ...staffForm, aadhar_no: e.target.value })} /></div>
              <div><Label>PAN No</Label><Input value={staffForm.pan_no || ""} onChange={(e) => setStaffForm({ ...staffForm, pan_no: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div><Label>Bank Account</Label><Input value={staffForm.bank_account || ""} onChange={(e) => setStaffForm({ ...staffForm, bank_account: e.target.value })} /></div>
              <div><Label>Bank Name</Label><Input value={staffForm.bank_name || ""} onChange={(e) => setStaffForm({ ...staffForm, bank_name: e.target.value })} /></div>
              <div><Label>IFSC Code</Label><Input value={staffForm.ifsc_code || ""} onChange={(e) => setStaffForm({ ...staffForm, ifsc_code: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Emergency Contact</Label><Input value={staffForm.emergency_contact || ""} onChange={(e) => setStaffForm({ ...staffForm, emergency_contact: e.target.value })} /></div>
              <div><Label>Base Salary (₹)</Label><Input type="number" value={staffForm.base_salary || 0} onChange={(e) => setStaffForm({ ...staffForm, base_salary: +e.target.value })} /></div>
            </div>
            {staffForm.role === "Doctor" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>OPD Consultation Fee (₹)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={staffForm.consultation_fee ?? 0}
                    onChange={(e) => setStaffForm({ ...staffForm, consultation_fee: +e.target.value })}
                  />
                  <p className="text-[11px] text-muted-foreground mt-1">Used automatically when booking an OPD appointment.</p>
                </div>
              </div>
            )}
            <div>
              <Label>Joining Date</Label>
              <Input
                placeholder="dd/mm/yyyy"
                inputMode="numeric"
                maxLength={10}
                value={joiningDateDisplay}
                onChange={(e) => setJoiningDateDisplay(maskDateInput(e.target.value))}
              />
            </div>

            {/* Login Creation Section */}
            {!editingStaffId && (
            <div className="border-t border-border pt-4 mt-4">
              <div className="flex items-center gap-2 mb-3">
                <Checkbox
                  id="createLogin"
                  checked={createLogin}
                  disabled={!isHospitalAdmin}
                  onCheckedChange={(checked) => {
                    setCreateLogin(!!checked);
                    if (!checked) { setLoginEmail(""); setLoginPassword(""); setSelectedModules([]); }
                  }}
                />
                <Label htmlFor="createLogin" className="text-sm font-semibold cursor-pointer">Create Login Access</Label>
              </div>
              {!isHospitalAdmin && <p className="text-xs text-muted-foreground mb-3">Only a hospital administrator can create login access for staff.</p>}

              {createLogin && (
                <div className="space-y-3 pl-6 border-l-2 border-primary/20">
                  <div className="grid grid-cols-2 gap-3">
                    <div><Label>Login Email</Label><Input type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="user@hospital.com" /></div>
                    <div><Label>Password</Label><Input type="password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="Min 8 characters" /></div>
                  </div>

                  <div>
                    <Label className="text-sm font-semibold mb-2 block">Module Access</Label>
                    <p className="text-xs text-muted-foreground mb-2">Select which modules this user can access</p>
                    <div className="grid grid-cols-2 gap-2">
                      {accessibleModules.map((mod) => (
                        <div key={mod.id} className="flex items-center gap-2 p-2 rounded-md border border-border hover:bg-muted/30 transition-colors">
                          <Checkbox
                            id={`mod-${mod.id}`}
                            checked={selectedModules.includes(mod.id)}
                            onCheckedChange={(checked) => {
                              setSelectedModules((prev) =>
                                checked ? [...prev, mod.id] : prev.filter((m) => m !== mod.id)
                              );
                            }}
                          />
                          <Label htmlFor={`mod-${mod.id}`} className="text-xs cursor-pointer flex items-center gap-1.5">
                            <mod.icon className="h-3.5 w-3.5 text-muted-foreground" />
                            {mod.title}
                          </Label>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2 mt-2">
                      <Button type="button" variant="outline" size="sm" className="text-xs h-7" onClick={() => setSelectedModules(accessibleModules.map((m) => m.id))}>Select All</Button>
                      <Button type="button" variant="outline" size="sm" className="text-xs h-7" onClick={() => setSelectedModules([])}>Clear All</Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
            )}
          </div>
          <DialogFooter><Button onClick={handleAddStaff} disabled={createStaff.isPending || creatingUser}>
            {(createStaff.isPending || creatingUser) && <Loader2 className="h-4 w-4 animate-spin mr-1" />} {editingStaffId ? "Save Changes" : "Add Staff"}
          </Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Staff Profile Dialog */}
      <Dialog open={!!deleteStaffTarget} onOpenChange={(o) => !o && setDeleteStaffTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Deactivate Staff Member?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            {deleteStaffTarget?.name} ({deleteStaffTarget?.employee_id}) will become inactive. Attendance, leave, payroll and advances will be retained. Login access is unchanged and needs a separate reviewed offboarding action.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteStaffTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={deleteStaffMut.isPending}
              onClick={async () => {
                if (!deleteStaffTarget) return;
                try {
                  await deleteStaffMut.mutateAsync(deleteStaffTarget.id);
                  toast.success(`${deleteStaffTarget.name} deactivated`);
                  setDeleteStaffTarget(null);
                } catch (err: any) {
                  toast.error(err.message || "Failed to deactivate staff member");
                }
              }}
            >
              {deleteStaffMut.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />} Deactivate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showStaffProfile} onOpenChange={setShowStaffProfile}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Staff Profile — {selectedStaff?.name}</DialogTitle></DialogHeader>
          {selectedStaff && (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xl font-bold">
                  {selectedStaff.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-foreground">{selectedStaff.name}</h3>
                  <p className="text-sm text-muted-foreground">{selectedStaff.specialization || selectedStaff.qualification || ""}</p>
                  <Badge variant="outline" className={cn("text-xs", roleColors[selectedStaff.role] || "")}>{selectedStaff.role}</Badge>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Detail label="Employee ID" value={selectedStaff.employee_id} />
                <Detail label="Employment" value={selectedStaff.employment_type || ""} />
                <Detail label="Phone" value={selectedStaff.phone || ""} />
                <Detail label="Email" value={selectedStaff.email || ""} />
                <Detail label="Joining Date" value={isoToDisplay(selectedStaff.joining_date || "") || "—"} />
                <Detail label="Blood Group" value={selectedStaff.blood_group || "—"} />
                <Detail label="Qualification" value={selectedStaff.qualification || "—"} />
                <Detail label="Specialization" value={selectedStaff.specialization || "—"} />
                <Detail label="Aadhar" value={selectedStaff.aadhar_no || "—"} />
                <Detail label="PAN" value={selectedStaff.pan_no || "—"} />
                <Detail label="Bank" value={`${selectedStaff.bank_name || ""} (${selectedStaff.ifsc_code || ""})`} />
                <Detail label="Account" value={selectedStaff.bank_account || "—"} />
                <Detail label="Base Salary" value={`₹${(selectedStaff.base_salary || 0).toLocaleString()}`} />
                {selectedStaff.role === "Doctor" && (
                  <Detail label="OPD Consultation Fee" value={`₹${(selectedStaff.consultation_fee || 0).toLocaleString()}`} />
                )}
                <Detail label="Emergency Contact" value={selectedStaff.emergency_contact || "—"} />
              </div>
              <div><Detail label="Address" value={selectedStaff.address || "—"} /></div>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setShowStaffProfile(false)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Advance Dialog */}
      <Dialog open={showAdvanceDialog} onOpenChange={setShowAdvanceDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Request Salary Advance</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Staff</Label>
              <Select value={advanceForm.staff_id} onValueChange={(v) => setAdvanceForm({ ...advanceForm, staff_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select staff" /></SelectTrigger>
                <SelectContent>{staff.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} ({s.employee_id})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Amount (₹)</Label><Input type="number" value={advanceForm.amount} onChange={(e) => setAdvanceForm({ ...advanceForm, amount: +e.target.value })} /></div>
            <div><Label>Repayment Months</Label><Input type="number" value={advanceForm.repayment_months} onChange={(e) => setAdvanceForm({ ...advanceForm, repayment_months: +e.target.value })} /></div>
            <div><Label>Reason</Label><Textarea value={advanceForm.reason} onChange={(e) => setAdvanceForm({ ...advanceForm, reason: e.target.value })} rows={2} /></div>
            {advanceForm.amount > 0 && advanceForm.repayment_months > 0 && (
              <p className="text-sm text-muted-foreground">Proposed installments (approval required): {Number.isInteger(advanceForm.repayment_months) && advanceForm.repayment_months <= 120 && Number.isFinite(advanceForm.amount) ? advanceSchedule(advanceForm.amount, advanceForm.repayment_months).map(value => `₹${value.toFixed(2)}`).join(" + ") : "Enter valid terms"}</p>
            )}
          </div>
          <DialogFooter><Button onClick={() => { void runAction("request-advance", handleRequestAdvance); }} disabled={!canManage || createAdvanceMut.isPending || busyKeys.includes("request-advance")}>Submit Request</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Leave Dialog */}
      <Dialog open={showLeaveDialog} onOpenChange={setShowLeaveDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Apply Leave</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Staff</Label>
              <Select value={leaveForm.staff_id} onValueChange={(v) => setLeaveForm({ ...leaveForm, staff_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select staff" /></SelectTrigger>
                <SelectContent>{staff.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} ({s.employee_id})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Leave Type</Label>
              <Select value={leaveForm.leave_type} onValueChange={(v) => setLeaveForm({ ...leaveForm, leave_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{leaveTypes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>From</Label><DateInput value={leaveForm.from_date} onChange={(v) => setLeaveForm({ ...leaveForm, from_date: v })} /></div>
              <div><Label>To</Label><DateInput value={leaveForm.to_date} onChange={(v) => setLeaveForm({ ...leaveForm, to_date: v })} /></div>
            </div>
            <div><Label>Reason</Label><Textarea value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} rows={2} /></div>
          </div>
          <DialogFooter><Button onClick={() => { void runAction("request-leave", handleApplyLeave); }} disabled={!canManage || createLeaveMut.isPending || busyKeys.includes("request-leave")}>Submit</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mark Attendance Dialog */}
      <Dialog open={showMarkAttendance} onOpenChange={setShowMarkAttendance}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Calendar className="h-5 w-5 text-primary" /> Mark Daily Attendance — {isoToDisplay(attendanceDate)}</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground -mt-2">Select staff members and mark their attendance.</p>
          <div className="space-y-2 mt-2">
            {staff.filter((s) => s.status === "Active" && !attendance.find((a) => a.staff_id === s.id)).map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-border hover:bg-muted/30 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-bold">
                    {s.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                  </div>
                  <div>
                    <p className="text-sm font-medium">{s.name}</p>
                    <p className="text-[10px] text-muted-foreground">{s.role}</p>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" className="text-xs h-7 text-success border-success/30 hover:bg-success/10" disabled={busyKeys.includes(`attendance-${s.id}`) || !canManage || attendanceDate !== istDateStr()} onClick={() => { void runAction(`attendance-${s.id}`, () => handleMarkPresent(s)); }}>
                    <CheckCircle className="h-3 w-3 mr-1" /> Present
                  </Button>
                  <Button size="sm" variant="outline" className="text-xs h-7 text-warning border-warning/30 hover:bg-warning/10" disabled={busyKeys.includes(`attendance-${s.id}`) || !canManage || attendanceDate !== istDateStr()} onClick={() => { void runAction(`attendance-${s.id}`, () => handleMarkHalfDay(s)); }}>
                    Half Day
                  </Button>
                  <Button size="sm" variant="outline" className="text-xs h-7 text-destructive border-destructive/30 hover:bg-destructive/10" disabled={busyKeys.includes(`attendance-${s.id}`) || !canManage || attendanceDate !== istDateStr()} onClick={() => { void runAction(`attendance-${s.id}`, () => handleMarkAbsent(s)); }}>
                    <XCircle className="h-3 w-3 mr-1" /> Absent
                  </Button>
                </div>
              </div>
            ))}
            {staff.filter((s) => s.status === "Active" && !attendance.find((a) => a.staff_id === s.id)).length === 0 && (
              <div className="text-center py-6 text-muted-foreground text-sm">
                <CheckCircle className="h-8 w-8 mx-auto mb-2 text-success" />
                <p>All staff attendance has been marked for {isoToDisplay(attendanceDate)}!</p>
              </div>
            )}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setShowMarkAttendance(false)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const SCard = ({ label, value, icon, accent }: { label: string; value: string | number; icon: React.ReactNode; accent: string }) => (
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

const Detail = ({ label, value }: { label: string; value: string }) => (
  <div>
    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{label}</p>
    <p className="text-sm text-foreground">{value}</p>
  </div>
);

export default StaffPayroll;
