import { useMemo, useState } from "react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Pencil, Trash2, Search, Package } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useDayCareTreatments } from "@/modules/daycare/hooks";
import { daycareService } from "@/modules/daycare/services";
import { useInventoryItems } from "@/modules/inventory/hooks";
import { ICON_OPTIONS, treatmentIcon } from "@/modules/daycare/treatmentIcons";

type ConsumableRow = { inventoryItemId?: string | null; itemName: string; qty: number; unitPrice: number; chargeSeparately: boolean };

const emptyForm = {
  id: "", name: "", category: "Procedure", duration: "", description: "",
  price: 0, gstPercent: 0, billingPrice: 0, icon: "syringe", isActive: true,
};

const CATEGORIES = [
  "Injection", "Infusion Therapy", "Respiratory", "Wound Care", "Minor Surgery",
  "Procedure", "Dialysis", "Chemotherapy", "Blood Transfusion", "Physiotherapy",
  "Orthopedic", "Investigation", "Observation", "Other",
];

export function DayCareTreatmentsTab() {
  const { toast } = useToast();
  const { roles } = useAuth();
  const hospitalId = roles?.[0]?.hospital_id || "";
  const { data: treatments = [], refetch } = useDayCareTreatments();
  const { data: inventory = [] } = useInventoryItems();

  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [consumables, setConsumables] = useState<ConsumableRow[]>([]);
  const [consumableQuery, setConsumableQuery] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (treatments as any[]).filter((t) => !q || t.name.toLowerCase().includes(q) || (t.category || "").toLowerCase().includes(q));
  }, [treatments, search]);

  const inventoryMatches = useMemo(() => {
    const q = consumableQuery.trim().toLowerCase();
    if (!q) return [];
    return (inventory as any[])
      .filter((i) => i.name?.toLowerCase().includes(q))
      .slice(0, 8);
  }, [inventory, consumableQuery]);

  const openNew = () => {
    setForm({ ...emptyForm });
    setConsumables([]);
    setConsumableQuery("");
    setOpen(true);
  };

  const openEdit = (t: any) => {
    setForm({
      id: t.id,
      name: t.name || "",
      category: t.category || "Other",
      duration: t.duration || "",
      description: t.description || "",
      price: Number(t.price) || 0,
      gstPercent: Number(t.gstPercent) || 0,
      billingPrice: Number(t.billingPrice ?? t.price) || 0,
      icon: t.icon || "syringe",
      isActive: t.isActive !== false,
    });
    setConsumables((t.consumables || []).map((c: any) => ({
      inventoryItemId: c.inventoryItemId, itemName: c.itemName,
      qty: Number(c.qty) || 1, unitPrice: Number(c.unitPrice) || 0,
      chargeSeparately: c.chargeSeparately !== false,
    })));
    setConsumableQuery("");
    setOpen(true);
  };

  const addConsumable = (item?: any) => {
    const name = item?.name || consumableQuery.trim();
    if (!name) return;
    setConsumables((prev) => [...prev, {
      inventoryItemId: item?.id || null,
      itemName: name,
      qty: 1,
      unitPrice: Number(item?.sellingPrice ?? item?.unitPrice ?? 0) || 0,
      chargeSeparately: true,
    }]);
    setConsumableQuery("");
  };

  const save = async () => {
    if (!form.name.trim()) {
      toast({ title: "Treatment name is required", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category,
        duration: form.duration,
        description: form.description,
        price: form.price,
        gst_percent: form.gstPercent,
        billing_price: form.billingPrice || form.price,
        icon: form.icon,
        is_active: form.isActive,
      };
      let id = form.id;
      if (id) {
        await daycareService.updateTreatment(id, payload as any);
      } else {
        const created = await daycareService.createTreatment({ ...payload, hospital_id: hospitalId } as any);
        id = created.id;
      }
      await daycareService.setTreatmentConsumables(id, hospitalId, consumables);
      await refetch();
      setOpen(false);
      toast({ title: form.id ? "Treatment updated" : "Treatment added", description: form.name });
    } catch (e: any) {
      toast({ title: "Could not save treatment", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      await daycareService.deleteTreatment(deleteId);
      await refetch();
      toast({ title: "Treatment deleted" });
    } catch (e: any) {
      toast({ title: "Could not delete", description: e.message, variant: "destructive" });
    } finally {
      setDeleteId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base">Day Care Treatment Master</CardTitle>
          <p className="text-xs text-muted-foreground">Configure treatment name, price, GST, billing price and consumables from inventory.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8 w-56" placeholder="Search treatments…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Button size="sm" onClick={openNew}><Plus className="h-4 w-4 mr-1" />Treatment</Button>
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Treatment</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">GST %</TableHead>
              <TableHead className="text-right">Billing price</TableHead>
              <TableHead>Consumables</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((t: any) => {
              const Icon = treatmentIcon(t.icon, t.name);
              return (
                <TableRow key={t.id} className={t.isActive === false ? "opacity-50" : ""}>
                  <TableCell className="font-medium">
                    <span className="flex items-center gap-2"><Icon className="h-4 w-4 text-primary" />{t.name}</span>
                  </TableCell>
                  <TableCell><Badge variant="outline" className="text-xs">{t.category}</Badge></TableCell>
                  <TableCell className="text-muted-foreground text-sm">{t.duration || "—"}</TableCell>
                  <TableCell className="text-right">₹{Number(t.price || 0).toLocaleString()}</TableCell>
                  <TableCell className="text-right">{Number(t.gstPercent || 0)}%</TableCell>
                  <TableCell className="text-right font-medium">₹{Number(t.billingPrice ?? t.price ?? 0).toLocaleString()}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {(t.consumables?.length || 0) > 0 ? `${t.consumables.length} item(s)` : "—"}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button size="icon" variant="ghost" onClick={() => openEdit(t)}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => setDeleteId(t.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {filtered.length === 0 && (
              <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No treatments configured yet.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{form.id ? "Edit treatment" : "New treatment"}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="md:col-span-2">
              <Label className="text-xs">Treatment name *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Nebulization" />
            </div>
            <div>
              <Label className="text-xs">Category</Label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Icon</Label>
              <Select value={form.icon} onValueChange={(v) => setForm({ ...form, icon: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ICON_OPTIONS.map((key) => {
                    const Icon = treatmentIcon(key);
                    return (
                      <SelectItem key={key} value={key}>
                        <span className="flex items-center gap-2"><Icon className="h-4 w-4" />{key}</span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Duration</Label>
              <Input value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} placeholder="e.g. 20 min" />
            </div>
            <div>
              <Label className="text-xs">Base price (₹)</Label>
              <Input type="number" min={0} value={form.price}
                onChange={(e) => {
                  const price = +e.target.value || 0;
                  setForm((f) => ({ ...f, price, billingPrice: f.billingPrice === f.price ? price : f.billingPrice }));
                }} />
            </div>
            <div>
              <Label className="text-xs">GST / tax (%)</Label>
              <Input type="number" min={0} max={28} value={form.gstPercent} onChange={(e) => setForm({ ...form, gstPercent: +e.target.value || 0 })} />
            </div>
            <div>
              <Label className="text-xs">Billing price (₹)</Label>
              <Input type="number" min={0} value={form.billingPrice} onChange={(e) => setForm({ ...form, billingPrice: +e.target.value || 0 })} />
            </div>
            <div className="md:col-span-2">
              <Label className="text-xs">Description</Label>
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="md:col-span-2 flex items-center gap-2">
              <Switch checked={form.isActive} onCheckedChange={(v) => setForm({ ...form, isActive: v })} />
              <span className="text-sm">Active (available for booking in Day Care)</span>
            </div>
          </div>

          <div className="border-t border-border pt-3 space-y-2">
            <Label className="text-sm flex items-center gap-2"><Package className="h-4 w-4" />Consumables used (from inventory)</Label>
            <div className="relative">
              <Input
                placeholder="Search inventory item…"
                value={consumableQuery}
                onChange={(e) => setConsumableQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addConsumable(inventoryMatches[0]); } }}
              />
              {inventoryMatches.length > 0 && (
                <div className="absolute z-50 mt-1 w-full rounded-md border border-border bg-popover shadow-md max-h-48 overflow-y-auto">
                  {inventoryMatches.map((i: any) => (
                    <button key={i.id} type="button" onClick={() => addConsumable(i)}
                      className="w-full flex justify-between px-3 py-2 text-sm hover:bg-muted text-left">
                      <span>{i.name}</span>
                      <span className="text-muted-foreground">₹{Number(i.sellingPrice ?? i.unitPrice ?? 0).toLocaleString()}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {consumables.map((c, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-4 text-sm truncate">{c.itemName}</span>
                <Input className="col-span-2 h-8" type="number" min={0} step="0.5" value={c.qty}
                  onChange={(e) => setConsumables((p) => p.map((x, i) => i === idx ? { ...x, qty: +e.target.value || 0 } : x))} />
                <Input className="col-span-3 h-8" type="number" min={0} value={c.unitPrice}
                  onChange={(e) => setConsumables((p) => p.map((x, i) => i === idx ? { ...x, unitPrice: +e.target.value || 0 } : x))} />
                <label className="col-span-2 flex items-center gap-1 text-xs text-muted-foreground">
                  <Switch checked={c.chargeSeparately}
                    onCheckedChange={(v) => setConsumables((p) => p.map((x, i) => i === idx ? { ...x, chargeSeparately: v } : x))} />
                  Bill
                </label>
                <Button className="col-span-1" size="icon" variant="ghost" onClick={() => setConsumables((p) => p.filter((_, i) => i !== idx))}>
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              </div>
            ))}
            {consumables.length === 0 && <p className="text-xs text-muted-foreground">No consumables linked. Search above to link inventory items.</p>}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={busy}>Save treatment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this treatment?</AlertDialogTitle>
            <AlertDialogDescription>It will no longer be suggested in Day Care cases. Existing bills are unaffected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

export default DayCareTreatmentsTab;