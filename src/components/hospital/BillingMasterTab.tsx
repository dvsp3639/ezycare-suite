import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IndianRupee, Plus, Search, History, Pencil, Loader2 } from "lucide-react";
import { istDisplayDate, istDisplayDateTime } from "@/lib/datetime";
import {
  billingMasterService, BILLING_ITEM_TYPES, BILLING_UNITS, BILLING_MASTER_CATEGORIES,
  type BillingMasterItem, type BillingMasterInput,
} from "@/modules/billing/master";

const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const label = (v: string) => v.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const today = () => new Date().toISOString().slice(0, 10);

const emptyForm: BillingMasterInput = {
  name: "",
  code: "",
  category: "Other Charges",
  itemType: "SERVICE",
  billingUnit: "PER_SERVICE",
  defaultRate: 0,
  taxRate: 0,
  autoDaily: false,
  isActive: true,
  effectiveFrom: today(),
  effectiveTo: null,
  description: "",
};

/**
 * Hospital Setup → Billing Master.
 *
 * Central tariff for everything a patient can be charged for — inventory items
 * and non-inventory services alike. It never creates charges; operational
 * modules do. Rates are versioned: changing a rate never rewrites past bills.
 */
export function BillingMasterTab() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("active");

  const [editing, setEditing] = useState<BillingMasterItem | null>(null);
  const [form, setForm] = useState<BillingMasterInput>(emptyForm);
  const [open, setOpen] = useState(false);
  const [historyOf, setHistoryOf] = useState<BillingMasterItem | null>(null);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["billing-master"],
    queryFn: () => billingMasterService.list(),
  });

  const { data: history = [], isLoading: historyLoading } = useQuery({
    queryKey: ["billing-master", "history", historyOf?.id],
    enabled: !!historyOf?.id,
    queryFn: () => billingMasterService.history(historyOf!.id),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Name is required");
      if (Number(form.defaultRate) < 0) throw new Error("Rate cannot be negative");
      if (editing) await billingMasterService.update(editing.id, form);
      else await billingMasterService.create(form);
    },
    onSuccess: () => {
      toast.success(editing ? "Tariff updated — existing bills keep their original rate" : "Billable item added");
      qc.invalidateQueries({ queryKey: ["billing-master"] });
      setOpen(false);
    },
    onError: (e: any) => toast.error(e?.message || "Could not save"),
  });

  const toggleActive = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => billingMasterService.setActive(v.id, v.active),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["billing-master"] }),
    onError: (e: any) => toast.error(e?.message || "Could not update status"),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (q && !`${i.name} ${i.code || ""} ${i.category}`.toLowerCase().includes(q)) return false;
      if (typeFilter !== "all" && i.itemType !== typeFilter) return false;
      if (categoryFilter !== "all" && i.category !== categoryFilter) return false;
      if (statusFilter === "active" && !i.isActive) return false;
      if (statusFilter === "inactive" && i.isActive) return false;
      return true;
    });
  }, [items, search, typeFilter, categoryFilter, statusFilter]);

  const startAdd = () => { setEditing(null); setForm({ ...emptyForm, effectiveFrom: today() }); setOpen(true); };
  const startEdit = (i: BillingMasterItem) => {
    setEditing(i);
    setForm({
      name: i.name, code: i.code || "", category: i.category, itemType: i.itemType,
      billingUnit: i.billingUnit, defaultRate: i.defaultRate, taxRate: i.taxRate,
      autoDaily: i.autoDaily, isActive: i.isActive, effectiveFrom: i.effectiveFrom,
      effectiveTo: i.effectiveTo, description: i.description || "",
    });
    setOpen(true);
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3 flex-wrap space-y-0">
        <div>
          <CardTitle className="text-base flex items-center gap-2">
            <IndianRupee className="h-4 w-4 text-primary" /> Billing Master
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Central hospital tariff for services and billable items. Rates here define <strong>how much</strong>; the clinical modules record <strong>what actually happened</strong>. Staff salaries are unrelated to these patient tariffs.
          </p>
        </div>
        <Button onClick={startAdd} className="gap-2"><Plus className="h-4 w-4" /> Add Billable Item / Service</Button>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Search name or code" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[200px]"><SelectValue placeholder="Category" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {BILLING_MASTER_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[170px]"><SelectValue placeholder="Type" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {BILLING_ITEM_TYPES.map((t) => <SelectItem key={t} value={t}>{label(t)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="rounded-lg border border-border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Billing Unit</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Effective</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-8">Loading tariff…</TableCell></TableRow>
              ) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-8">No billable items configured yet.</TableCell></TableRow>
              ) : filtered.map((i) => (
                <TableRow key={i.id}>
                  <TableCell>
                    <p className="font-medium">{i.name}</p>
                    {i.code && <p className="text-[11px] text-muted-foreground">{i.code}</p>}
                  </TableCell>
                  <TableCell className="text-sm">{i.category}</TableCell>
                  <TableCell className="text-sm">{label(i.itemType)}</TableCell>
                  <TableCell className="text-sm">
                    {label(i.billingUnit)}
                    {i.autoDaily && <Badge variant="outline" className="ml-1 text-[10px]">auto/day</Badge>}
                  </TableCell>
                  <TableCell className="text-right font-medium">{money(i.defaultRate)}</TableCell>
                  <TableCell>
                    <Switch checked={i.isActive} onCheckedChange={(v) => toggleActive.mutate({ id: i.id, active: v })} />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {istDisplayDate(i.effectiveFrom)}{i.effectiveTo ? ` → ${istDisplayDate(i.effectiveTo)}` : ""}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => startEdit(i)}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setHistoryOf(i)}><History className="h-3.5 w-3.5" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      {/* Add / edit */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{editing ? "Edit billable item / service" : "Add billable item / service"}</DialogTitle></DialogHeader>
          <div className="grid md:grid-cols-2 gap-3">
            <div className="md:col-span-2"><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Doctor Visit" /></div>
            <div><Label>Code</Label><Input value={form.code || ""} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g. IPD_DOCTOR_VISIT" /></div>
            <div>
              <Label>Category</Label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{BILLING_MASTER_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Type</Label>
              <Select value={form.itemType} onValueChange={(v: any) => setForm({ ...form, itemType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{BILLING_ITEM_TYPES.map((t) => <SelectItem key={t} value={t}>{label(t)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Billing unit</Label>
              <Select value={form.billingUnit} onValueChange={(v: any) => setForm({ ...form, billingUnit: v, autoDaily: v === "PER_DAY" ? form.autoDaily : false })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{BILLING_UNITS.map((u) => <SelectItem key={u} value={u}>{label(u)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Rate (₹)</Label><Input type="number" min={0} value={form.defaultRate} onChange={(e) => setForm({ ...form, defaultRate: Number(e.target.value) })} /></div>
            <div><Label>Tax rate (%)</Label><Input type="number" min={0} value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })} /></div>
            <div><Label>Effective from</Label><Input type="date" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} /></div>
            <div><Label>Effective to (optional)</Label><Input type="date" value={form.effectiveTo || ""} onChange={(e) => setForm({ ...form, effectiveTo: e.target.value || null })} /></div>
            <div className="md:col-span-2"><Label>Description</Label><Textarea rows={2} value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            {form.billingUnit === "PER_DAY" && (
              <div className="md:col-span-2 flex items-start gap-2 rounded-md border border-border p-3">
                <Switch checked={form.autoDaily} onCheckedChange={(v) => setForm({ ...form, autoDaily: v })} id="autoday" />
                <div>
                  <Label htmlFor="autoday">Charge automatically for every day of IPD stay</Label>
                  <p className="text-[11px] text-muted-foreground">Use for bed, nursing, RMO, diet or monitoring. Per-visit or per-session services are charged only when the service is actually recorded.</p>
                </div>
              </div>
            )}
            <div className="md:col-span-2 flex items-center gap-2">
              <Switch checked={form.isActive} onCheckedChange={(v) => setForm({ ...form, isActive: v })} id="act" />
              <Label htmlFor="act">Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rate history */}
      <Dialog open={!!historyOf} onOpenChange={(v) => !v && setHistoryOf(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Rate history — {historyOf?.name}</DialogTitle></DialogHeader>
          {historyLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No rate changes recorded.</p>
          ) : (
            <div className="space-y-2 max-h-[50vh] overflow-y-auto">
              {history.map((h) => (
                <div key={h.id} className="rounded-md border border-border p-2 text-sm">
                  <p className="font-medium">
                    {h.oldRate === null ? `Created at ${money(h.newRate)}` : `${money(h.oldRate)} → ${money(h.newRate)}`}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Effective {istDisplayDate(h.effectiveFrom)} • {istDisplayDateTime(h.createdAt)}
                    {h.changedByName ? ` • ${h.changedByName}` : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">Bills already raised keep the rate that applied at the time of the transaction.</p>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export default BillingMasterTab;
