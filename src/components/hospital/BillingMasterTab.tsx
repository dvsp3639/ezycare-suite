import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { useAuth } from "@/contexts/AuthContext";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IndianRupee, Plus, Search, History, Pencil, Loader2, AlertTriangle, X, Sparkles } from "lucide-react";
import { istDisplayDate, istDisplayDateTime } from "@/lib/datetime";
import {
  billingMasterService, BILLING_ITEM_TYPES, BILLING_UNITS, BILLING_MASTER_CATEGORIES,
  BILLING_FORM_ITEM_TYPES, CATEGORY_DEFAULT_UNIT, suggestBillingUnit, searchMaster,
  findDuplicateByName, generateCode, isCodeTaken, isInForce,
  type BillingMasterItem, type BillingMasterInput, type BillingMasterUsage,
} from "@/modules/billing/master";

const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const label = (v: string) => v.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const unitShort = (v: string) => label(v).replace(/^Per /, "");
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
export function BillingMasterTab({ hospitalId }: { hospitalId?: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("active");

  const [editing, setEditing] = useState<BillingMasterItem | null>(null);
  const [form, setForm] = useState<BillingMasterInput>(emptyForm);
  const [open, setOpen] = useState(false);
  const [historyOf, setHistoryOf] = useState<BillingMasterItem | null>(null);
  const [codeTouched, setCodeTouched] = useState(false);
  const [unitTouched, setUnitTouched] = useState(false);
  const [dupOverride, setDupOverride] = useState(false);

  const { data: items = [], isLoading, isError, error: readError, refetch } = useQuery({
    queryKey: ["billing-master", user?.id, hospitalId],
    queryFn: () => billingMasterService.list({ hospitalId }),
  });

  const { data: usage = [] } = useQuery<BillingMasterUsage[]>({
    queryKey: ["billing-master", "usage"],
    queryFn: () => billingMasterService.usage(),
    staleTime: 60_000,
  });

  const { data: history = [], isLoading: historyLoading } = useQuery({
    queryKey: ["billing-master", "history", historyOf?.id],
    enabled: !!historyOf?.id,
    queryFn: () => historyOf ? billingMasterService.history(historyOf.id) : Promise.resolve([]),
  });

  const usageById = useMemo(() => new Map(usage.map((u) => [u.masterId, u])), [usage]);

  const recent = useMemo(() => {
    return [...usage]
      .filter((u) => u.lastUsedAt)
      .sort((a, b) => ((b.lastUsedAt || "") > (a.lastUsedAt || "") ? 1 : -1))
      .map((u) => items.find((i) => i.id === u.masterId))
      .filter((i): i is BillingMasterItem => !!i && isInForce(i))
      .slice(0, 5);
  }, [usage, items]);

  const frequent = useMemo(() => {
    return [...usage]
      .sort((a, b) => b.useCount - a.useCount)
      .map((u) => items.find((i) => i.id === u.masterId))
      .filter((i): i is BillingMasterItem => !!i && isInForce(i))
      .slice(0, 5);
  }, [usage, items]);

  const duplicate = useMemo(
    () => findDuplicateByName(items, form.name, editing?.id),
    [items, form.name, editing?.id],
  );
  const codeClash = useMemo(
    () => isCodeTaken(items, form.code || "", editing?.id),
    [items, form.code, editing?.id],
  );

  const save = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Service name is required");
      if (Number(form.defaultRate) < 0) throw new Error("Rate cannot be negative");
      if (codeClash) throw new Error("This code is already used by another service");
      if (duplicate && !dupOverride) throw new Error(`Similar service already exists: ${duplicate.name}`);
      const payload: BillingMasterInput = {
        ...form,
        code: (form.code || "").trim() || generateCode(items, form.name, form.category, editing?.id),
      };
      if (editing) await billingMasterService.update(editing.id, payload);
      else await billingMasterService.create(payload, hospitalId);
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

  const resetFlags = () => { setCodeTouched(false); setUnitTouched(false); setDupOverride(false); };

  const startAdd = () => { setEditing(null); setForm({ ...emptyForm, effectiveFrom: today() }); resetFlags(); setOpen(true); };
  const startEdit = (i: BillingMasterItem) => {
    setEditing(i);
    setForm({
      name: i.name, code: i.code || "", category: i.category, itemType: i.itemType,
      billingUnit: i.billingUnit, defaultRate: i.defaultRate, taxRate: i.taxRate,
      autoDaily: i.autoDaily, isActive: i.isActive, effectiveFrom: i.effectiveFrom,
      effectiveTo: i.effectiveTo, description: i.description || "",
    });
    resetFlags();
    setCodeTouched(true);
    setUnitTouched(true);
    setOpen(true);
  };

  /** Pick an existing master record from autocomplete → switch to editing it. */
  const useExisting = (i: BillingMasterItem) => startEdit(i);

  /** Name/category driven defaults (suggestions only — never overwrite user input). */
  const applyNameDefaults = (name: string, category = form.category) => {
    setForm((f) => ({
      ...f,
      name,
      code: codeTouched ? f.code : generateCode(items, name, category, editing?.id),
      billingUnit: unitTouched ? f.billingUnit : suggestBillingUnit(name, category),
    }));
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
        <Button onClick={startAdd} disabled={isError} className="gap-2"><Plus className="h-4 w-4" /> Add Billable Item / Service</Button>
      </CardHeader>

      <CardContent className="space-y-3">
        {isError && <div role="alert" className="text-sm text-destructive">{readError instanceof Error ? readError.message : 'Tariffs could not be loaded'}<Button variant="outline" onClick={() => refetch()}>Retry</Button></div>}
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
                <TableHead className="text-right">Used</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Effective</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={9} className="text-center text-sm text-muted-foreground py-8">Loading tariff…</TableCell></TableRow>
              ) : isError ? (<TableRow><TableCell colSpan={9}>Tariffs unavailable</TableCell></TableRow>) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={9} className="text-center text-sm text-muted-foreground py-8">No billable items configured yet.</TableCell></TableRow>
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
                  <TableCell className="text-right text-xs text-muted-foreground">
                    {usageById.get(i.id)?.useCount ?? 0}
                  </TableCell>
                  <TableCell>
                    <Switch disabled={toggleActive.isPending} checked={i.isActive} onCheckedChange={(v) => toggleActive.mutate({ id: i.id, active: v })} />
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
            <div className="md:col-span-2">
              <Label>Service name *</Label>
              <ServiceNameAutocomplete
                value={form.name}
                items={items}
                recent={recent}
                frequent={frequent}
                onChange={(v) => applyNameDefaults(v)}
                onPick={useExisting}
              />
              {duplicate && (
                <div className="mt-2 flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="font-medium">Similar service already exists: {duplicate.name}</p>
                    <p className="text-muted-foreground">{duplicate.category} • {money(duplicate.defaultRate)} / {unitShort(duplicate.billingUnit)}</p>
                    <div className="flex gap-2 mt-2">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => useExisting(duplicate)}>Use existing</Button>
                      <Button size="sm" variant={dupOverride ? "default" : "ghost"} className="h-7 text-xs" onClick={() => setDupOverride(true)}>
                        {dupOverride ? "Will create anyway" : "Create anyway"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div>
              <Label>Category</Label>
              <Select
                value={form.category}
                onValueChange={(v) =>
                  setForm((f) => ({
                    ...f,
                    category: v,
                    billingUnit: unitTouched ? f.billingUnit : suggestBillingUnit(f.name, v),
                    code: codeTouched ? f.code : generateCode(items, f.name, v, editing?.id),
                  }))
                }
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{BILLING_MASTER_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Billing unit</Label>
              <Select
                value={form.billingUnit}
                onValueChange={(v: any) => { setUnitTouched(true); setForm({ ...form, billingUnit: v, autoDaily: v === "PER_DAY" ? form.autoDaily : false }); }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{BILLING_UNITS.map((u) => <SelectItem key={u} value={u}>{label(u)}</SelectItem>)}</SelectContent>
              </Select>
              {!unitTouched && (
                <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
                  <Sparkles className="h-3 w-3" /> Suggested from {CATEGORY_DEFAULT_UNIT[form.category] ? "category" : "name"} — change if needed
                </p>
              )}
            </div>

            <div>
              <Label>Type</Label>
              <Select value={form.itemType} onValueChange={(v: any) => setForm({ ...form, itemType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BILLING_FORM_ITEM_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  {!BILLING_FORM_ITEM_TYPES.some((t) => t.value === form.itemType) && (
                    <SelectItem value={form.itemType}>{label(form.itemType)}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Code</Label>
              <Input
                value={form.code || ""}
                onChange={(e) => { setCodeTouched(true); setForm({ ...form, code: e.target.value.toUpperCase() }); }}
                placeholder="Auto-generated"
              />
              {codeClash
                ? <p className="text-[11px] text-destructive mt-1">This code is already used by another service.</p>
                : <p className="text-[11px] text-muted-foreground mt-1">Auto-generated from the name; edit only if needed.</p>}
            </div>

            <div><Label>Rate (₹)</Label><Input type="number" min={0} value={form.defaultRate} onChange={(e) => setForm({ ...form, defaultRate: Number(e.target.value) })} /></div>
            <div><Label>Tax rate (%)</Label><Input type="number" min={0} value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })} /></div>
            <div><Label>Effective from</Label><DateInput value={form.effectiveFrom} onChange={(value) => setForm({ ...form, effectiveFrom: value })} /></div>
            <div><Label>Effective to (optional)</Label><DateInput value={form.effectiveTo || ""} onChange={(value) => setForm({ ...form, effectiveTo: value || null })} /></div>
            <div className="md:col-span-2"><Label>Description</Label><Textarea rows={2} value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Optional — e.g. Routine IPD doctor visit" /></div>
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
              <span className="text-[11px] text-muted-foreground">Inactive services stay on historical bills but cannot be billed again.</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending || codeClash}>
              {save.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Save service
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rate history */}
      <Dialog open={!!historyOf} onOpenChange={(v) => !v && setHistoryOf(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Change history — {historyOf?.name}</DialogTitle></DialogHeader>
          {historyLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No changes recorded.</p>
          ) : (
            <div className="space-y-2 max-h-[50vh] overflow-y-auto">
              {history.map((h) => (
                <div key={h.id} className="rounded-md border border-border p-2 text-sm">
                  <p className="font-medium">
                    {h.oldRate === null
                      ? `Created at ${money(h.newRate)}`
                      : h.oldRate === h.newRate
                        ? (h.reason || "Details updated")
                        : `${money(h.oldRate)} → ${money(h.newRate)}`}
                  </p>
                  {h.oldRate !== null && h.oldRate !== h.newRate && h.reason && (
                    <p className="text-[11px] text-muted-foreground">{h.reason}</p>
                  )}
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

/** Autocomplete over the hospital's own Billing Master — never invents services. */
function ServiceNameAutocomplete({
  value, items, recent, frequent, onChange, onPick,
}: {
  value: string;
  items: BillingMasterItem[];
  recent: BillingMasterItem[];
  frequent: BillingMasterItem[];
  onChange: (v: string) => void;
  onPick: (i: BillingMasterItem) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const matches = useMemo(() => searchMaster(items, value), [items, value]);
  const showEmptyState = focused && !value.trim();
  const list = showEmptyState ? [...recent, ...frequent.filter((f) => !recent.some((r) => r.id === f.id))] : matches;

  useEffect(() => setActive(0), [value, focused]);

  const openList = focused && (list.length > 0 || !!value.trim());

  return (
    <div className="relative" ref={boxRef}>
      <div className="relative">
        <Input
          value={value}
          placeholder="Search or create service…"
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onKeyDown={(e) => {
            if (!openList) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter" && list[active]) { e.preventDefault(); onPick(list[active]); }
            else if (e.key === "Escape") setFocused(false);
          }}
        />
        {!!value && (
          <button
            type="button"
            aria-label="Clear service name"
            className="absolute right-2 top-2.5 text-muted-foreground hover:text-foreground"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange("")}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {openList && (
        <div className="absolute z-50 mt-1 w-full rounded-md border border-border bg-popover shadow-lg max-h-72 overflow-y-auto">
          {showEmptyState && recent.length > 0 && (
            <p className="px-3 pt-2 pb-1 text-[11px] uppercase tracking-wide text-muted-foreground">Recently used</p>
          )}
          {list.length === 0 ? (
            <div className="p-3 text-sm">
              <p className="text-muted-foreground">No matching service found</p>
              <p className="text-primary mt-1">+ Create new service “{value.trim()}”</p>
            </div>
          ) : (
            list.map((i, idx) => (
              <button
                key={i.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick(i)}
                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-3 ${idx === active ? "bg-accent" : "hover:bg-accent/60"}`}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium truncate">
                    {i.name}
                    {!isInForce(i) && <Badge variant="outline" className="ml-2 text-[10px]">inactive</Badge>}
                  </span>
                  <span className="block text-[11px] text-muted-foreground truncate">{i.category}{i.code ? ` • ${i.code}` : ""}</span>
                </span>
                <span className="text-xs whitespace-nowrap">{money(i.defaultRate)} / {unitShort(i.billingUnit)}</span>
              </button>
            ))
          )}
          {showEmptyState && frequent.length > 0 && recent.length > 0 && (
            <p className="px-3 py-1 text-[11px] uppercase tracking-wide text-muted-foreground border-t border-border">Frequently used included above</p>
          )}
        </div>
      )}
    </div>
  );
}

export default BillingMasterTab;
