import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Pencil, UserX, UserCheck, Loader2, Users, Search, KeyRound, AlertTriangle, RefreshCw } from "lucide-react";
import { modules } from "@/data/modules";
import { ASSIGNABLE_MODULE_IDS, MANAGEABLE_ROLES, MIN_PASSWORD_LENGTH } from "@/modules/users/access";

const ROLES = MANAGEABLE_ROLES;
const ASSIGNABLE = modules.filter((m) => (ASSIGNABLE_MODULE_IDS as readonly string[]).includes(m.id));

const ROLE_COLORS: Record<string, string> = {
  doctor: "bg-primary/10 text-primary border-primary/20",
  nurse: "bg-info/10 text-info border-info/20",
  lab_technician: "bg-warning/10 text-warning border-warning/20",
  pharmacist: "bg-success/10 text-success border-success/20",
  receptionist: "bg-accent text-accent-foreground border-accent",
  staff: "bg-muted text-muted-foreground border-border",
};

interface StaffUser {
  id: string; // active: membership id; deactivated: revocation id
  user_id: string;
  role: string;
  hospital_id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  status: "active" | "deactivated";
  module_ids: string[];
  deactivated_at: string | null;
}

interface FormData { full_name: string; phone: string; role: string; modules: string[] }

const formatDate = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

