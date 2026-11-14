import { useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertTriangle, Banknote, IndianRupee, Receipt, Undo2, Wallet } from "lucide-react";
import { usePayableInvoices, usePurchaseReturns, useVendorPayments } from "@/modules/payables/hooks";
import { payablesService } from "@/modules/payables/services";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { istDisplayDateTime } from "@/lib/datetime";

const inr = (n: number) => `₹${(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function AccountsPayablesSection() {
  const invoicesQuery = usePayableInvoices();
  const paymentsQuery = useVendorPayments();
  const returnsQuery = usePurchaseReturns();
  const invoices = invoicesQuery.data || [];
  const payments = paymentsQuery.data || [];
  const returns = returnsQuery.data || [];

  const totals = useMemo(() => payablesService.summarise(invoices, payments, returns), [invoices, payments, returns]);
  const summaries = useMemo(() => payablesService.supplierSummaries(invoices, payments, returns), [invoices, payments, returns]);

  if (invoicesQuery.error || paymentsQuery.error || returnsQuery.error) return (
    <div role="alert" className="border border-destructive p-4 text-destructive">
      <p>Supplier balances unavailable. Incomplete balances are not shown.</p>
      <Button variant="outline" className="mt-2" onClick={() => {
        invoicesQuery.refetch(); paymentsQuery.refetch(); returnsQuery.refetch();
      }}>Retry</Button>
    </div>
  );
  if (invoicesQuery.isLoading || paymentsQuery.isLoading || returnsQuery.isLoading) return <Skeleton className="h-64 w-full" />;

  const cards = [
    { label: "Total Purchases", value: totals.totalPurchases, icon: Receipt },
    { label: "Supplier Payments", value: totals.totalPaid, icon: Banknote },
    { label: "Outstanding Payables", value: totals.totalOutstanding, icon: IndianRupee },
    { label: "Overdue Payables", value: totals.totalOverdue, icon: AlertTriangle, danger: true },
    { label: "Supplier Advances", value: totals.advances, icon: Wallet },
    { label: "Purchase Returns / Credits", value: totals.returns, icon: Undo2 },
  ];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">All-time supplier ledger · current balances · Generated {istDisplayDateTime()} IST</p>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardContent className="pt-4">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><c.icon className="h-3.5 w-3.5" /> {c.label}</div>
              <p className={`text-lg font-semibold mt-1 tabular-nums ${c.danger && c.value > 0 ? "text-destructive" : ""}`}>{inr(c.value)}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Supplier payables</CardTitle>
          <CardDescription>All-time vendor liabilities, independent of the Accounts period. Patient revenue is separate.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border max-h-[500px] overflow-auto">
            <Table>
              <TableHeader className="sticky top-0 bg-background">
                <TableRow>
                  <TableHead>Supplier</TableHead>
                  <TableHead className="text-right">Purchases</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead className="text-right">Overdue</TableHead>
                  <TableHead className="text-right">Advance Left</TableHead>
                  <TableHead className="text-right">Returns</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summaries.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No supplier activity yet</TableCell></TableRow>
                ) : summaries.map((s) => (
                  <TableRow key={s.vendorId || s.vendorName}>
                    <TableCell className="font-medium">{s.vendorName}</TableCell>
                    <TableCell className="text-right tabular-nums">{inr(s.totalPurchases)}</TableCell>
                    <TableCell className="text-right tabular-nums">{inr(s.totalPaid)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{inr(s.totalOutstanding)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${s.overdue > 0 ? "text-destructive" : ""}`}>{inr(s.overdue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{inr(Math.max(s.advanceRemaining, 0))}</TableCell>
                    <TableCell className="text-right tabular-nums">{inr(s.returns)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
