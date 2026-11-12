import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  IndianRupee, Plus, RefreshCw, Printer, Download, Lock, Trash2, Percent,
  ShieldCheck, History, Wallet, X, AlertTriangle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { istDisplayDate, istDisplayDateTime } from "@/lib/datetime";
import { printHtmlDocument } from "@/lib/letterhead";
import { buildIpdBillHtml, downloadIpdBillPdf, type IpdBillDoc } from "@/lib/ipdBill";
import type { HospitalProfile } from "@/modules/diagnostics/useHospitalProfile";
import {
  ipdBillingService, collectSourceCharges, BILL_CATEGORIES, IPD_PAYMENT_MODES,
  MODES_NEEDING_REF, CHARGE_SOURCES, type ChargeSource, type IpdBillBundle, type IpdBillItem,
} from "@/modules/ipd/billing";
import { billingMasterService, isInForce } from "@/modules/billing/master";

const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const statusStyles: Record<string, string> = {
  DRAFT: "bg-muted text-foreground border-border",
  FINAL: "bg-primary/10 text-primary border-primary/30",
  "PARTIALLY PAID": "bg-warning/10 text-warning border-warning/30",
  PAID: "bg-success/10 text-success border-success/30",
  CANCELLED: "bg-destructive/10 text-destructive border-destructive/30",
};


export interface BillingAdmission {
  id: string;
  admissionNumber?: string;
  patientId?: string | null;
  patientName: string;
  registrationNumber: string;
  age?: number | null;
  gender?: string;
  admittingDoctor?: string;
  department?: string;
  wardName?: string;
  bedNumber?: string;
  admissionDate: string;
  dischargeDate?: string | null;
  status?: string;
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  admission: BillingAdmission | null;
  wardChargePerDay: number;
  profile?: HospitalProfile | null;
}

type SplitRow = { mode: string; amount: string; reference_no: string };

/**
 * Professional IPD billing workspace: running bill, charge snapshots from every
 * clinical module, discount, advances, split payments, finalisation and the
 * printable final bill. Financial records are never deleted silently — every
 * action is written to the bill audit trail.
 */
