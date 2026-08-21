import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { useCreatePurchaseReturn, usePurchaseBillItems } from "@/modules/payables/hooks";
import type { PayableInvoice } from "@/modules/payables/types";

export function PurchaseReturnDialog({ open, onOpenChange, invoice, onDone }: {
  open: boolean; onOpenChange: (o: boolean) => void; invoice: PayableInvoice | null; onDone?: () => void;
}) {
  const { data: items = [], isLoading } = usePurchaseBillItems(open ? invoice?.id : undefined);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const create = useCreatePurchaseReturn();

  useEffect(() => { if (!open) { setQty({}); setReason(""); } }, [open]);

  const total = useMemo(
    () => items.reduce((s, it) => s + (qty[it.id] || 0) * it.purchaseRate, 0),
    [items, qty],
  );

  async function submit() {
    const lines = items
      .filter((it) => (qty[it.id] || 0) > 0)
      .map((it) => ({ billItemId: it.id, quantity: qty[it.id], rate: it.purchaseRate }));
    if (!lines.length) { toast.error("Enter a return quantity for at least one item"); return; }
    if (!reason.trim()) { toast.error("Return reason is required"); return; }
    try {
      await create.mutateAsync({ billId: invoice!.id, items: lines, reason });
      toast.success(`Return recorded — ₹${total.toFixed(2)} credited`);
      onOpenChange(false);
      onDone?.();
    } catch (e: any) {
      toast.error(e.message || "Could not record return");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Undo2 className="h-4 w-4 text-primary" /> Purchase Return</DialogTitle>
          <DialogDescription>
            {invoice?.vendor} · {invoice?.invoiceNo || "—"} — stock is reduced and supplier payable is credited. The original invoice is never modified.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="text-[11px]">
                <TableHead>Medicine</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead>Expiry</TableHead>
                <TableHead className="text-right">Purchased</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right w-28">Return Qty</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={7} className="text-center py-6"><Loader2 className="h-4 w-4 animate-spin inline" /></TableCell></TableRow>}
              {!isLoading && items.map((it) => {
                const max = it.quantity + it.freeQuantity;
                return (
                  <TableRow key={it.id} className="text-xs">
                    <TableCell className="font-medium">{it.medicineName}</TableCell>
                    <TableCell>{it.batchNo || "—"}</TableCell>
                    <TableCell>{it.expiryDate ? format(new Date(it.expiryDate), "MM/yyyy") : "—"}</TableCell>
                    <TableCell className="text-right">{max}</TableCell>
                    <TableCell className="text-right">₹{it.purchaseRate}</TableCell>
                    <TableCell className="text-right">
                      <Input type="number" min={0} max={max} className="h-8 text-right"
                        value={qty[it.id] || ""}
                        onChange={(e) => {
                          const v = Math.min(Number(e.target.value) || 0, max);
                          setQty((p) => ({ ...p, [it.id]: v }));
                        }} />
                    </TableCell>
                    <TableCell className="text-right">₹{((qty[it.id] || 0) * it.purchaseRate).toFixed(2)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">Reason *</Label>
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Damaged / Near expiry / Wrong supply…" />
        </div>

        <DialogFooter className="items-center">
          <span className="mr-auto text-sm font-semibold">Return value: ₹{total.toFixed(2)}</span>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={create.isPending || total <= 0}>
            {create.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Confirm return
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
