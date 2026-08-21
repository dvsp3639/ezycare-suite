import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Building2, Loader2, Pencil, Plus, Power, Search } from "lucide-react";
import { toast } from "sonner";
import { useSaveSupplier, useSetSupplierStatus, useSuppliers } from "@/modules/payables/hooks";
import type { Supplier } from "@/modules/payables/types";

const EMPTY: Partial<Supplier> & { name: string } = {
  name: "", contactPerson: "", mobile: "", gstNo: "", address: "", paymentTerms: "Credit", creditDays: 30, status: "Active",
};

export function SuppliersTab() {
  const { data: suppliers = [], isLoading } = useSuppliers(true);
  const save = useSaveSupplier();
  const setStatus = useSetSupplierStatus();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<Supplier> & { name: string }>(EMPTY);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return suppliers;
    return suppliers.filter((s) =>
      s.name.toLowerCase().includes(t) ||
      (s.mobile || "").includes(t) ||
      (s.gstNo || "").toLowerCase().includes(t) ||
      (s.contactPerson || "").toLowerCase().includes(t));
  }, [suppliers, q]);

  async function submit() {
    if (!form.name.trim()) { toast.error("Supplier name is required"); return; }
    const dup = suppliers.find((s) => s.name.trim().toLowerCase() === form.name.trim().toLowerCase() && s.id !== form.id);
    if (dup) { toast.error("A supplier with this name already exists"); return; }
    try {
      await save.mutateAsync(form);
      toast.success(form.id ? "Supplier updated" : "Supplier created");
      setOpen(false);
      setForm(EMPTY);
    } catch (e: any) {
      toast.error(e.message || "Could not save supplier");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px] max-w-md relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search supplier, mobile or GSTIN…" className="pl-9 h-9" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Button size="sm" onClick={() => { setForm(EMPTY); setOpen(true); }}>
          <Plus className="h-4 w-4 mr-1" /> New Supplier
        </Button>
      </div>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Supplier</TableHead>
                <TableHead>Contact Person</TableHead>
                <TableHead>Mobile</TableHead>
                <TableHead>GSTIN</TableHead>
                <TableHead>Terms</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={7} className="text-center py-8"><Loader2 className="h-4 w-4 animate-spin inline" /></TableCell></TableRow>}
              {!isLoading && filtered.length === 0 && (
                <TableRow><TableCell colSpan={7} className="text-center py-12 text-muted-foreground">No suppliers yet.</TableCell></TableRow>
              )}
              {filtered.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-muted-foreground" />{s.name}</div>
                    {s.address && <p className="text-[10px] text-muted-foreground">{s.address}</p>}
                  </TableCell>
                  <TableCell className="text-sm">{s.contactPerson || "—"}</TableCell>
                  <TableCell className="text-sm">{s.mobile || s.contact || "—"}</TableCell>
                  <TableCell className="text-xs">{s.gstNo || "—"}</TableCell>
                  <TableCell className="text-xs">{s.paymentTerms} · {s.creditDays} days</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={s.status === "Active" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}>{s.status}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" title="Edit" onClick={() => { setForm(s); setOpen(true); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" title={s.status === "Active" ? "Deactivate" : "Activate"}
                        onClick={() => setStatus.mutate({ id: s.id, status: s.status === "Active" ? "Inactive" : "Active" })}>
                        <Power className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{form.id ? "Edit Supplier" : "New Supplier"}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1 md:col-span-2">
              <Label className="text-[10px] text-muted-foreground">Supplier / Agency Name *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sri Sai Medical Distributors" />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">Contact Person</Label>
              <Input value={form.contactPerson || ""} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">Mobile</Label>
              <Input value={form.mobile || ""} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">GSTIN</Label>
              <Input value={form.gstNo || ""} onChange={(e) => setForm({ ...form, gstNo: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">Payment Terms</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={form.paymentTerms || "Credit"} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}>
                <option value="Credit">Credit</option>
                <option value="Advance">Advance</option>
                <option value="Cash on Delivery">Cash on Delivery</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">Credit Days</Label>
              <Input type="number" min={0} value={form.creditDays ?? 30} onChange={(e) => setForm({ ...form, creditDays: Number(e.target.value) || 0 })} />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">Status</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={form.status || "Active"} onChange={(e) => setForm({ ...form, status: e.target.value as Supplier["status"] })}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label className="text-[10px] text-muted-foreground">Address</Label>
              <Input value={form.address || ""} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} disabled={save.isPending}>
              {save.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Save supplier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
