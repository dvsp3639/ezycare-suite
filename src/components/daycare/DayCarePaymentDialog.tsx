import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IndianRupee, Plus, Trash2, Loader2 } from "lucide-react";

const MODES = ["Cash", "Card", "UPI", "Insurance", "Bank Transfer"];

export interface SplitLine {
  mode: string;
  amount: number;
  reference: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Bill being collected against. */
  bill: any | null;
  busy?: boolean;
  /** Collect the given split lines. Return a promise; dialog closes on success. */
  onCollect: (lines: SplitLine[]) => Promise<void>;
}

/** Split payment collection for a Day Care bill (multiple modes, part payments). */
export function DayCarePaymentDialog({ open, onOpenChange, bill, busy, onCollect }: Props) {
  const grandTotal = Number(bill?.grandTotal) || 0;
  const alreadyPaid = Number(bill?.amountPaid) || 0;
  const balance = Math.max(Math.round((grandTotal - alreadyPaid) * 100) / 100, 0);

  const [lines, setLines] = useState<SplitLine[]>([{ mode: "Cash", amount: balance, reference: "" }]);

  useEffect(() => {
    if (open) setLines([{ mode: "Cash", amount: balance, reference: "" }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bill?.id]);

  const entered = useMemo(
    () => Math.round(lines.reduce((s, l) => s + (Number(l.amount) || 0), 0) * 100) / 100,
    [lines],
  );
  const remaining = Math.round((balance - entered) * 100) / 100;
  const overpaid = remaining < -0.01;

  const update = (idx: number, patch: Partial<SplitLine>) =>
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const history: any[] = Array.isArray(bill?.payments) ? bill.payments : [];

  const submit = async () => {
    const valid = lines.filter((l) => (Number(l.amount) || 0) > 0);
    if (!valid.length || overpaid) return;
    await onCollect(valid.map((l) => ({ ...l, amount: Number(l.amount) })));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><IndianRupee className="h-4 w-4" />Collect payment</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-md border border-border p-3 text-sm space-y-1">
            <div className="flex justify-between"><span className="text-muted-foreground">Bill total</span><span className="font-medium">₹{grandTotal.toLocaleString()}</span></div>
            {alreadyPaid > 0 && (
              <div className="flex justify-between text-xs"><span className="text-muted-foreground">Already paid</span><span>₹{alreadyPaid.toLocaleString()}</span></div>
            )}
            <div className="flex justify-between font-bold border-t border-border pt-1"><span>Balance due</span><span>₹{balance.toLocaleString()}</span></div>
          </div>

          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="w-[130px]">
                  {i === 0 && <Label className="text-xs">Mode</Label>}
                  <Select value={l.mode} onValueChange={(v) => update(i, { mode: v })}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {MODES.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-[110px]">
                  {i === 0 && <Label className="text-xs">Amount</Label>}
                  <Input
                    type="number"
                    min={0}
                    className="h-9"
                    value={l.amount}
                    onChange={(e) => update(i, { amount: Math.max(0, +e.target.value || 0) })}
                  />
                </div>
                <div className="flex-1">
                  {i === 0 && <Label className="text-xs">Reference (optional)</Label>}
                  <Input className="h-9" value={l.reference} placeholder="Txn / card no." onChange={(e) => update(i, { reference: e.target.value })} />
                </div>
                {lines.length > 1 && (
                  <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => setLines((p) => p.filter((_, x) => x !== i))}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
            ))}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setLines((p) => [...p, { mode: "UPI", amount: Math.max(remaining, 0), reference: "" }])}
            >
              <Plus className="h-4 w-4 mr-1" />Split payment
            </Button>
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Entered</span>
            <span className="font-medium">₹{entered.toLocaleString()}</span>
          </div>
          {overpaid ? (
            <Badge variant="destructive" className="text-xs">Overpayment of ₹{Math.abs(remaining).toLocaleString()} not allowed</Badge>
          ) : remaining > 0.01 ? (
            <Badge variant="outline" className="text-xs">Part payment — ₹{remaining.toLocaleString()} will remain due</Badge>
          ) : (
            <Badge className="text-xs bg-success/10 text-success border-success/30">Full settlement</Badge>
          )}

          {history.length > 0 && (
            <div className="border-t border-border pt-2 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Payments received</p>
              {history.map((h, i) => (
                <div key={i} className="flex justify-between text-xs">
                  <span>{h.mode}{h.reference ? ` · ${h.reference}` : ""}</span>
                  <span>₹{Number(h.amount).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={busy || overpaid || entered <= 0}>
            {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <IndianRupee className="h-4 w-4 mr-1" />}
            Collect ₹{entered.toLocaleString()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default DayCarePaymentDialog;
