import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Pill, Plus, Trash2, Send, Ban, RefreshCw, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { istDisplayDateTime } from "@/lib/datetime";
import { RxMedicineInput } from "@/components/clinic/RxMedicineInput";
import { prescriptionOrderService, estimateQuantity, type PrescriptionOrder } from "@/modules/pharmacy/prescriptionOrders";
import type { Medicine } from "@/modules/pharmacy/types";

const ROUTES = ["Oral", "IV", "IM", "SC", "Topical", "Inhalation", "Rectal", "Ophthalmic", "Nasal"];
const FREQUENCIES = ["OD", "BD", "TDS", "QID", "HS", "SOS", "STAT", "Q6H", "Q8H", "Q12H"];
const FREQ_PER_DAY: Record<string, number> = { OD: 1, BD: 2, TDS: 3, QID: 4, HS: 1, "Q6H": 4, "Q8H": 3, "Q12H": 2 };
const QUICK_QTY = [5, 10, 15, 20, 30];

interface DraftItem {
  medicineId: string | null;
  medicineName: string;
  stock: number;
  unit: string;
  dosage: string;
  route: string;
  frequency: string;
  duration: string;
  instructions: string;
  quantity: number;
}

const emptyDraft = (): DraftItem => ({
  medicineId: null, medicineName: "", stock: 0, unit: "",
  dosage: "", route: "Oral", frequency: "OD", duration: "3 days", instructions: "", quantity: 3,
});

function suggestQty(frequency: string, duration: string) {
  const perDay = FREQ_PER_DAY[frequency] ?? 1;
  const days = parseInt(String(duration || "").replace(/[^0-9]/g, ""), 10);
  if (!days || Number.isNaN(days)) return estimateQuantity(frequency, duration);
  return Math.max(1, Math.min(perDay * days, 500));
}

interface DialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  admissionId: string;
  patientLabel: string;
  wardBed: string;
  doctorName: string;
  onSaved: () => void;
}

