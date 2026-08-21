import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DateInput } from "@/components/ui/date-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertTriangle, Banknote, History, IndianRupee, Loader2, Receipt, Undo2, Wallet,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  useAllocateAdvance, usePayableInvoices, usePurchaseReturns, useSuppliers,
  useVendorLedgerAudit, useVendorPayments,
} from "@/modules/payables/hooks";
import { payablesService } from "@/modules/payables/services";
import type { PayableInvoice } from "@/modules/payables/types";
import { VendorPaymentDialog } from "@/components/payables/VendorPaymentDialog";
import { PurchaseReturnDialog } from "@/components/payables/PurchaseReturnDialog";

const STATUSES = ["UNPAID", "PARTIALLY PAID", "PAID", "OVERDUE"];

function statusClass(s: string) {
  if (s === "PAID") return "bg-success/10 text-success";
  if (s === "OVERDUE") return "bg-destructive/10 text-destructive";
  if (s === "PARTIALLY PAID") return "bg-warning/10 text-warning";
  return "bg-muted text-muted-foreground";
}

const inr = (n: number) => `₹${(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function PayablesTab() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [status, setStatus] = useState("");

  const filters = useMemo(() => ({ from: from || undefined, to: to || undefined, vendorId: vendorId || undefined, status: status || undefined }), [from, to, vendorId, status]);

  const { data: suppliers = [] } = useSuppliers(true);
  const { data: invoices = [], isLoading } = usePayableInvoices(filters);
  const { data: payments = [] } = useVendorPayments(vendorId ? { vendorId } : undefined);
  const { data: returns = [] } = usePurchaseReturns();
  const { data: audit = [] } = useVendorLedgerAudit();

  const totals = useMemo(() => payablesService.summarise(invoices, payments, returns), [invoices, payments, returns]);
  const summaries = useMemo(() => payablesService.supplierSummaries(invoices, payments, returns), [invoices, payments, returns]);

  const [payInvoice, setPayInvoice] = useState<PayableInvoice | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [returnInvoice, setReturnInvoice] = useState<PayableInvoice | null>(null);
  const [allocFor, setAllocFor] = useState<PayableInvoice | null>(null);
  const [allocAmount, setAllocAmount] = useState(0);
  const allocate = useAllocateAdvance();

  async function submitAllocation() {
    if (!allocFor?.vendorId) { toast.error("Invoice is not linked to a supplier"); return; }
    try {
      await allocate.mutateAsync({ vendorId: allocFor.vendorId, billId: allocFor.id, amount: allocAmount });
      toast.success("Advance allocated");
      setAllocFor(null);
    } catch (e: any) {
      toast.error(e.message || "Could not allocate advance");
    }
  }

  const cards = [
    { label: "Total Purchases", value: totals.totalPurchases, icon: Receipt },
    { label: "Total Paid", value: totals.totalPaid, icon: Banknote },
    { label: "Outstanding", value: totals.totalOutstanding, icon: IndianRupee },
    { label: "Overdue", value: totals.totalOverdue, icon: AlertTriangle, danger: true },
    { label: "Supplier Advances", value: totals.advances, icon: Wallet },
    { label: "Purchase Returns", value: totals.returns, icon: Undo2 },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border bg-card p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <c.icon className="h-3.5 w-3.5" /> {c.label}
            </div>
            <p className={`text-lg font-semibold mt-1 ${c.danger && c.value > 0 ? "text-destructive" : ""}`}>{inr(c.value)}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">Supplier</Label>
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm min-w-[200px]"
            value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
            <option value="">All suppliers</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">Status</Label>
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm min-w-[150px]"
            value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">From</Label>
          <DateInput value={from} onChange={setFrom} className="h-9 w-[150px]" />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">To</Label>
          <DateInput value={to} onChange={setTo} className="h-9 w-[150px]" />
        </div>
        <Button size="sm" variant="outline" onClick={() => { setFrom(""); setTo(""); setVendorId(""); setStatus(""); }}>Clear</Button>
        <Button size="sm" className="ml-auto" onClick={() => { setPayInvoice(null); setAdvanceOpen(true); }}>
          <Wallet className="h-4 w-4 mr-1" /> Record Advance
        </Button>
      </div>

      <Tabs defaultValue="ledger">
        <TabsList>
          <TabsTrigger value="ledger">Supplier Ledger</TabsTrigger>
          <TabsTrigger value="suppliers">Supplier Summary</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="returns">Returns</TabsTrigger>
          <TabsTrigger value="audit">Audit</TabsTrigger>
        </TabsList>

        <TabsContent value="ledger" className="mt-3">
          <div className="bg-card rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Invoice Date</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && <TableRow><TableCell colSpan={10} className="text-center py-8"><Loader2 className="h-4 w-4 animate-spin inline" /></TableCell></TableRow>}
                {!isLoading && invoices.length === 0 && (
                  <TableRow><TableCell colSpan={10} className="text-center py-12 text-muted-foreground">No purchase invoices found.</TableCell></TableRow>
                )}
                {invoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-medium text-sm">{inv.invoiceNo || "—"}</TableCell>
                    <TableCell className="text-sm">{inv.vendor}</TableCell>
                    <TableCell className="text-xs">{inv.billDate ? format(new Date(inv.billDate), "dd/MM/yyyy") : "—"}</TableCell>
                    <TableCell className="text-xs">{inv.dueDate ? format(new Date(inv.dueDate), "dd/MM/yyyy") : "—"}</TableCell>
                    <TableCell className="text-right text-sm">{inr(inv.netPayable ?? inv.totalAmount)}</TableCell>
                    <TableCell className="text-right text-sm">{inr(inv.paidAmount)}</TableCell>
                    <TableCell className="text-right text-sm">{inr(inv.creditAmount)}</TableCell>
                    <TableCell className="text-right text-sm font-semibold">{inr(inv.outstandingAmount)}</TableCell>
                    <TableCell><Badge variant="outline" className={statusClass(String(inv.paymentStatus))}>{inv.paymentStatus}</Badge></TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" title="Record payment" disabled={inv.outstandingAmount <= 0}
                          onClick={() => { setPayInvoice(inv); setPayOpen(true); }}>
                          <IndianRupee className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" title="Apply advance" disabled={inv.outstandingAmount <= 0 || !inv.vendorId}
                          onClick={() => { setAllocFor(inv); setAllocAmount(inv.outstandingAmount); }}>
                          <Wallet className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" title="Purchase return" onClick={() => setReturnInvoice(inv)}>
                          <Undo2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="suppliers" className="mt-3">
          <div className="bg-card rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Supplier</TableHead>
                  <TableHead className="text-right">Total Purchases</TableHead>
                  <TableHead className="text-right">Total Paid</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead className="text-right">Overdue</TableHead>
                  <TableHead className="text-right">Advance Left</TableHead>
                  <TableHead className="text-right">Returns</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summaries.length === 0 && <TableRow><TableCell colSpan={7} className="text-center py-12 text-muted-foreground">No supplier activity.</TableCell></TableRow>}
                {summaries.map((s) => (
                  <TableRow key={s.vendorId || s.vendorName}>
                    <TableCell className="font-medium text-sm">{s.vendorName}</TableCell>
                    <TableCell className="text-right text-sm">{inr(s.totalPurchases)}</TableCell>
                    <TableCell className="text-right text-sm">{inr(s.totalPaid)}</TableCell>
                    <TableCell className="text-right text-sm font-semibold">{inr(s.totalOutstanding)}</TableCell>
                    <TableCell className={`text-right text-sm ${s.overdue > 0 ? "text-destructive" : ""}`}>{inr(s.overdue)}</TableCell>
                    <TableCell className="text-right text-sm">{inr(Math.max(s.advanceRemaining, 0))}</TableCell>
                    <TableCell className="text-right text-sm">{inr(s.returns)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="payments" className="mt-3">
          <div className="bg-card rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.length === 0 && <TableRow><TableCell colSpan={7} className="text-center py-12 text-muted-foreground">No supplier payments recorded.</TableCell></TableRow>}
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="text-xs">{format(new Date(p.paidOn), "dd/MM/yyyy")}</TableCell>
                    <TableCell className="text-sm">{p.vendorName || "—"}</TableCell>
                    <TableCell className="text-xs capitalize">{p.kind.replace("_", " ")}</TableCell>
                    <TableCell className="text-xs">{p.paymentMode}</TableCell>
                    <TableCell className="text-xs">{p.referenceNo || "—"}</TableCell>
                    <TableCell className="text-right text-sm font-medium">{inr(p.amount)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{p.createdByName || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="returns" className="mt-3">
          <div className="bg-card rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Return No.</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Credit Value</TableHead>
                  <TableHead>By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {returns.length === 0 && <TableRow><TableCell colSpan={6} className="text-center py-12 text-muted-foreground">No purchase returns.</TableCell></TableRow>}
                {returns.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-sm font-medium">{r.returnNo || "—"}</TableCell>
                    <TableCell className="text-xs">{format(new Date(r.returnDate), "dd/MM/yyyy")}</TableCell>
                    <TableCell className="text-sm">{r.vendorName}</TableCell>
                    <TableCell className="text-xs">{r.reason || "—"}</TableCell>
                    <TableCell className="text-right text-sm">{inr(r.totalValue)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{r.createdByName || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="audit" className="mt-3">
          <div className="bg-card rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>User</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {audit.length === 0 && <TableRow><TableCell colSpan={6} className="text-center py-12 text-muted-foreground">No audit entries yet.</TableCell></TableRow>}
                {audit.map((a: any) => (
                  <TableRow key={a.id}>
                    <TableCell className="text-xs">{format(new Date(a.created_at), "dd/MM/yy HH:mm")}</TableCell>
                    <TableCell className="text-xs"><Badge variant="outline"><History className="h-3 w-3 mr-1" />{a.action}</Badge></TableCell>
                    <TableCell className="text-xs">{a.reference_no || "—"}</TableCell>
                    <TableCell className="text-xs">{a.vendor_name || "—"}</TableCell>
                    <TableCell className="text-right text-xs">{a.amount ? inr(Number(a.amount)) : "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{a.performed_by_name || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      <VendorPaymentDialog open={payOpen} onOpenChange={setPayOpen} invoice={payInvoice} />
      <VendorPaymentDialog
        open={advanceOpen}
        onOpenChange={setAdvanceOpen}
        invoice={null}
        vendorId={vendorId || null}
        vendorName={suppliers.find((s) => s.id === vendorId)?.name}
      />
      <PurchaseReturnDialog open={!!returnInvoice} onOpenChange={(o) => !o && setReturnInvoice(null)} invoice={returnInvoice} />

      <Dialog open={!!allocFor} onOpenChange={(o) => !o && setAllocFor(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Apply Supplier Advance</DialogTitle>
            <DialogDescription>
              {allocFor?.vendor} · outstanding {inr(allocFor?.outstandingAmount || 0)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground">Amount to allocate</Label>
            <Input type="number" min={0} value={allocAmount || ""} onChange={(e) => setAllocAmount(Number(e.target.value) || 0)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAllocFor(null)}>Cancel</Button>
            <Button onClick={submitAllocation} disabled={allocate.isPending || allocAmount <= 0}>
              {allocate.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Allocate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