export default function UsersRoles() {
  const { session, roles } = useAuth();
  const adminHospitalIds = useMemo(
    () => [...new Set((roles || []).filter((r) => r.role === "hospital_admin" && r.hospital_id).map((r) => r.hospital_id as string))],
    [roles],
  );
  const canManageHospitalUsers = adminHospitalIds.length > 0;
  const [hospitalId, setHospitalId] = useState<string>("");
  useEffect(() => { if (!hospitalId && adminHospitalIds.length > 0) setHospitalId(adminHospitalIds[0]); }, [adminHospitalIds, hospitalId]);

  const { toast } = useToast();
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<StaffUser | null>(null);
  const [form, setForm] = useState<FormData>({ full_name: "", phone: "", role: "", modules: [] });
  const [deactivating, setDeactivating] = useState<StaffUser | null>(null);
  const [reason, setReason] = useState("");
  const [reactivating, setReactivating] = useState<StaffUser | null>(null);
  const [resetPwUser, setResetPwUser] = useState<StaffUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [filterRole, setFilterRole] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<"active" | "deactivated" | "all">("active");
  const [search, setSearch] = useState("");

  const apiCall = useCallback(async (path: string, method: string, body?: unknown) => {
    const sep = path.includes("?") ? "&" : "?";
    const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-api/${path}${sep}hospital_id=${encodeURIComponent(hospitalId)}`;
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!res.ok) throw new Error(data?.error || `The request failed (${res.status}). Nothing was changed.`);
    return data;
  }, [session, hospitalId]);

  const fetchUsers = useCallback(async () => {
    if (!hospitalId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiCall("hospital-users", "GET");
      setUsers(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setLoadError(err.message); // keep the last confirmed list on screen
    } finally {
      setLoading(false);
    }
  }, [apiCall, hospitalId]);

  useEffect(() => {
    if (session && canManageHospitalUsers && hospitalId) fetchUsers();
    else if (!canManageHospitalUsers) setLoading(false);
  }, [session, canManageHospitalUsers, hospitalId, fetchUsers]);

  /** Runs one confirmed write; success is shown only after the server confirms it. */
  const runWrite = async (fn: () => Promise<any>, success: (data: any) => void) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      const data = await fn();
      success(data);
      await fetchUsers();
    } catch (err: any) {
      toast({ title: "Not saved", description: err.message, variant: "destructive" });
      await fetchUsers();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const openEdit = (user: StaffUser) => {
    setEditingUser(user);
    setForm({ full_name: user.full_name || "", phone: user.phone || "", role: user.role, modules: [...(user.module_ids || [])] });
    setDialogOpen(true);
  };

  const handleSave = () => {
    if (!editingUser) return;
    if (form.modules.length === 0) { toast({ title: "Select at least one module", variant: "destructive" }); return; }
    void runWrite(
      () => apiCall(`hospital-users/${editingUser.id}`, "PUT", {
        expected_role: editingUser.role, role: form.role, full_name: form.full_name, phone: form.phone, module_permissions: form.modules,
      }),
      () => { toast({ title: "Saved", description: "User access updated." }); setDialogOpen(false); },
    );
  };

  const handleDeactivate = () => {
    if (!deactivating) return;
    void runWrite(
      () => apiCall(`hospital-users/${deactivating.id}`, "DELETE", { reason }),
      (data) => {
        setDeactivating(null);
        setReason("");
        if (data?.remaining_memberships === 0 && !data?.login_blocked) {
          toast({ title: "Access removed, sign-in not blocked", description: "Hospital access was removed, but blocking the login could not be confirmed. They cannot see hospital data; contact support to block sign-in.", variant: "destructive" });
        } else {
          toast({ title: "Deactivated", description: "Hospital access removed. Their records and history are kept." });
        }
      },
    );
  };

  const handleReactivate = () => {
    if (!reactivating) return;
    void runWrite(
      () => apiCall(`hospital-users/${reactivating.id}/reactivate`, "POST", {}),
      (data) => {
        setReactivating(null);
        toast(data?.login_unblocked === false
          ? { title: "Access restored, sign-in still blocked", description: "Contact support to unblock their login.", variant: "destructive" }
          : { title: "Reactivated", description: "Hospital access restored with their previous modules." });
      },
    );
  };

  const handleResetPassword = () => {
    if (!resetPwUser || newPassword.length < MIN_PASSWORD_LENGTH) return;
    void runWrite(
      () => apiCall(`hospital-users/${resetPwUser.id}`, "PATCH", { password: newPassword }),
      () => { toast({ title: "Password changed" }); setResetPwUser(null); setNewPassword(""); },
    );
  };

  const filteredUsers = users.filter((u) => {
    if (filterStatus !== "all" && u.status !== filterStatus) return false;
    if (filterRole !== "all" && u.role !== filterRole) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return !!(u.full_name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q) || u.phone?.toLowerCase().includes(q));
  });
  const activeUsers = users.filter((u) => u.status === "active");
  const getRoleLabel = (role: string) => ROLES.find((r) => r.value === role)?.label || role;

  if (!canManageHospitalUsers) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-foreground">Users & Roles</h1>
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          This account isn't a hospital administrator, so it can't manage hospital users here.
          Super Admins manage hospital administrators from the <a href="/super-admin" className="text-primary underline">Master Console</a>.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Users & Roles</h1>
          <p className="text-sm text-muted-foreground">Manage staff logins, roles and module access. New logins are created from Staff & Payroll.</p>
        </div>
        {adminHospitalIds.length > 1 && (
          <Select value={hospitalId} onValueChange={(v) => { setUsers([]); setHospitalId(v); }}>
            <SelectTrigger className="w-full sm:w-[260px]" aria-label="Hospital"><SelectValue placeholder="Select hospital" /></SelectTrigger>
            <SelectContent>{adminHospitalIds.map((h) => <SelectItem key={h} value={h}>Hospital {h.slice(0, 8)}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </div>

      {loadError && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2 text-destructive"><AlertTriangle className="h-4 w-4" />Couldn't load users: {loadError}{users.length > 0 ? " Showing the last loaded list." : ""}</span>
          <Button size="sm" variant="outline" onClick={() => fetchUsers()}><RefreshCw className="mr-2 h-4 w-4" />Retry</Button>
        </div>
      )}

      <Card>
        <CardContent className="pt-4 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search by name, email or phone..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
            </div>
            <Select value={filterRole} onValueChange={setFilterRole}>
              <SelectTrigger className="w-full sm:w-[170px]" aria-label="Filter by role"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                {ROLES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={(v) => setFilterStatus(v as any)}>
              <SelectTrigger className="w-full sm:w-[150px]" aria-label="Filter by status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="deactivated">Deactivated</SelectItem>
                <SelectItem value="all">All</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {ROLES.map((r) => (
          <Card key={r.value} className="cursor-pointer transition-shadow hover:shadow-md" onClick={() => setFilterRole(filterRole === r.value ? "all" : r.value)}>
            <CardContent className="pt-4 pb-4 text-center">
              <p className="text-2xl font-bold text-foreground">{activeUsers.filter((u) => u.role === r.value).length}</p>
              <p className="text-xs text-muted-foreground">Active {r.value === "staff" ? "Staff" : `${r.label}s`}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Users className="h-5 w-5" />Staff Members ({filteredUsers.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {loading && users.length === 0 ? (
            <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              <Users className="mx-auto mb-3 h-12 w-12 opacity-30" />
              <p>{loadError ? "No users could be loaded" : "No staff members match these filters"}</p>
              <p className="mt-1 text-xs">Create staff with login access from the Staff & Payroll module</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((user) => (
                    <TableRow key={`${user.status}-${user.id}`}>
                      <TableCell className="font-medium">{user.full_name || "—"}</TableCell>
                      <TableCell>{user.email || "—"}</TableCell>
                      <TableCell>{user.phone || "—"}</TableCell>
                      <TableCell><Badge variant="outline" className={ROLE_COLORS[user.role] || ""}>{getRoleLabel(user.role)}</Badge></TableCell>
                      <TableCell>
                        {user.status === "active"
                          ? <Badge variant="outline" className="border-success/20 bg-success/10 text-success">Active</Badge>
                          : <Badge variant="outline" className="border-destructive/20 bg-destructive/10 text-destructive">Deactivated {formatDate(user.deactivated_at)}</Badge>}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {user.status === "active" ? (
                            <>
                              <Button variant="ghost" size="icon" aria-label={`Edit ${user.full_name || user.email}`} disabled={saving} onClick={() => openEdit(user)}><Pencil className="h-4 w-4" /></Button>
                              <Button variant="ghost" size="icon" aria-label={`Reset password for ${user.full_name || user.email}`} disabled={saving} onClick={() => { setResetPwUser(user); setNewPassword(""); }}><KeyRound className="h-4 w-4 text-warning" /></Button>
                              <Button variant="ghost" size="icon" aria-label={`Deactivate ${user.full_name || user.email}`} disabled={saving} onClick={() => { setDeactivating(user); setReason(""); }}><UserX className="h-4 w-4 text-destructive" /></Button>
                            </>
                          ) : (
                            <Button variant="ghost" size="sm" aria-label={`Reactivate ${user.full_name || user.email}`} disabled={saving} onClick={() => setReactivating(user)}><UserCheck className="mr-1 h-4 w-4 text-success" />Reactivate</Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={(o) => !saving && setDialogOpen(o)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit User</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2"><Label htmlFor="ur-name">Full Name</Label><Input id="ur-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
            <div className="space-y-2"><Label>Email</Label><Input type="email" value={editingUser?.email || ""} disabled /></div>
            <div className="space-y-2"><Label htmlFor="ur-phone">Phone</Label><Input id="ur-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                <SelectTrigger aria-label="Role"><SelectValue placeholder="Select role" /></SelectTrigger>
                <SelectContent>{ROLES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Module Access</Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ASSIGNABLE.map((mod) => (
                  <label key={mod.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2 text-xs">
                    <Checkbox checked={form.modules.includes(mod.id)}
                      onCheckedChange={(c) => setForm((f) => ({ ...f, modules: c ? [...f.modules, mod.id] : f.modules.filter((m) => m !== mod.id) }))} />
                    {mod.title}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deactivating} onOpenChange={(o) => !o && !saving && setDeactivating(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deactivate user</DialogTitle>
            <DialogDescription>
              <strong>{deactivating?.full_name || deactivating?.email}</strong> will lose access to this hospital immediately. Their login, patient records, bills and history are kept, and you can reactivate them later.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="ur-reason">Reason</Label>
            <Textarea id="ur-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Left the hospital" />
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setDeactivating(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDeactivate} disabled={saving || reason.trim().length < 3}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Deactivate</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reactivating} onOpenChange={(o) => !o && !saving && setReactivating(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reactivate user</DialogTitle>
            <DialogDescription>Restore <strong>{reactivating?.full_name || reactivating?.email}</strong> as {reactivating ? getRoleLabel(reactivating.role) : ""} with their previous module access?</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setReactivating(null)}>Cancel</Button>
            <Button onClick={handleReactivate} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Reactivate</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resetPwUser} onOpenChange={(o) => !o && !saving && setResetPwUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Password</DialogTitle>
            <DialogDescription>Set a new password for <strong>{resetPwUser?.full_name || resetPwUser?.email}</strong>.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="ur-pw">New Password</Label>
            <Input id="ur-pw" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={`Minimum ${MIN_PASSWORD_LENGTH} characters`} />
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setResetPwUser(null)}>Cancel</Button>
            <Button onClick={handleResetPassword} disabled={saving || newPassword.length < MIN_PASSWORD_LENGTH}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Reset Password</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