/** Ward-side medication ordering: search inventory, build a multi-medicine order, send to Pharmacy. */
export function IpdMedicationOrderDialog({ open, onOpenChange, admissionId, patientLabel, wardBed, doctorName, onSaved }: DialogProps) {
  const [draft, setDraft] = useState<DraftItem>(emptyDraft());
  const [items, setItems] = useState<DraftItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) { setDraft(emptyDraft()); setItems([]); }
  }, [open]);

  const pickMedicine = (m: Medicine) => {
    setDraft((d) => ({
      ...d,
      medicineId: m.id,
      medicineName: m.strength ? `${m.name} ${m.strength}` : m.name,
      stock: Number(m.stock) || 0,
      unit: m.unit || "",
    }));
  };

  const addToOrder = () => {
    if (!draft.medicineId || !draft.medicineName.trim()) { toast.error("Select a medicine from inventory"); return; }
    if (draft.quantity <= 0) { toast.error("Quantity must be at least 1"); return; }
    if (items.some((i) => i.medicineId === draft.medicineId)) { toast.error("Medicine already added to this order"); return; }
    setItems((prev) => [...prev, draft]);
    setDraft(emptyDraft());
  };

  const send = async () => {
    if (items.length === 0) { toast.error("Add at least one medicine"); return; }
    setSaving(true);
    try {
      await prescriptionOrderService.createIpdOrder(admissionId, items);
      toast.success(`Medication order sent to Pharmacy (${items.length} medicine${items.length > 1 ? "s" : ""})`);
      onSaved();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e.message || "Failed to send order");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base flex items-center gap-2">
            <Pill className="h-4 w-4 text-primary" /> New Medication Order
          </DialogTitle>
        </DialogHeader>

        <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
          <span className="font-medium text-foreground">{patientLabel}</span>
          <span>· {wardBed || "—"}</span>
          <span>· Dr. {doctorName || "—"}</span>
          <span>· {istDisplayDateTime(new Date().toISOString())}</span>
        </div>

        <div className="space-y-3 rounded-lg border border-border p-3">
          <div>
            <Label className="text-xs">Medicine (from pharmacy inventory)</Label>
            <RxMedicineInput
              value={draft.medicineName}
              onChange={(name) => setDraft((d) => ({ ...d, medicineName: name, medicineId: name ? d.medicineId : null }))}
              onPick={pickMedicine}
              placeholder="Search medicine by name or generic…"
            />
            {draft.medicineId && (
              <p className="text-[11px] text-muted-foreground mt-1">
                Available stock: <span className="font-medium text-foreground">{draft.stock} {draft.unit}</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <Label className="text-xs">Dosage</Label>
              <Input value={draft.dosage} onChange={(e) => setDraft({ ...draft, dosage: e.target.value })} placeholder="1 tab" className="text-sm" />
            </div>
            <div>
              <Label className="text-xs">Route</Label>
              <Select value={draft.route} onValueChange={(v) => setDraft({ ...draft, route: v })}>
                <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{ROUTES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Frequency</Label>
              <Select
                value={draft.frequency}
                onValueChange={(v) => setDraft((d) => ({ ...d, frequency: v, quantity: suggestQty(v, d.duration) }))}
              >
                <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{FREQUENCIES.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Duration</Label>
              <Input
                value={draft.duration}
                onChange={(e) => setDraft((d) => ({ ...d, duration: e.target.value, quantity: suggestQty(d.frequency, e.target.value) }))}
                placeholder="3 days"
                className="text-sm"
              />
            </div>
          </div>

          <div>
            <Label className="text-xs">Quantity to issue</Label>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <Input
                type="number"
                min={1}
                value={draft.quantity}
                onChange={(e) => setDraft({ ...draft, quantity: Math.max(1, parseInt(e.target.value || "1", 10)) })}
                className="w-24 text-sm"
              />
              {QUICK_QTY.map((q) => (
                <Button key={q} type="button" size="sm" variant={draft.quantity === q ? "default" : "outline"} onClick={() => setDraft({ ...draft, quantity: q })}>
                  {q}
                </Button>
              ))}
              {draft.medicineId && draft.quantity > draft.stock && (
                <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600 bg-amber-500/10">
                  Exceeds current stock ({draft.stock}) — pharmacy may dispense partially
                </Badge>
              )}
            </div>
          </div>

          <div>
            <Label className="text-xs">Instructions (optional)</Label>
            <Textarea value={draft.instructions} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })} rows={2} placeholder="e.g. After food" className="text-sm" />
          </div>

          <Button type="button" size="sm" variant="secondary" onClick={addToOrder}>
            <Plus className="h-3.5 w-3.5 mr-1" /> Add to order
          </Button>
        </div>

        {items.length > 0 && (
          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead>Medicine</TableHead>
                  <TableHead>Dosage</TableHead>
                  <TableHead>Route</TableHead>
                  <TableHead>Freq</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((i, idx) => (
                  <TableRow key={`${i.medicineId}-${idx}`}>
                    <TableCell className="text-xs font-medium">
                      {i.medicineName}
                      {i.instructions ? <span className="block text-[10px] text-muted-foreground">{i.instructions}</span> : null}
                    </TableCell>
                    <TableCell className="text-xs">{i.dosage || "—"}</TableCell>
                    <TableCell className="text-xs">{i.route}</TableCell>
                    <TableCell className="text-xs">{i.frequency}</TableCell>
                    <TableCell className="text-xs">{i.duration || "—"}</TableCell>
                    <TableCell className="text-xs text-right">{i.quantity}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setItems((p) => p.filter((_, x) => x !== idx))}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <p className="text-[11px] text-muted-foreground">
          No stock is deducted and no bill is created here. Pharmacy deducts stock only when the medicines are actually dispensed.
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={send} disabled={saving || items.length === 0}>
            <Send className="h-3.5 w-3.5 mr-1" /> Send to Pharmacy ({items.length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const statusStyles: Record<string, string> = {
  Pending: "bg-warning/10 text-warning border-warning/30",
  Accepted: "bg-info/10 text-info border-info/30",
  "Partially Dispensed": "bg-primary/10 text-primary border-primary/30",
  Dispensed: "bg-success/10 text-success border-success/30",
  Completed: "bg-success/10 text-success border-success/30",
  Cancelled: "bg-destructive/10 text-destructive border-destructive/30",
};

interface CardProps {
  admissionId: string;
  refreshToken?: number;
  onChanged?: () => void;
}

/** Chronological medication order history for an admission, with ward-side cancellation. */
export function IpdMedicationOrdersCard({ admissionId, refreshToken, onChanged }: CardProps) {
  const [orders, setOrders] = useState<PrescriptionOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<PrescriptionOrder | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!admissionId) return;
    setLoading(true);
    try { setOrders(await prescriptionOrderService.listForAdmission(admissionId)); }
    catch { toast.error("Medication orders could not be refreshed. Existing orders are preserved."); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 15000);
    window.addEventListener("focus", load);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", load); };
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [admissionId, refreshToken]);

  const confirmCancel = async () => {
    if (!cancelTarget || !reason.trim()) return;
    setBusy(true);
    try {
      await prescriptionOrderService.cancelIpdOrder(cancelTarget.id, reason.trim());
      toast.success("Medication order cancelled");
      setCancelTarget(null); setReason("");
      await load();
      onChanged?.();
    } catch (e: any) {
      toast.error(e.message || "Cancellation failed");
    } finally { setBusy(false); }
  };

  return (
    <Card className="border border-border">
      <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm flex items-center gap-2">
          <Pill className="h-4 w-4 text-success" /> Medication Orders ({orders.length})
        </CardTitle>
        <Button size="sm" variant="ghost" onClick={load} disabled={loading}>
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
        </Button>
      </CardHeader>
      <CardContent>
        {orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">No medication orders yet</p>
        ) : (
          <div className="space-y-3">
            {orders.map((o) => (
              <div key={o.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-muted-foreground">
                    <span className="text-foreground font-medium">{istDisplayDateTime(o.prescribedAt)}</span>
                    {o.orderedByName ? ` · by ${o.orderedByName}` : ""}
                    {o.wardBed ? ` · ${o.wardBed}` : ""}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={cn("text-[10px]", statusStyles[o.status] || "")}>{o.status}</Badge>
                    {o.status === "Pending" && (
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { setCancelTarget(o); setReason(""); }}>
                        <Ban className="h-3.5 w-3.5 mr-1" /> Cancel
                      </Button>
                    )}
                  </div>
                </div>
                {o.status === "Cancelled" && o.cancelReason && (
                  <p className="text-[11px] text-destructive mt-1">Cancelled — {o.cancelReason}</p>
                )}
                <Table className="mt-2">
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead>Medicine</TableHead>
                      <TableHead>Dosage</TableHead>
                      <TableHead>Route</TableHead>
                      <TableHead>Freq</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead className="text-right">Ordered</TableHead>
                      <TableHead className="text-right">Dispensed</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {o.items.map((i) => (
                      <TableRow key={i.id} className={cn(i.status === "Cancelled" && "opacity-60")}>
                        <TableCell className="text-xs font-medium">
                          <span className={cn(i.status === "Cancelled" && "line-through")}>{i.medicineName}</span>
                          {i.status === "Cancelled" && (
                            <span className="block text-[10px] text-destructive">Cancelled — {i.cancelReason || "no reason"}</span>
                          )}
                          {i.instructions ? <span className="block text-[10px] text-muted-foreground">{i.instructions}</span> : null}
                        </TableCell>
                        <TableCell className="text-xs">{i.dosage || "—"}</TableCell>
                        <TableCell className="text-xs">{i.route || "—"}</TableCell>
                        <TableCell className="text-xs">{i.frequency || "—"}</TableCell>
                        <TableCell className="text-xs">{i.duration || "—"}</TableCell>
                        <TableCell className="text-xs text-right">{i.quantity}</TableCell>
                        <TableCell className="text-xs text-right">
                          <span className={cn(i.quantityDispensed > 0 && i.quantityDispensed < i.quantity && "text-amber-600 font-medium")}>
                            {i.quantityDispensed}
                          </span>
                          {i.quantityDispensed >= i.quantity && i.status !== "Cancelled" && (
                            <PackageCheck className="h-3 w-3 inline ml-1 text-success" />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <AlertDialog open={!!cancelTarget} onOpenChange={(v) => { if (!v && !busy) { setCancelTarget(null); setReason(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this medication order?</AlertDialogTitle>
            <AlertDialogDescription>
              Only possible while Pharmacy has not accepted the order. A reason is recorded against your name.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Reason for cancellation" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep order</AlertDialogCancel>
            <AlertDialogAction disabled={busy || !reason.trim()} onClick={(e) => { e.preventDefault(); confirmCancel(); }}>
              Cancel order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
