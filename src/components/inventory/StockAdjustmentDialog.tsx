import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  ADJUSTMENT_REASONS, stockAdjustmentService, useRequestStockAdjustment,
  type AdjustmentDirection, type AdjustmentSource,
} from "@/modules/inventory/stockAdjustments";

export interface AdjustTarget {
  source: AdjustmentSource;
  itemId: string;
  itemName: string;
  batchNo: string;
  unit?: string;
}

interface Props {
  target: AdjustTarget | null;
  onClose: () => void;
}

type BatchRow = { id: string; batchNo: string; expiryDate: string; stock: number };

export function StockAdjustmentDialog({ target, onClose }: Props) {
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [batchId, setBatchId] = useState("");
  const [direction, setDirection] = useState<AdjustmentDirection>("decrease");
  const [quantity, setQuantity] = useState<string>("");
  const [reason, setReason] = useState<string>("Damage");
  const [otherReason, setOtherReason] = useState("");
  const [notes, setNotes] = useState("");
  const request = useRequestStockAdjustment();

  useEffect(() => {
    if (!target) return;
    setBatchId(target.itemId);
    setDirection("decrease");
    setQuantity("");
    setReason("Damage");
    setOtherReason("");
    setNotes("");
    stockAdjustmentService
      .batchesForItem(target.source, target.itemName)
      .then((rows) => setBatches(rows.length ? rows : [{ id: target.itemId, batchNo: target.batchNo, expiryDate: "", stock: 0 }]))
      .catch(() => setBatches([{ id: target.itemId, batchNo: target.batchNo, expiryDate: "", stock: 0 }]));
  }, [target]);

  if (!target) return null;

  const selected = batches.find((b) => b.id === batchId);
  const qty = Number(quantity) || 0;
  const finalReason = reason === "Other" ? otherReason.trim() : reason;
  const overStock = direction === "decrease" && !!selected && qty > selected.stock;
  const canSubmit = !!selected && !!batchId && Number.isSafeInteger(qty) && qty > 0 && !!finalReason && !overStock && !request.isPending;

  const submit = async () => {
    if (!canSubmit) return;
    try {
      await request.mutateAsync({
        source: target.source,
        itemId: batchId,
        batchNo: selected?.batchNo || target.batchNo,
        direction,
        quantity: qty,
        reason: finalReason,
        notes,
      });
      toast.success("Adjustment submitted for admin approval", {
        description: "Stock will change only after an administrator approves it.",
      });
      onClose();
    } catch (e: any) {
      toast.error(e?.message || "Could not submit adjustment");
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Adjust Stock — {target.itemName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Batch *</Label>
            <Select value={batchId} onValueChange={setBatchId}>
              <SelectTrigger><SelectValue placeholder="Select batch" /></SelectTrigger>
              <SelectContent>
                {batches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.batchNo || "No batch"} · Stock {b.stock}{b.expiryDate ? ` · Exp ${b.expiryDate}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Adjustment Type *</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as AdjustmentDirection)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="decrease">Decrease (−)</SelectItem>
                  <SelectItem value="increase">Increase (+)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Quantity *</Label>
              <Input
                type="number" min={1} value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder={target.unit || "Qty"}
              />
            </div>
          </div>
          {selected && (
            <p className={`text-xs ${overStock ? "text-destructive" : "text-muted-foreground"}`}>
              Available in batch: {selected.stock}
              {overStock && " — quantity exceeds available stock"}
            </p>
          )}

          <div>
            <Label className="text-xs">Reason *</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {ADJUSTMENT_REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
            {reason === "Other" && (
              <Input className="mt-2" placeholder="Specify reason" value={otherReason} onChange={(e) => setOtherReason(e.target.value)} />
            )}
          </div>

          <div>
            <Label className="text-xs">Notes / Evidence (optional)</Label>
            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Reference no., incident details, evidence link..." />
          </div>

          <p className="text-xs text-muted-foreground">
            Stock is not changed now. The request is created as <b>Pending Approval</b> and applied only after an administrator approves it.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={!canSubmit}>
            {request.isPending ? "Submitting..." : "Submit for Approval"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
