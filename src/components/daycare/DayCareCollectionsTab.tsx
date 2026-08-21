import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { Printer, Wallet } from "lucide-react";
import { daycareService } from "@/modules/daycare/services";
import { PAYMENT_MODES } from "@/components/daycare/DayCarePaymentDialog";
import { istDisplayDate, istDisplayDateTime } from "@/lib/datetime";
import { printHtmlDocument } from "@/lib/letterhead";
import { escapeHtml } from "@/lib/escapeHtml";

const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const todayIso = () => new Date().toISOString().slice(0, 10);

interface CollectorRow {
  name: string;
  modes: Record<string, number>;
  total: number;
  txns: number;
}

/** Receptionist-wise Day Care collection summary for cash handover to Admin. */
export function DayCareCollectionsTab() {
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());

  const { data: bills = [], isLoading } = useQuery({
    queryKey: ["daycare", "collections", from, to],
    queryFn: () => daycareService.getCollections(from, to),
    enabled: !!from && !!to,
  });

  const { collectors, grand, pending } = useMemo(() => {
    const map = new Map<string, CollectorRow>();
    let grandTotal = 0;
    let pendingDue = 0;
    (bills as any[]).forEach((b) => {
      const due = (Number(b.grandTotal) || 0) - (Number(b.amountPaid) || 0);
      if (due > 0.01) pendingDue += due;
      (b.payments || []).forEach((p: any) => {
        const amount = Number(p.amount) || 0;
        if (amount <= 0) return;
        const name = p.by_name || b.collectedByName || "Unknown";
        const mode = (PAYMENT_MODES as readonly string[]).includes(p.mode) ? p.mode : "Other";
        const row = map.get(name) || { name, modes: { Cash: 0, UPI: 0, Card: 0, Other: 0 }, total: 0, txns: 0 };
        row.modes[mode] += amount;
        row.total += amount;
        row.txns += 1;
        map.set(name, row);
        grandTotal += amount;
      });
    });
    return {
      collectors: [...map.values()].sort((a, b) => b.total - a.total),
      grand: grandTotal,
      pending: pendingDue,
    };
  }, [bills]);

  const modeTotals = useMemo(() => {
    const t: Record<string, number> = { Cash: 0, UPI: 0, Card: 0, Other: 0 };
    collectors.forEach((c) => PAYMENT_MODES.forEach((m) => { t[m] += c.modes[m]; }));
    return t;
  }, [collectors]);

  const printHandover = () => {
    const rows = collectors
      .map((c) => `<tr><td>${escapeHtml(c.name)}</td>${PAYMENT_MODES.map((m) => `<td style="text-align:right">${money(c.modes[m])}</td>`).join("")}<td style="text-align:right"><b>${money(c.total)}</b></td><td style="text-align:right">${c.txns}</td></tr>`)
      .join("");
    printHtmlDocument(
      `<h2 style="font-family:sans-serif">Day Care Collection Handover</h2>
       <p style="font-family:sans-serif;font-size:12px">${istDisplayDate(from)} — ${istDisplayDate(to)}</p>
       <table style="width:100%;border-collapse:collapse;font-family:sans-serif;font-size:12px" border="1" cellpadding="6">
         <thead><tr><th align="left">Collected by</th>${PAYMENT_MODES.map((m) => `<th align="right">${m}</th>`).join("")}<th align="right">Total</th><th align="right">Txns</th></tr></thead>
         <tbody>${rows || `<tr><td colspan="7">No collections</td></tr>`}</tbody>
         <tfoot><tr><th align="left">Grand total</th>${PAYMENT_MODES.map((m) => `<th align="right">${money(modeTotals[m])}</th>`).join("")}<th align="right">${money(grand)}</th><th></th></tr></tfoot>
       </table>
       <p style="font-family:sans-serif;font-size:12px;margin-top:24px">Handed over by: ____________________&nbsp;&nbsp;&nbsp;Received by: ____________________</p>`,
      { title: "Day Care Collection Handover" },
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div><Label className="text-xs">From</Label><DateInput value={from} onChange={setFrom} className="w-[150px]" /></div>
        <div><Label className="text-xs">To</Label><DateInput value={to} onChange={setTo} className="w-[150px]" /></div>
        <Button variant="outline" onClick={printHandover}><Printer className="h-4 w-4 mr-1" />Print handover</Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {[["Total collected", grand], ...PAYMENT_MODES.map((m) => [m, modeTotals[m]] as const), ["Balance due", pending]].map(([label, value]: any) => (
          <Card key={label}><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className={`text-lg font-bold ${label === "Balance due" && value > 0 ? "text-destructive" : "text-foreground"}`}>{money(value)}</p>
          </CardContent></Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Wallet className="h-4 w-4" />Collection by user</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
              <TableHead>Collected by</TableHead>
              {PAYMENT_MODES.map((m) => <TableHead key={m} className="text-right">{m}</TableHead>)}
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Txns</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {collectors.length === 0 && (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-6">
                  {isLoading ? "Loading…" : "No collections in this period"}
                </TableCell></TableRow>
              )}
              {collectors.map((c) => (
                <TableRow key={c.name}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  {PAYMENT_MODES.map((m) => <TableCell key={m} className="text-right">{money(c.modes[m])}</TableCell>)}
                  <TableCell className="text-right font-semibold">{money(c.total)}</TableCell>
                  <TableCell className="text-right">{c.txns}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Transactions</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
              <TableHead>Date / time</TableHead><TableHead>Patient</TableHead><TableHead>Reg. No.</TableHead>
              <TableHead>Mode</TableHead><TableHead>Reference</TableHead>
              <TableHead className="text-right">Amount</TableHead><TableHead>Collected by</TableHead><TableHead>Bill status</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(bills as any[]).flatMap((b) =>
                (b.payments || []).map((p: any, i: number) => (
                  <TableRow key={`${b.id}-${i}`}>
                    <TableCell className="text-xs">{p.at ? istDisplayDateTime(p.at) : istDisplayDate(b.createdAt)}</TableCell>
                    <TableCell>{b.session?.patientName || "—"}</TableCell>
                    <TableCell className="text-xs">{b.session?.registrationNumber || "—"}</TableCell>
                    <TableCell><Badge variant="outline" className="text-[10px]">{p.mode}</Badge></TableCell>
                    <TableCell className="text-xs">{p.reference || "—"}</TableCell>
                    <TableCell className="text-right">{money(p.amount)}</TableCell>
                    <TableCell className="text-xs">{p.by_name || "—"}</TableCell>
                    <TableCell><Badge variant="outline" className="text-[10px]">{b.paymentStatus}</Badge></TableCell>
                  </TableRow>
                )),
              )}
              {(bills as any[]).every((b) => !(b.payments || []).length) && (
                <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-6">No payments recorded</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export default DayCareCollectionsTab;
