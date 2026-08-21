import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, IndianRupee, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRecordVendorPayment } from "@/modules/payables/hooks";
import { VENDOR_PAYMENT_MODES, type PayableInvoice, type PaymentSplit, type VendorPaymentMode } from "@/modules/payables/types";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** When set, payment is applied to this invoice. When null, it is recorded as a supplier advance. */
  invoice?: PayableInvoice | null;
  vendorId?: string | null;
  vendorName?: string;
  onDone?: () => void;
};

export function VendorPaymentDialog({ open, onOpenChange, invoice, vendorId, vendorName, onDone }: Props) {
  const [splits, setSplits] = useState<PaymentSplit[]>([{ mode: "Cash", amount: 0, referenceNo: "" }]);
  const [notes, setNotes] = useState("");
  const record = useRecordVendorPayment();

  const outstanding = invoice?.outstandingAmount ?? 0;
  const total = useMemo(() => splits.reduce((s, x) => s + (Number(x.amount) || 0), 0), [splits]);
  const isAdvance = !invoice;

  function reset() {
    setSplits([{ mode: "Cash", amount: 0, referenceNo: "" }]);
    setNotes("");
  }

  function update(i: number, patch: Partial<PaymentSplit>) {
    setSplits((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  }

  async function submit() {
    const clean = splits.filter((s) => (Number(s.amount) || 0) > 0);
    if (!clean.length) { toast.error("Enter at least one payment amount"); return; }
    if (!isAdvance && total - outstanding > 0.009) {
      toast.error(`Payment ₹${total.toFixed(2)} exceeds outstanding ₹${outstanding.toFixed(2)}`);
      return;
    }
    try {
      await record.mutateAsync({
        vendorId: invoice?.vendorId ?? vendorId ?? null,
        billId: invoice?.id ?? null,
        splits: clean,
        notes: notes || undefined,
      });
      toast.success(isAdvance ? "Advance recorded" : "Payment recorded");
      reset();
      onOpenChange(false);
      onDone?.();
    } catch (e: any) {
      toast.error(e.message || "Could not record payment");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IndianRupee className="h-4 w-4 text-primary" />
            {isAdvance ? "Supplier Advance" : "Vendor Payment"}
          </DialogTitle>
          <DialogDescription>
            {isAdvance
              ? `Advance for ${vendorName || "supplier"} — allocate to an invoice later.`
              : `${invoice?.vendor} · ${invoice?.invoiceNo || "—"} · Outstanding ₹${outstanding.toFixed(2)}`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {splits.map((s, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end">
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">Mode</Label>
                <select
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  value={s.mode}
                  onChange={(e) => update(i, { mode: e.target.value as VendorPaymentMode })}
                >
                  {VENDOR_PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">Amount</Label>
                <Input type="number" min={0} className="h-9" value={s.amount || ""}
                  onChange={(e) => update(i, { amount: Number(e.target.value) || 0 })} />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">Ref no.</Label>
                <Input className="h-9" value={s.referenceNo || ""} onChange={(e) => update(i, { referenceNo: e.target.value })} />
              </div>
              <Button variant="ghost" size="icon" className="h-9 w-9" disabled={splits.length === 1}
                onClick={() => setSplits((p) => p.filter((_, idx) => idx !== i))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <div className="flex items-center justify-between pt-1">
            <Button variant="outline" size="sm" onClick={() => setSplits((p) => [...p, { mode: "UPI", amount: 0, referenceNo: "" }])}>
              <Plus className="h-3.5 w-3.5 mr-1" /> Split payment
            </Button>
            {!isAdvance && (
              <Button variant="ghost" size="sm" onClick={() => setSplits([{ mode: splits[0]?.mode || "Cash", amount: outstanding, referenceNo: "" }])}>
                Pay full ₹{outstanding.toFixed(2)}
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">Notes</Label>
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional remarks" />
        </div>

        <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2 text-sm">
          <span>Total paying</span>
          <div className="flex items-center gap-2">
            <span className="font-semibold">₹{total.toFixed(2)}</span>
            {!isAdvance && (
              <Badge variant="outline">
                Balance ₹{Math.max(outstanding - total, 0).toFixed(2)}
              </Badge>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={record.isPending || total <= 0}>
            {record.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
            Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
