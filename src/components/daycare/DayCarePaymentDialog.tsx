import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { IndianRupee, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { daycareService } from "@/modules/daycare/services";

export const PAYMENT_MODES = ["Cash", "UPI", "Card", "Other"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export interface PaymentEntry {
  mode: string;
  amount: number;
  reference?: string;
  at?: string;
  by_name?: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bill: { id: string; grandTotal: number; amountPaid: number; payments?: PaymentEntry[] } | null;
  onDone: () => void | Promise<void>;
}

const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Splits already-collected payments by mode (Cash / UPI / Card / Other). */
export function summarisePayments(payments: PaymentEntry[] | undefined) {
  const totals: Record<string, number> = { Cash: 0, UPI: 0, Card: 0, Other: 0 };
  (payments || []).forEach((p) => {
    const key = (PAYMENT_MODES as readonly string[]).includes(p.mode) ? p.mode : "Other";
    totals[key] += Number(p.amount) || 0;
  });
  return totals;
}

/** Split payment collection for a Day Care bill — overpayment and double-submits are blocked server-side. */
export function DayCarePaymentDialog({ open, onOpenChange, bill, onDone }: Props) {
  const { toast } = useToast();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const txnId = useRef<string>("");

  const total = Number(bill?.grandTotal) || 0;
  const paid = Number(bill?.amountPaid) || 0;
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
  const collected = useMemo(() => summarisePayments(bill?.payments), [bill]);

  useEffect(() => {
    if (open) {
      setAmounts({});
      setReference("");
      txnId.current = `dc-${bill?.id || "x"}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
  }, [open, bill?.id]);

  const entered = PAYMENT_MODES.reduce((s, m) => s + (Number(amounts[m]) || 0), 0);
  const remaining = Math.round((balance - entered) * 100) / 100;
  const over = remaining < -0.01;

  const submit = async () => {
    if (!bill || entered <= 0 || over || busy) return;
    setBusy(true);
    try {
      const res = await daycareService.collectPayment({
        billId: bill.id,
        payments: PAYMENT_MODES.map((m) => ({ mode: m, amount: Number(amounts[m]) || 0, reference })),
        clientTxnId: txnId.current,
      });
      if (res.duplicate) {
        toast({ title: "Already recorded", description: "This payment was saved earlier." });
      } else {
        toast({
          title: res.payment_status === "Paid" ? "Payment complete" : "Part payment recorded",
          description: `Collected ${money(entered)} · Balance ${money(res.balance)}`,
        });
      }
      await onDone();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Could not collect payment", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Collect payment</DialogTitle></DialogHeader>

        <div className="rounded-md border border-border p-3 text-sm space-y-1">
          <div className="flex justify-between"><span className="text-muted-foreground">Bill total</span><span className="font-semibold">{money(total)}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Already collected</span><span>{money(paid)}</span></div>
          <div className="flex justify-between border-t border-border pt-1 font-semibold">
            <span>Balance</span><span>{money(balance)}</span>
          </div>
          {paid > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {PAYMENT_MODES.filter((m) => collected[m] > 0).map((m) => (
                <Badge key={m} variant="outline" className="text-[10px]">{m} {money(collected[m])}</Badge>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {PAYMENT_MODES.map((m) => (
            <div key={m} className="space-y-1">
              <Label className="text-xs">{m}</Label>
              <Input
                type="number" min={0} inputMode="decimal" placeholder="0"
                value={amounts[m] ?? ""}
                onChange={(e) => setAmounts((a) => ({ ...a, [m]: e.target.value }))}
              />
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline"
            onClick={() => setAmounts({ Cash: String(balance) })} disabled={balance <= 0}>
            Full in cash
          </Button>
          <Button type="button" size="sm" variant="outline"
            onClick={() => setAmounts({ UPI: String(balance) })} disabled={balance <= 0}>
            Full in UPI
          </Button>
        </div>

        <div className="space-y-1">
          <Label className="text-xs">Reference / txn no. (optional)</Label>
          <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UPI ref, card last 4…" />
        </div>

        <div className={`text-sm ${over ? "text-destructive" : "text-muted-foreground"}`}>
          Entering {money(entered)} · {over ? `Exceeds balance by ${money(-remaining)}` : `Balance after: ${money(remaining)}`}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || entered <= 0 || over}>
            {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <IndianRupee className="h-4 w-4 mr-1" />}
            Collect {entered > 0 ? money(entered) : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default DayCarePaymentDialog;
