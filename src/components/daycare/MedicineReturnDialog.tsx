import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { daycareService } from "@/modules/daycare/services";

export type MedicineOption = { id: string; name: string; price: number; stock: number };

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  mode: "return" | "exchange";
  item: { id: string; name: string; qty: number; unitPrice: number } | null;
  medicines: MedicineOption[];
  onDone: () => void | Promise<void>;
}

const RETURN_REASONS = [
  "Unused — not administered",
  "Dose changed by doctor",
  "Patient refused / discharged",
  "Damaged packaging",
  "Expired stock",
  "Wrong medicine issued",
];

export function MedicineReturnDialog({ open, onOpenChange, mode, item, medicines, onDone }: Props) {
  const { toast } = useToast();
  const [qty, setQty] = useState(1);
  const [condition, setCondition] = useState<"usable" | "damaged">("usable");
  const [reason, setReason] = useState(RETURN_REASONS[0]);
  const [notes, setNotes] = useState("");
  const [replacementId, setReplacementId] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const maxQty = item?.qty ?? 0;
  const replacement = medicines.find((m) => m.id === replacementId);

  const options = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medicines.filter((m) => m.stock > 0 && (!q || m.name.toLowerCase().includes(q))).slice(0, 30);
  }, [medicines, search]);

  const reset = () => {
    setQty(1); setCondition("usable"); setReason(RETURN_REASONS[0]);
    setNotes(""); setReplacementId(""); setSearch("");
  };

  const submit = async () => {
    if (!item) return;
    if (qty < 1 || qty > maxQty) {
      toast({ title: "Invalid quantity", description: `Enter between 1 and ${maxQty}.`, variant: "destructive" });
      return;
    }
    if (mode === "exchange" && !replacement) {
      toast({ title: "Select a replacement medicine", variant: "destructive" });
      return;
    }
    if (mode === "exchange" && replacement && replacement.stock < qty) {
      toast({ title: "Not enough stock", description: `${replacement.name} has ${replacement.stock} left.`, variant: "destructive" });
      return;
    }
    const fullReason = [reason, notes.trim()].filter(Boolean).join(" — ");
    setBusy(true);
    try {
      if (mode === "return") {
        const res = await daycareService.returnMedicine({ caseItemId: item.id, qty, condition, reason: fullReason });
        toast({
          title: condition === "usable" ? "Returned to stock" : "Recorded as wastage",
          description: `${qty} × ${item.name} · Ref ${res?.reference || "—"}`,
        });
      } else {
        const res = await daycareService.exchangeMedicine({
          caseItemId: item.id, qty, newMedicineId: replacementId, condition, reason: fullReason,
        });
        toast({ title: "Exchange completed", description: `${item.name} → ${replacement?.name} · Ref ${res?.reference || "—"}` });
      }
      await onDone();
      reset();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: mode === "return" ? "Return failed" : "Exchange failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { onOpenChange(o); if (!o) reset(); } }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{mode === "return" ? "Return medicine" : "Exchange medicine"}</DialogTitle>
        </DialogHeader>

        {item && (
          <div className="space-y-4">
            <div className="rounded-md border border-border p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium">{item.name}</span>
                <Badge variant="outline" className="text-xs">Issued qty {maxQty}</Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-1">Unit price ₹{Number(item.unitPrice).toLocaleString()}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Quantity</Label>
                <Input
                  type="number" min={1} max={maxQty} value={qty}
                  onChange={(e) => setQty(Math.min(maxQty, Math.max(1, +e.target.value || 1)))}
                />
              </div>
              <div>
                <Label className="text-xs">Condition</Label>
                <Select value={condition} onValueChange={(v) => setCondition(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="usable">Usable — back to stock</SelectItem>
                    <SelectItem value="damaged">Damaged / expired — wastage</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {mode === "exchange" && (
              <div className="space-y-2">
                <Label className="text-xs">Replacement medicine</Label>
                {replacement ? (
                  <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
                    <span>{replacement.name} <span className="text-muted-foreground">· stock {replacement.stock}</span></span>
                    <Button size="sm" variant="ghost" onClick={() => setReplacementId("")}>Change</Button>
                  </div>
                ) : (
                  <>
                    <Input placeholder="Search medicine…" value={search} onChange={(e) => setSearch(e.target.value)} />
                    <div className="max-h-44 overflow-y-auto rounded-md border border-border divide-y divide-border">
                      {options.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => setReplacementId(m.id)}
                          className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-muted text-left"
                        >
                          <span>{m.name}</span>
                          <span className="text-muted-foreground text-xs">stock {m.stock} · ₹{m.price.toLocaleString()}</span>
                        </button>
                      ))}
                      {options.length === 0 && (
                        <p className="px-3 py-3 text-xs text-muted-foreground">No medicine in stock matches.</p>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            <div>
              <Label className="text-xs">Reason</Label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {RETURN_REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs">Notes (optional)</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Additional details for the audit trail" />
            </div>

            <p className="text-xs text-muted-foreground">
              {condition === "usable"
                ? "Usable quantity goes back to pharmacy stock and the bill is reduced automatically."
                : "Damaged/expired quantity is recorded as wastage and is NOT added back to usable stock."}
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{mode === "return" ? "Confirm return" : "Confirm exchange"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
