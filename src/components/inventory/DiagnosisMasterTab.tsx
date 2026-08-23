import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Pencil, Trash2, Search, Stethoscope } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";

interface Row {
  id: string;
  hospital_id: string | null;
  specialty: string;
  name: string;
  icd_code: string | null;
  icon: string;
  sort_order: number;
  is_active: boolean;
}

const emptyForm = { id: "", specialty: "", name: "", icd_code: "", icon: "🩺", sort_order: 100, is_active: true };

export function DiagnosisMasterTab() {
  const { toast } = useToast();
  const { roles, isSuperAdmin, isHospitalAdmin } = useAuth();
  const hospitalId = roles?.[0]?.hospital_id || "";
  const canEdit = isSuperAdmin || isHospitalAdmin;

  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data, error } = await supabase
      .from("diagnosis_master" as any)
      .select("id,hospital_id,specialty,name,icd_code,icon,sort_order,is_active")
      .order("specialty")
      .order("sort_order");
    if (error) {
      toast({ title: "Failed to load diagnoses", description: error.message, variant: "destructive" });
      return;
    }
    setRows((data as unknown as Row[]) || []);
  };

  useEffect(() => { load(); }, []);

  const specialties = useMemo(
    () => Array.from(new Set(rows.map((r) => r.specialty))).sort(),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => !q || r.name.toLowerCase().includes(q) || r.specialty.toLowerCase().includes(q));
  }, [rows, search]);

  const openNew = () => { setForm({ ...emptyForm }); setOpen(true); };
  const openEdit = (r: Row) => {
    setForm({
      id: r.id, specialty: r.specialty, name: r.name, icd_code: r.icd_code || "",
      icon: r.icon || "🩺", sort_order: r.sort_order, is_active: r.is_active,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.name.trim() || !form.specialty.trim()) {
      toast({ title: "Specialty and diagnosis name are required", variant: "destructive" });
      return;
    }
    setBusy(true);
    const payload = {
      specialty: form.specialty.trim(),
      name: form.name.trim(),
      icd_code: form.icd_code.trim() || null,
      icon: form.icon || "🩺",
      sort_order: Number(form.sort_order) || 100,
      is_active: form.is_active,
    };
    const { error } = form.id
      ? await supabase.from("diagnosis_master" as any).update(payload).eq("id", form.id)
      : await supabase.from("diagnosis_master" as any).insert({ ...payload, hospital_id: hospitalId || null } as any);
    setBusy(false);
    if (error) {
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: form.id ? "Diagnosis updated" : "Diagnosis added" });
    setOpen(false);
    load();
  };

  const remove = async () => {
    if (!deleteId) return;
    const { error } = await supabase.from("diagnosis_master" as any).delete().eq("id", deleteId);
    setDeleteId(null);
    if (error) {
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Diagnosis removed" });
    load();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <Stethoscope className="h-4 w-4" /> Diagnosis Master
          <Badge variant="outline" className="ml-1 text-[10px]">{rows.length} entries</Badge>
        </CardTitle>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="h-9 w-52 pl-8 text-sm" />
          </div>
          {canEdit && <Button size="sm" onClick={openNew}><Plus className="mr-1 h-4 w-4" /> Add Diagnosis</Button>}
        </div>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-xs text-muted-foreground">
          Suggestions shown to doctors during consultation are driven by these entries, grouped by specialty.
          Shared defaults apply to every hospital; entries you add here are specific to your hospital.
        </p>
        <div className="max-h-[560px] overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10"></TableHead>
                <TableHead>Diagnosis</TableHead>
                <TableHead>Specialty</TableHead>
                <TableHead>ICD</TableHead>
                <TableHead>Scope</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-lg">{r.icon}</TableCell>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="text-muted-foreground">{r.specialty}</TableCell>
                  <TableCell className="text-muted-foreground">{r.icd_code || "—"}</TableCell>
                  <TableCell>
                    <Badge variant={r.hospital_id ? "secondary" : "outline"} className="text-[10px]">
                      {r.hospital_id ? "Hospital" : "Shared"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.is_active ? "default" : "outline"} className="text-[10px]">
                      {r.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {canEdit && (r.hospital_id || isSuperAdmin) ? (
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEdit(r)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setDeleteId(r.id)}>
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    No diagnoses found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{form.id ? "Edit Diagnosis" : "Add Diagnosis"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Specialty *</Label>
              <Input
                list="diagnosis-specialties"
                value={form.specialty}
                onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                placeholder="e.g., Cardiology"
              />
              <datalist id="diagnosis-specialties">
                {specialties.map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Diagnosis Name *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g., Atrial Fibrillation" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">ICD Code</Label>
                <Input value={form.icd_code} onChange={(e) => setForm({ ...form, icd_code: e.target.value })} placeholder="I48" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Icon</Label>
                <Input value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} placeholder="🩺" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Sort</Label>
                <Input
                  type="number"
                  value={form.sort_order}
                  onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <Label className="text-xs">Active</Label>
              <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this diagnosis?</AlertDialogTitle>
            <AlertDialogDescription>
              It will no longer appear as a suggestion. Diagnoses already recorded in consultations are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