export function IpdBillingPanel({ open, onOpenChange, admission, wardChargePerDay, profile }: Props) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const actionInFlight = useRef(false);
  const paymentRetry = useRef<{ key: string; signature: string } | null>(null);

  const [showCustom, setShowCustom] = useState(false);
  const [customForm, setCustomForm] = useState({ category: "Other Charges", description: "", quantity: "1", unitPrice: "", note: "" });

  const [showService, setShowService] = useState(false);
  const [serviceForm, setServiceForm] = useState({ masterId: "", quantity: "1", note: "" });

  const [showDiscount, setShowDiscount] = useState(false);
  const [discountForm, setDiscountForm] = useState({ type: "amount" as "amount" | "percent", value: "", reason: "", approvedBy: "" });

  const [showPayment, setShowPayment] = useState(false);
  const [paymentKind, setPaymentKind] = useState<"advance" | "payment">("payment");
  const [splits, setSplits] = useState<SplitRow[]>([{ mode: "Cash", amount: "", reference_no: "" }]);

  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [showAudit, setShowAudit] = useState(false);

  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustForm, setAdjustForm] = useState({ category: "Other Charges", description: "", amount: "", reason: "" });

  const [showRefund, setShowRefund] = useState(false);
  const [refundForm, setRefundForm] = useState({ amount: "", mode: "Cash", reference_no: "", reason: "" });


  const key = ["ipd", "bill", admission?.id];
  /**
   * The bill itself always loads on its own (fast, never blocked by a source
   * module). Charge collection runs afterwards as a background step so a broken
   * source can never leave the screen stuck on "collecting charges".
   */
  const { data, isLoading, error, refetch } = useQuery<IpdBillBundle>({
    queryKey: key,
    enabled: open && !!admission?.id,
    retry: 1,
    queryFn: () => {
      if (!admission?.id) throw new Error("Select an admission first");
      return ipdBillingService.load(admission.id);
    },
  });

  /** Configured hospital services staff can bill on demand (Billing Master). */
  const { data: tariff = [] } = useQuery({
    queryKey: ["billing-master", "active"],
    enabled: open,
    queryFn: () => billingMasterService.list({ activeOnly: true }),
  });
  const billableServices = useMemo(
    () => tariff.filter((t) => isInForce(t) && !t.autoDaily && t.itemType !== "INVENTORY_ITEM"),
    [tariff],
  );
  const selectedService = billableServices.find((s) => s.id === serviceForm.masterId);

  const [syncing, setSyncing] = useState(false);
  const [sourceErrors, setSourceErrors] = useState<Partial<Record<ChargeSource, string>>>({});

  const collect = useCallback(
    async (only?: readonly ChargeSource[]) => {
      if (!admission || !data?.bill) return false;
      if (data.bill.finalizedAt || data.bill.status === "CANCELLED") return true;
      setSyncing(true);
      try {
        const { charges, settlements, errors, loaded } = await collectSourceCharges(
          {
            id: admission.id,
            patientId: admission.patientId || undefined,
            patientName: admission.patientName,
            registrationNumber: admission.registrationNumber,
            admissionDate: admission.admissionDate,
            dischargeDate: admission.dischargeDate,
            wardName: admission.wardName,
            bedNumber: admission.bedNumber,
          },
          { wardChargePerDay, only },
        );
        setSourceErrors((prev) => {
          const next = { ...prev };
          for (const s of only || CHARGE_SOURCES) delete next[s];
          return { ...next, ...errors };
        });
        // Reconcile ONLY the sources that were read successfully: this retires
        // charges whose source transaction was cancelled and re-reads money
        // collected at other counters, while a failed source can never wipe
        // the charges and payments it previously imported.
        await ipdBillingService.syncCharges(data.bill.id, charges, settlements, loaded);
        await refetch();
        return Object.keys(errors).length === 0;
      } catch (e: any) {
        toast.error(e?.message || "Could not refresh charges");
        return false;
      } finally {
        setSyncing(false);
      }
    },
    [admission, data?.bill, wardChargePerDay, refetch],
  );

  // Auto-collect once per opened admission — no manual Sync needed.
  const collectedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!open) { collectedFor.current = null; return; }
    const billId = data?.bill?.id;
    if (!billId || collectedFor.current === billId) return;
    collectedFor.current = billId;
    collect();
  }, [open, data?.bill?.id, collect]);

  const bill = data?.bill;
  const items = useMemo(() => (data?.items || []).filter((i) => !i.cancelledAt), [data]);
  const payments = data?.payments || [];
  const settledAtSource = payments.filter((p) => p.paymentMode?.startsWith("Collected at"));
  const finalized = !!bill?.finalizedAt;
  const locked = finalized || bill?.status === "CANCELLED";
  const dischargedAt = admission?.dischargeDate || null;
  const isDischarged = !!dischargedAt || admission?.status === "Discharged";
  /** Discharged patient whose bill was never finalised — controlled exception path. */
  const postDischargeDraft = isDischarged && !!bill && !finalized && bill.status !== "CANCELLED";
  const failedSources = Object.entries(sourceErrors) as [ChargeSource, string][];



  const grouped = useMemo(() => {
    const map = new Map<string, IpdBillItem[]>();
    for (const i of items) map.set(i.category, [...(map.get(i.category) || []), i]);
    return BILL_CATEGORIES.filter((c) => map.has(c)).map((c) => ({
      category: c as string,
      items: map.get(c) || [],
      subtotal: (map.get(c) || []).reduce((s, i) => s + i.total, 0),
    }));
  }, [items]);

  const lengthOfStay = useMemo(() => {
    if (!admission) return "—";
    const start = new Date(admission.admissionDate).getTime();
    const end = new Date(admission.dischargeDate || Date.now()).getTime();
    const days = Math.max(1, Math.ceil((end - start) / 86400000));
    return `${days} day${days > 1 ? "s" : ""}`;
  }, [admission]);

  const run = async (fn: () => Promise<any>, okMsg: string) => {
    if (actionInFlight.current || !bill?.id || !admission?.id) return false;
    actionInFlight.current = true;
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: key });
      await refetch();
      toast.success(okMsg);
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Action failed");
      return false;
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  };

  const buildDoc = (): IpdBillDoc | null => {
    if (!bill || !admission) return null;
    return {
      billNo: bill.billNo || "DRAFT",
      billDate: istDisplayDate(bill.finalizedAt || new Date()),
      status: bill.status,
      patientName: admission.patientName,
      registrationNumber: admission.registrationNumber,
      ipdNumber: admission.admissionNumber || admission.id.slice(0, 8).toUpperCase(),
      ageGender: `${admission.age ?? "—"} / ${admission.gender || "—"}`,
      doctorName: admission.admittingDoctor || "—",
      department: admission.department || "—",
      ward: admission.wardName || "—",
      bed: admission.bedNumber || "—",
      admissionDateTime: istDisplayDateTime(admission.admissionDate),
      dischargeDateTime: admission.dischargeDate ? istDisplayDateTime(admission.dischargeDate) : "—",
      lengthOfStay,
      lines: items.map((i) => ({ category: i.category, description: i.description, qty: i.quantity, unitPrice: i.unitPrice, total: i.total })),
      gross: bill.grossTotal,
      discount: bill.discountAmount,
      tax: bill.taxAmount,
      net: bill.netTotal,
      advance: bill.advanceTotal,
      paid: bill.paidTotal,
      balance: bill.balanceDue,
      refund: bill.refundDue,
      payments: payments.map((p) => ({
        mode: p.paymentMode, amount: p.amount, referenceNo: p.referenceNo,
        paidAt: istDisplayDateTime(p.paidAt), kind: p.kind,
      })),
    };
  };

  const handlePrint = () => {
    const doc = buildDoc();
    if (doc) printHtmlDocument(buildIpdBillHtml(profile, doc), { title: `IPD Bill ${doc.billNo}` });
  };
  const handlePdf = async () => {
    const doc = buildDoc();
    if (!doc) return;
    try { await downloadIpdBillPdf(profile, doc); } catch { toast.error("Could not generate the PDF"); }
  };

  const splitTotal = splits.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  const submitPayment = async () => {
    if (!bill?.id || !admission?.id || actionInFlight.current) return;
    const rows = splits
      .filter((r) => Number(r.amount) > 0)
      .map((r) => ({ mode: r.mode, amount: Number(r.amount), reference_no: r.reference_no || undefined }));
    if (!rows.length) return toast.error("Enter at least one payment amount");
    const missingRef = rows.find((r) => MODES_NEEDING_REF.includes(r.mode) && !r.reference_no);
    if (missingRef) return toast.error(`${missingRef.mode} needs a transaction / reference number`);
    const total = rows.reduce((s, r) => s + r.amount, 0);
    let allowExcess = paymentKind === "advance";
    if (paymentKind === "payment" && bill && total > bill.balanceDue + 0.01) {
      const excess = total - bill.balanceDue;
      const keep = window.confirm(
        `Payment exceeds the current balance by ${money(excess)}. Record the extra amount as an advance?`,
      );
      if (!keep) return;
      allowExcess = true;
    }
    const signature = JSON.stringify([bill.id, paymentKind, rows, allowExcess]);
    if (paymentRetry.current && paymentRetry.current.signature !== signature) {
      toast.error("Verify the previous payment in the ledger before changing a failed payment request");
      return;
    }
    if (!paymentRetry.current) paymentRetry.current = { signature, key: crypto.randomUUID() };
    const retryKey = paymentRetry.current.key;
    const ok = await run(
      () => ipdBillingService.addPayment(bill.id, paymentKind, rows, allowExcess, retryKey),
      "Payment recorded",
    );

    if (ok) { paymentRetry.current = null; setShowPayment(false); setSplits([{ mode: "Cash", amount: "", reference_no: "" }]); }
  };

  const [finalizing, setFinalizing] = useState(false);

  /**
   * Generates the final bill. Idempotent by construction: the button is locked
   * while running and the RPC returns the existing final bill instead of
   * creating a second one.
   */
  const finalizeBill = async () => {
    if (!bill || finalizing || busy) return;
    setFinalizing(true);
    try {
      // Always finalise on the latest ledger — ward, pharmacy, diagnostics,
      // procedures, services, discounts, advances and payments.
      const sourcesReady = await collect();
      const fresh = (await refetch()).data?.bill;
      if (fresh?.finalizedAt) {
        toast.info(`Final bill ${fresh.billNo} already exists — opening it.`);
        return;
      }
      if (!sourcesReady) {
        toast.error("Some charge sources failed to load. Retry them before finalising.");
        return;
      }
      const due = fresh?.balanceDue ?? bill.balanceDue;
      if (due > 0 && !window.confirm(`Balance due of ${money(due)} is unpaid. Finalise anyway?`)) return;
      const res: any = await ipdBillingService.finalize(bill.id);
      await qc.invalidateQueries({ queryKey: key });
      await refetch();
      toast.success(
        res?.already_finalized
          ? "This bill was already finalised — showing the existing final bill."
          : postDischargeDraft
            ? "Final bill generated after discharge and locked"
            : "Final bill generated and locked",
      );
    } catch (err: any) {
      toast.error(err?.message || "Could not generate the final bill");
    } finally {
      setFinalizing(false);
    }
  };



  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-primary" /> IPD Billing
              {bill && <Badge variant="outline" className={cn("ml-1", statusStyles[bill.status])}>{bill.status}</Badge>}
              {bill?.billNo && <span className="text-xs font-normal text-muted-foreground">Bill No. {bill.billNo}</span>}
            </DialogTitle>
          </DialogHeader>

          {!admission ? (
            <p className="text-sm text-muted-foreground">No admission selected.</p>
          ) : (
            <div className="space-y-4">
              {/* 0. Post-discharge exception banner — billing stays open, never blocked */}
              {postDischargeDraft && (
                <div className="rounded-lg border-2 border-warning/40 bg-warning/10 p-3 space-y-1">
                  <p className="text-sm font-bold tracking-wide text-warning flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4" /> PATIENT DISCHARGED
                  </p>
                  <p className="text-xs text-foreground">
                    Discharge Date: <span className="font-semibold">{dischargedAt ? istDisplayDateTime(dischargedAt) : "—"}</span>
                    {"  •  "}Bill Status: <span className="font-semibold">DRAFT</span>
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Review charges, payments and discount, then finalise. The audit trail will record
                    “Final bill generated after discharge.”
                  </p>
                </div>
              )}

              {finalized && (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 text-primary" />
                  <span>
                    Final bill <span className="font-semibold">{bill?.billNo}</span> generated{" "}
                    {bill?.finalizedAt ? istDisplayDateTime(bill.finalizedAt) : "—"}
                    {bill?.finalizedByName ? ` by ${bill.finalizedByName}` : ""}. Entries are locked — use a
                    recorded adjustment for any change.
                  </span>
                </div>
              )}

              {/* 1. Patient header */}

              <div className="rounded-lg border border-border bg-muted/30 p-3 grid grid-cols-2 md:grid-cols-4 gap-y-2 gap-x-4 text-sm">
                <Field label="Patient" value={admission.patientName} strong />
                <Field label="UHID" value={admission.registrationNumber} />
                <Field label="IPD No." value={admission.id.slice(0, 8).toUpperCase()} />
                <Field label="Doctor" value={admission.admittingDoctor || "—"} />
                <Field label="Department" value={admission.department || "—"} />
                <Field label="Ward / Bed" value={`${admission.wardName || "—"} / ${admission.bedNumber || "—"}`} />
                <Field label="Admitted" value={istDisplayDateTime(admission.admissionDate)} />
                <Field label="Discharged" value={admission.dischargeDate ? istDisplayDateTime(admission.dischargeDate) : "—"} />
                <Field label="Length of stay" value={lengthOfStay} />
                <Field label="Billing status" value={bill?.status || "—"} />
              </div>

              {/* 2. Running charges */}
              <div className="rounded-lg border border-border">
                <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                  <p className="text-sm font-semibold">
                    Running IPD bill
                    {syncing && <span className="ml-2 text-[11px] font-normal text-muted-foreground">refreshing charges…</span>}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" disabled={syncing || isLoading || busy} onClick={() => { refetch(); collect(); }}>
                      <RefreshCw className={cn("h-3.5 w-3.5 mr-1", (syncing || isLoading) && "animate-spin")} /> Refresh charges
                    </Button>
                    {!locked && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setShowService(true)}>
                          <Plus className="h-3.5 w-3.5 mr-1" /> Add Other Service
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setShowCustom(true)}>
                          <Plus className="h-3.5 w-3.5 mr-1" /> Manual custom charge
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {/* Partial failures — other charges stay visible */}
                {failedSources.length > 0 && (
                  <div className="mx-3 mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-2 space-y-1">
                    {failedSources.map(([src]) => (
                      <div key={src} className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1 text-destructive">
                          <AlertTriangle className="h-3.5 w-3.5" /> {src} charges could not be loaded.
                        </span>
                        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={syncing} onClick={() => collect([src])}>
                          Retry {src}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                {error && !bill ? (
                  <div className="p-6 text-center text-sm space-y-2">
                    <p className="text-destructive">The bill could not be opened.</p>
                    <Button size="sm" variant="outline" onClick={() => refetch()}>Try again</Button>
                  </div>
                ) : grouped.length === 0 ? (
                  <p className="p-6 text-center text-sm text-muted-foreground">
                    {isLoading || syncing
                      ? "Collecting charges from Pharmacy, Diagnostics, Procedures and Ward…"
                      : "No billable charges recorded yet for this admission."}
                  </p>
                ) : (

                  <Accordion type="multiple" className="px-3">
                    {grouped.map((g) => (
                      <AccordionItem key={g.category} value={g.category}>
                        <AccordionTrigger className="text-sm py-2.5">
                          <span className="flex-1 text-left">{g.category} <span className="text-muted-foreground">({g.items.length})</span></span>
                          <span className="font-semibold mr-2">{money(g.subtotal)}</span>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div className="space-y-1">
                            {g.items.map((i) => (
                              <div key={i.id} className="flex items-center gap-2 text-sm border-b border-border/60 py-1.5">
                                <div className="flex-1 min-w-0">
                                  <p className="truncate">{i.description}</p>
                                  <p className="text-[11px] text-muted-foreground">
                                    {i.sourceModule} • {istDisplayDate(i.occurredAt)}
                                    {i.isCustom && i.createdByName ? ` • added by ${i.createdByName}` : ""}
                                    {i.note ? ` • ${i.note}` : ""}
                                  </p>
                                </div>
                                <span className="text-muted-foreground w-24 text-right">{i.quantity} × {money(i.unitPrice)}</span>
                                <span className="font-medium w-24 text-right">{money(i.total)}</span>
                                {!locked && (
                                  <Button
                                    size="icon" variant="ghost" className="h-7 w-7"
                                    onClick={() => {
                                      const reason = window.prompt("Reason for removing this charge?");
                                      if (reason) run(() => ipdBillingService.removeCharge(i.id, reason), "Charge removed");
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                  </Button>
                                )}
                              </div>
                            ))}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                )}
              </div>

              {/* 3. Advances & payments */}
              <div className="rounded-lg border border-border p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold flex items-center gap-2"><Wallet className="h-4 w-4 text-primary" /> Advance / Payments</p>
                  {!locked || bill?.balanceDue ? (
                    <Button size="sm" variant="outline" onClick={() => { setPaymentKind("payment"); setShowPayment(true); }}>
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add payment
                    </Button>
                  ) : null}
                </div>
                {settledAtSource.length > 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    {settledAtSource.length} amount(s) were already collected at the source counter (Pharmacy / Diagnostics / OPD / Day Care) and are adjusted below — the patient is not charged twice.
                  </p>
                )}
                {payments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No advance or payment recorded yet.</p>
                ) : (
                  payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-sm border-b border-border/60 py-1">
                      <div>
                        <span className="font-medium">{p.kind === "advance" ? "Advance" : "Payment"}</span>{" "}
                        <span className="text-muted-foreground">
                          {p.paymentMode}{p.referenceNo ? ` • ${p.referenceNo}` : ""} • {istDisplayDateTime(p.paidAt)}
                          {p.receivedByName ? ` • ${p.receivedByName}` : ""}
                        </span>
                      </div>
                      <span className="font-medium">{money(p.amount)}</span>
                    </div>
                  ))
                )}
                {!locked && (
                  <Button size="sm" variant="ghost" onClick={() => { setPaymentKind("advance"); setShowPayment(true); }}>
                    <Plus className="h-3.5 w-3.5 mr-1" /> Record advance
                  </Button>
                )}
              </div>

              {/* 4. Totals */}
              {bill && (
                <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-3 text-sm space-y-1">
                  <Row label="Gross Total" value={money(bill.grossTotal)} />
                  <Row
                    label={`Discount${bill.discountType === "percent" ? ` (${bill.discountValue}%)` : ""}`}
                    value={`- ${money(bill.discountAmount)}`}
                    action={!locked ? <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => setShowDiscount(true)}><Percent className="h-3 w-3 mr-1" /> {bill.discountAmount ? "Edit" : "Add"}</Button> : undefined}
                  />
                  {bill.taxAmount > 0 && <Row label={`Tax (${bill.taxRate}%)`} value={money(bill.taxAmount)} />}
                  <Row label="Net Bill" value={money(bill.netTotal)} strong />
                  <Row label="Advance Adjusted" value={money(bill.advanceTotal)} />
                  <Row label="Total Paid" value={money(bill.paidTotal)} />
                  {bill.refundDue > 0
                    ? <Row label="Refund Due" value={money(bill.refundDue)} strong tone="warning"
                        action={bill.status !== "CANCELLED" ? <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => setShowRefund(true)}>Refund</Button> : undefined} />
                    : <Row label="Balance Due" value={money(bill.balanceDue)} strong tone={bill.balanceDue > 0 ? "danger" : "success"} />}
                  {bill.lastSyncedAt && (
                    <p className="text-[11px] text-muted-foreground pt-1">
                      Charges reconciled with all modules on {istDisplayDateTime(bill.lastSyncedAt)}
                    </p>
                  )}
                  {bill.discountReason && (
                    <p className="text-[11px] text-muted-foreground pt-1">
                      Discount reason: {bill.discountReason}{bill.discountByName ? ` • by ${bill.discountByName}` : ""}
                      {bill.discountApprovedBy ? ` • approved by ${bill.discountApprovedBy}` : ""}
                    </p>
                  )}
                  {bill.finalizedAt && (
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1 pt-1">
                      <Lock className="h-3 w-3" /> Finalised {istDisplayDateTime(bill.finalizedAt)}
                      {bill.finalizedByName ? ` by ${bill.finalizedByName}` : ""}
                    </p>
                  )}
                  {bill.cancelledAt && (
                    <p className="text-[11px] text-destructive pt-1">Cancelled: {bill.cancelReason}</p>
                  )}
                </div>
              )}

              <Button size="sm" variant="ghost" onClick={() => setShowAudit((v) => !v)}>
                <History className="h-3.5 w-3.5 mr-1" /> {showAudit ? "Hide" : "View"} audit trail
              </Button>
              {showAudit && (
                <div className="rounded-lg border border-border p-3 space-y-1 max-h-52 overflow-y-auto">
                  {(data?.audit || []).map((a) => (
                    <div key={a.id} className="text-[11px] text-muted-foreground flex justify-between gap-3">
                      <span>{a.action.split("_").join(" ")}{a.actorName ? ` • ${a.actorName}` : ""}</span>
                      <span>{istDisplayDateTime(a.createdAt)}</span>
                    </div>
                  ))}
                  {!(data?.audit || []).length && <p className="text-xs text-muted-foreground">No activity yet.</p>}
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
            {bill && !locked && (
              <>
                <Button variant="outline" disabled={busy || finalizing} onClick={() => setShowCancel(true)}>
                  <X className="h-3.5 w-3.5 mr-1" /> Cancel bill
                </Button>
                <Button disabled={busy || finalizing || !items.length} onClick={finalizeBill}>
                  <ShieldCheck className="h-3.5 w-3.5 mr-1" />
                  {finalizing ? "Finalising…" : postDischargeDraft ? "Finalize & Generate Final Bill" : "Generate final bill"}
                </Button>
              </>
            )}
            {bill && finalized && bill.status !== "CANCELLED" && (
              <Button variant="outline" disabled={busy} onClick={() => setShowAdjust(true)}>
                <Percent className="h-3.5 w-3.5 mr-1" /> Recorded adjustment
              </Button>
            )}
            {bill && (
              <>
                <Button variant="outline" onClick={handlePrint}>
                  <Printer className="h-3.5 w-3.5 mr-1" /> Print {finalized ? "final bill" : "draft"}
                </Button>
                <Button variant="outline" onClick={handlePdf}><Download className="h-3.5 w-3.5 mr-1" /> Download PDF</Button>
              </>
            )}

          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add a service configured in the Billing Master */}
      <Dialog open={showService} onOpenChange={setShowService}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add other service</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Service (from Billing Master)</Label>
              <Select value={serviceForm.masterId} onValueChange={(v) => setServiceForm({ ...serviceForm, masterId: v })}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select a configured service" /></SelectTrigger>
                <SelectContent>
                  {billableServices.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name} — {money(s.defaultRate)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {billableServices.length === 0 && (
                <p className="text-[11px] text-muted-foreground mt-1">
                  No services configured yet. Add them in Hospital Setup → Billing Master.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label className="text-xs">Quantity</Label>
                <Input className="h-9" type="number" min="0" value={serviceForm.quantity} onChange={(e) => setServiceForm({ ...serviceForm, quantity: e.target.value })} /></div>
              <div><Label className="text-xs">Rate (₹)</Label>
                <Input className="h-9" value={selectedService ? selectedService.defaultRate : ""} readOnly disabled /></div>
            </div>
            <p className="text-sm">Total: <span className="font-semibold">{money((Number(serviceForm.quantity) || 0) * (selectedService?.defaultRate || 0))}</span></p>
            <div><Label className="text-xs">Note (optional)</Label>
              <Textarea rows={2} value={serviceForm.note} onChange={(e) => setServiceForm({ ...serviceForm, note: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowService(false)}>Cancel</Button>
            <Button
              disabled={busy || !selectedService || !(Number(serviceForm.quantity) > 0)}
              onClick={async () => {
                if (!bill?.id) return;
                const ok = await run(() => ipdBillingService.addServiceCharge(bill.id, {
                  masterId: serviceForm.masterId,
                  quantity: Number(serviceForm.quantity) || 1,
                  note: serviceForm.note.trim() || undefined,
                }), "Service added to bill");
                if (ok) { setShowService(false); setServiceForm({ masterId: "", quantity: "1", note: "" }); }
              }}
            >Add service</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manual custom charge — for exceptional, unconfigured charges only */}
      <Dialog open={showCustom} onOpenChange={setShowCustom}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add custom charge</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Category</Label>
              <Select value={customForm.category} onValueChange={(v) => setCustomForm({ ...customForm, category: v })}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>{BILL_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label className="text-xs">Description</Label>
              <Input className="h-9" value={customForm.description} onChange={(e) => setCustomForm({ ...customForm, description: e.target.value })} placeholder="Attendant meal" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label className="text-xs">Quantity</Label>
                <Input className="h-9" type="number" min="0" value={customForm.quantity} onChange={(e) => setCustomForm({ ...customForm, quantity: e.target.value })} /></div>
              <div><Label className="text-xs">Unit price (₹)</Label>
                <Input className="h-9" type="number" min="0" value={customForm.unitPrice} onChange={(e) => setCustomForm({ ...customForm, unitPrice: e.target.value })} /></div>
            </div>
            <p className="text-sm">Total: <span className="font-semibold">{money((Number(customForm.quantity) || 0) * (Number(customForm.unitPrice) || 0))}</span></p>
            <div><Label className="text-xs">Note / reason (optional)</Label>
              <Textarea rows={2} value={customForm.note} onChange={(e) => setCustomForm({ ...customForm, note: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCustom(false)}>Cancel</Button>
            <Button
              disabled={busy || !bill?.id || !admission?.id || isDischarged || locked || !customForm.description.trim() || !(Number(customForm.quantity) > 0) || !(Number(customForm.unitPrice) >= 0)}
              onClick={async () => {
                if (!bill?.id || !admission?.id) { toast.error("Select the current admission bill before adding a charge"); return; }
                const ok = await run(() => ipdBillingService.addCustomCharge(bill.id, {
                  category: customForm.category,
                  description: customForm.description.trim(),
                  quantity: Number(customForm.quantity) || 1,
                  unitPrice: Number(customForm.unitPrice) || 0,
                  note: customForm.note.trim() || undefined,
                }), "Custom charge added");
                if (ok) { setShowCustom(false); setCustomForm({ category: "Other Charges", description: "", quantity: "1", unitPrice: "", note: "" }); }
              }}
            >Add charge</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Discount */}
      <Dialog open={showDiscount} onOpenChange={setShowDiscount}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Apply discount</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Type</Label>
                <Select value={discountForm.type} onValueChange={(v: any) => setDiscountForm({ ...discountForm, type: v })}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="amount">Fixed amount (₹)</SelectItem>
                    <SelectItem value="percent">Percentage (%)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label className="text-xs">Value</Label>
                <Input className="h-9" type="number" min="0" value={discountForm.value} onChange={(e) => setDiscountForm({ ...discountForm, value: e.target.value })} /></div>
            </div>
            <div><Label className="text-xs">Reason</Label>
              <Input className="h-9" value={discountForm.reason} onChange={(e) => setDiscountForm({ ...discountForm, reason: e.target.value })} placeholder="Management approval / staff concession" /></div>
            <div><Label className="text-xs">Approved by (if required)</Label>
              <Input className="h-9" value={discountForm.approvedBy} onChange={(e) => setDiscountForm({ ...discountForm, approvedBy: e.target.value })} /></div>
            <p className="text-[11px] text-muted-foreground">Discount can never exceed the gross charges on this bill.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDiscount(false)}>Cancel</Button>
            <Button
              disabled={busy || !discountForm.reason.trim()}
              onClick={async () => {
                if (!bill?.id) return;
                const ok = await run(() => ipdBillingService.setDiscount(bill.id, {
                  type: discountForm.type,
                  value: Number(discountForm.value) || 0,
                  reason: discountForm.reason.trim(),
                  approvedBy: discountForm.approvedBy.trim() || undefined,
                }), "Discount applied");
                if (ok) setShowDiscount(false);
              }}
            >Apply</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payment / advance */}
      <Dialog open={showPayment} onOpenChange={setShowPayment}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{paymentKind === "advance" ? "Record advance" : "Collect payment"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {bill && paymentKind === "payment" && (
              <p className="text-sm">Balance due: <span className="font-semibold">{money(bill.balanceDue)}</span></p>
            )}
            {splits.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-end">
                <div className="col-span-4">
                  <Label className="text-xs">Mode</Label>
                  <Select value={row.mode} onValueChange={(v) => setSplits(splits.map((r, i) => (i === idx ? { ...r, mode: v } : r)))}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>{IPD_PAYMENT_MODES.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="col-span-3">
                  <Label className="text-xs">Amount</Label>
                  <Input className="h-9" type="number" min="0" value={row.amount}
                    onChange={(e) => setSplits(splits.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r)))} />
                </div>
                <div className="col-span-4">
                  <Label className="text-xs">Reference no.</Label>
                  <Input className="h-9" disabled={row.mode === "Cash"} value={row.reference_no}
                    onChange={(e) => setSplits(splits.map((r, i) => (i === idx ? { ...r, reference_no: e.target.value } : r)))} />
                </div>
                <div className="col-span-1">
                  {splits.length > 1 && (
                    <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => setSplits(splits.filter((_, i) => i !== idx))}>
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setSplits([...splits, { mode: "Cash", amount: "", reference_no: "" }])}>
              <Plus className="h-3.5 w-3.5 mr-1" /> Split payment
            </Button>
            <p className="text-sm">Total: <span className="font-semibold">{money(splitTotal)}</span></p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPayment(false)}>Cancel</Button>
            <Button disabled={busy || splitTotal <= 0} onClick={submitPayment}>Record</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* Refund — reason mandatory, written to the audit trail */}
      <Dialog open={showRefund} onOpenChange={setShowRefund}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Record refund</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {bill && (
              <p className="text-sm">
                Received on this bill: <span className="font-semibold">{money(bill.advanceTotal + bill.paidTotal)}</span>
                {bill.refundDue > 0 && <> • Refund due: <span className="font-semibold">{money(bill.refundDue)}</span></>}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Amount</Label>
                <Input className="h-9" type="number" min="0" value={refundForm.amount}
                  onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} />
              </div>
              <div>
                <Label className="text-xs">Mode</Label>
                <Select value={refundForm.mode} onValueChange={(v) => setRefundForm({ ...refundForm, mode: v })}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>{IPD_PAYMENT_MODES.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Reference no. (optional)</Label>
              <Input className="h-9" value={refundForm.reference_no}
                onChange={(e) => setRefundForm({ ...refundForm, reference_no: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Reason *</Label>
              <Textarea rows={2} value={refundForm.reason}
                onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
                placeholder="Why is this money being returned?" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRefund(false)}>Close</Button>
            <Button
              disabled={busy || !(Number(refundForm.amount) > 0) || !refundForm.reason.trim()}
              onClick={async () => {
                if (!bill?.id) return;
                const ok = await run(
                  () => ipdBillingService.addRefund(bill.id, {
                    amount: Number(refundForm.amount), mode: refundForm.mode,
                    reason: refundForm.reason.trim(), referenceNo: refundForm.reference_no.trim() || undefined,
                  }),
                  "Refund recorded",
                );
                if (ok) { setShowRefund(false); setRefundForm({ amount: "", mode: "Cash", reference_no: "", reason: "" }); }
              }}
            >Record refund</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel bill */}
      <Dialog open={showCancel} onOpenChange={setShowCancel}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Cancel this bill?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The bill is marked cancelled with your reason. Charges and payments stay on record for audit.</p>
          <Textarea rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Reason for cancellation" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCancel(false)}>Keep bill</Button>
            <Button
              variant="destructive" disabled={busy || !cancelReason.trim()}
              onClick={async () => {
                if (!bill?.id) return;
                const ok = await run(() => ipdBillingService.cancel(bill.id, cancelReason.trim()), "Bill cancelled");
                if (ok) { setShowCancel(false); setCancelReason(""); }
              }}
            >Cancel bill</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Controlled post-finalisation adjustment — appends, never overwrites */}
      <Dialog open={showAdjust} onOpenChange={setShowAdjust}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Recorded adjustment on final bill</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-[11px] text-muted-foreground">
              The finalised bill {bill?.billNo} is never edited. A signed adjustment line is appended with your
              reason, name and time, and is visible in the audit trail. Use a negative amount for a credit.
            </p>
            <div>
              <Label className="text-xs">Category</Label>
              <Select value={adjustForm.category} onValueChange={(v) => setAdjustForm({ ...adjustForm, category: v })}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>{BILL_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label className="text-xs">Description</Label>
              <Input className="h-9" value={adjustForm.description} placeholder="Missed oxygen charge / billing correction"
                onChange={(e) => setAdjustForm({ ...adjustForm, description: e.target.value })} /></div>
            <div><Label className="text-xs">Amount (₹) — negative for a credit</Label>
              <Input className="h-9" type="number" value={adjustForm.amount}
                onChange={(e) => setAdjustForm({ ...adjustForm, amount: e.target.value })} /></div>
            <div><Label className="text-xs">Reason (mandatory)</Label>
              <Textarea rows={2} value={adjustForm.reason}
                onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdjust(false)}>Cancel</Button>
            <Button
              disabled={busy || !adjustForm.reason.trim() || !adjustForm.description.trim() || !Number(adjustForm.amount)}
              onClick={async () => {
                if (!bill?.id) return;
                const ok = await run(() => ipdBillingService.postFinalAdjustment(bill.id, {
                  category: adjustForm.category,
                  description: adjustForm.description.trim(),
                  amount: Number(adjustForm.amount),
                  reason: adjustForm.reason.trim(),
                }), "Adjustment recorded on the final bill");
                if (ok) { setShowAdjust(false); setAdjustForm({ category: "Other Charges", description: "", amount: "", reason: "" }); }
              }}
            >Record adjustment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>

  );
}

const Field = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div>
    <p className="text-[10px] uppercase text-muted-foreground">{label}</p>
    <p className={cn("truncate", strong ? "font-semibold" : "")}>{value}</p>
  </div>
);

const Row = ({ label, value, strong, tone, action }: { label: string; value: string; strong?: boolean; tone?: "success" | "danger" | "warning"; action?: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-2">
    <span className={cn(strong && "font-semibold")}>{label}</span>
    <span className="flex items-center gap-1">
      {action}
      <span className={cn(
        strong ? "font-bold" : "font-medium",
        tone === "success" && "text-success",
        tone === "danger" && "text-destructive",
        tone === "warning" && "text-warning",
      )}>{value}</span>
    </span>
  </div>
);
