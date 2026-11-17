import { useState, useMemo, useEffect, useRef } from "react";
import { istDateStr } from "@/lib/datetime";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Pill, Search, ShoppingCart, Plus, Minus, Trash2, CreditCard,
  Banknote, FileText, User, Package, Printer, CheckCircle2, ClipboardList,

} from "lucide-react";
import { cn } from "@/lib/utils";
import { escapeHtml } from "@/lib/escapeHtml";
import { type ClinicPatient } from "@/data/mockClinicData";
import {
  type Medicine, type PharmacyOrderItem,
} from "@/data/mockPharmacyData";
import { usePatients } from "@/modules/patients/hooks";
import { useMedicines } from "@/modules/pharmacy/hooks";
import { pharmacyService } from "@/modules/pharmacy/services";
import { useAuth } from "@/contexts/AuthContext";
import { useHospitalProfile } from "@/modules/diagnostics/useHospitalProfile";
import { buildLetterhead, printHtmlDocument } from "@/lib/letterhead";
import { MedicineInputBar } from "@/components/pharmacy/MedicineInputBar";
import { PrescriptionOrderQueue } from "@/components/pharmacy/PrescriptionOrderQueue";
import { prescriptionOrderService, type PrescriptionOrder } from "@/modules/pharmacy/prescriptionOrders";
import { supabase } from "@/integrations/supabase/client";
import type { Medicine as DbMedicine, PharmacyOrder as SavedSale } from "@/modules/pharmacy/types";
import { eligibleBatch, fefoBatches, requestIdentity, clearRequestIdentity } from '@/modules/pharmacy/safety';
import { savedReceiptBody } from '@/modules/pharmacy/receipt';
type CartLine = PharmacyOrderItem & { prescriptionItemId?: string; originalSaleItemId?: string; returnCondition?: string; origNet?: number; origTax?: number; origQty?: number; priorReturned?: number };

type IssueType = "Direct Sale" | "IP Sale" | "IP Return" | "OP Sale" | "OP Return";
type OrderSource = "doctor" | "manual" | null;

const Pharmacy = () => {
  const { roles } = useAuth();
  const { data: hospitalProfile } = useHospitalProfile();
  const hospitalId = roles?.[0]?.hospital_id || "";
  const { data: dbPatients } = usePatients();
  const { data: dbMedicines, refetch: refetchMedicines } = useMedicines();

  const allPatients: ClinicPatient[] = useMemo(() =>
    (dbPatients || []).map((p: any) => ({
      id: p.id, registrationNumber: p.registrationNumber, name: p.name,
      mobile: p.mobile, gender: p.gender || "Male",
      age: p.age ?? (p.dob ? Math.floor((Date.now() - new Date(p.dob).getTime()) / (365.25 * 24 * 60 * 60 * 1000)) : null),
      lastVisit: "", totalVisits: 0, doctor: "", diagnosis: "", visitHistory: [],
    })),
  [dbPatients]);

  const allMedicines: Medicine[] = useMemo(() =>
    fefoBatches((dbMedicines || [])).map((m: any) => ({
      id: m.id, name: m.name, genericName: m.genericName || "",
      category: m.category || "", manufacturer: m.manufacturer || "",
      batchNo: m.batchNo || "", expiryDate: m.expiryDate || "",
      mrp: m.sellingPrice ?? 0, sellingPrice: m.sellingPrice, isActive:m.isActive, stock: m.stock || 0, unit: m.unit || "",
      hsnCode: m.hsnCode || "", gstPercent: m.gstPercent ?? 0,
    })),
  [dbMedicines]);

  const [issueType, setIssueType] = useState<IssueType>("OP Sale");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPatient, setSelectedPatient] = useState<ClinicPatient | null>(null);
  const [orderSource, setOrderSource] = useState<OrderSource>(null);
  const [orderItems, setOrderItems] = useState<CartLine[]>([]);
  const [medicineSearch, setMedicineSearch] = useState("");
  const [showPayment, setShowPayment] = useState(false);
  const [paymentMode, setPaymentMode] = useState<string>("");
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitLines, setSplitLines] = useState<{ mode: string; amount: number }[]>([]);
  const [orderCompleted, setOrderCompleted] = useState(false);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [directCustomer, setDirectCustomer] = useState({ name: "", mobile: "" });
  const postingRef = useRef(false);
  const [posting, setPosting] = useState(false);
  const [savedSale, setSavedSale] = useState<SavedSale | null>(null);
  const [receiptId, setReceiptId] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [returnCondition, setReturnCondition] = useState('saleable');
  const [refundNow, setRefundNow] = useState(false);
  const [collectedAmount, setCollectedAmount] = useState<number | null>(null);
  const saleScope = `pharmacy:sale:${hospitalId}`;
  const [activeScanId, setActiveScanId] = useState<string>("");
  // Doctor prescription order currently being dispensed (stock deducts only on sale completion)
  const [activeRxOrder, setActiveRxOrder] = useState<PrescriptionOrder | null>(null);
  const [rxQueueToken, setRxQueueToken] = useState(0);

  // ─── Returns against a previous bill ───
  const [returnBills, setReturnBills] = useState<any[]>([]);
  const [loadingBills, setLoadingBills] = useState(false);
  const [selectedReturnBill, setSelectedReturnBill] = useState<string>("");

  // Search patients
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    return allPatients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.registrationNumber.toLowerCase().includes(q) ||
        p.mobile.includes(q)
    );
  }, [searchQuery, allPatients]);

  // Filtered medicines for manual add
  const filteredMedicines = useMemo(() => {
    if (!medicineSearch.trim()) return allMedicines;
    const q = medicineSearch.toLowerCase();
    return allMedicines.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.genericName || "").toLowerCase().includes(q) ||
        (m.category || "").toLowerCase().includes(q)
    );
  }, [medicineSearch, allMedicines]);

  // Calculations
  const isReturn = issueType.includes("Return");
  const isIP = issueType.startsWith("IP");
  const isDirectSale = issueType === "Direct Sale";
  const activeCustomerName = isDirectSale ? directCustomer.name.trim() : selectedPatient?.name || "";
  const activeCustomerMobile = isDirectSale ? directCustomer.mobile.trim() : selectedPatient?.mobile || "";
  const activeRegistration = isDirectSale ? "Direct Sale" : selectedPatient?.registrationNumber || "";

  // Mirror server posting math (per line, paise-rounded): discount first, GST on the discounted amount.
  const r2 = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100);
  const totalsPaise = orderItems.reduce((t, i) => {
    const sub = r2(i.amount);
    const disc = Math.round((sub * globalDiscount) / 100);
    const tax = Math.round(((sub - disc) * (Number(i.gstPercent) || 0)) / 100);
    return { sub: t.sub + sub, disc: t.disc + disc, tax: t.tax + tax };
  }, { sub: 0, disc: 0, tax: 0 });
  // Returns mirror the server's cumulative proration of the original line's net and tax.
  const returnPaise = orderItems.reduce((t, i) => {
    if (!i.originalSaleItemId || i.origNet == null || !i.origQty) return t;
    const before = i.priorReturned || 0, after = before + (i.quantity || 0);
    const net = r2((i.origNet * after) / i.origQty) - r2((i.origNet * before) / i.origQty);
    const tax = r2(((i.origTax || 0) * after) / i.origQty) - r2(((i.origTax || 0) * before) / i.origQty);
    return { net: t.net + net, tax: t.tax + tax, used: true };
  }, { net: 0, tax: 0, used: false });
  const useReturnMath = returnPaise.used;
  const subtotal = (useReturnMath ? returnPaise.net - returnPaise.tax : totalsPaise.sub) / 100;
  const gstAmount = (useReturnMath ? returnPaise.tax : totalsPaise.tax) / 100;
  const discountAmount = useReturnMath ? 0 : totalsPaise.disc / 100;
  const netAmount = useReturnMath ? returnPaise.net / 100 : (totalsPaise.sub - totalsPaise.disc + totalsPaise.tax) / 100;

  const PAYMENT_MODES = ["Cash", "UPI", "Card", "Credit"] as const;
  const paidTotal = Math.round(splitLines.reduce((s, l) => s + Math.round((Number(l.amount) || 0) * 100), 0)) / 100;
  const splitBalance = Math.round((netAmount - paidTotal) * 100) / 100;
  const paymentComplete = splitEnabled ? splitLines.length > 0 && splitLines.every(l => Number.isFinite(l.amount) && l.amount > 0) && paidTotal <= netAmount : !!paymentMode && (collectedAmount === null || (Number.isFinite(collectedAmount) && collectedAmount >= 0 && collectedAmount <= netAmount));

  const isReturnFlow = issueType.includes("Return");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!isReturnFlow || !selectedPatient) { setReturnBills([]); return; }
      setLoadingBills(true);
      try {
        const { data, error } = await supabase
          .from("pharmacy_orders")
          .select("id, invoice_no, issue_date, net_amount, issue_type, pharmacy_order_items(*)")
          .eq("registration_number", selectedPatient.registrationNumber)
          .eq("status", "Completed")
          .order("issue_date", { ascending: false })
          .limit(20);
        if (error) throw error;
        if (!cancelled) setReturnBills((data || []).filter((b: any) => !String(b.issue_type || "").includes("Return")));
      } catch {
        if (!cancelled) setReturnBills([]);
      } finally {
        if (!cancelled) setLoadingBills(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [isReturnFlow, selectedPatient?.registrationNumber]);

  const handleLoadReturnBill = async (billId: string) => {
    const bill = returnBills.find((b) => b.id === billId);
    if (!bill) return;
    const lineIds = (bill.pharmacy_order_items || []).map((it: any) => it.id);
    const prior: Record<string, number> = {};
    if (lineIds.length) {
      const { data: retRows, error: retErr } = await supabase.from("pharmacy_order_items").select("original_sale_item_id, quantity").in("original_sale_item_id", lineIds);
      if (retErr) { toast.error("Could not load earlier returns for this bill"); return; }
      for (const r of retRows || []) prior[(r as any).original_sale_item_id] = (prior[(r as any).original_sale_item_id] || 0) + Number((r as any).quantity || 0);
    }
    const items: CartLine[] = (bill.pharmacy_order_items || []).map((it: any) => ({
      originalSaleItemId:it.id,
      medicineId: it.medicine_id || "",
      medicineName: it.medicine_name,
      batchNo: it.batch_no || "",
      quantity: it.quantity,
      mrp: Number(it.mrp) || 0,
      discount: Number(it.discount) || 0,
      gstPercent: Number(it.gst_percent) || 0,
      amount: (Number(it.mrp) || 0) * (it.quantity || 0),
      origNet: it.net_amount == null ? undefined : Number(it.net_amount),
      origTax: it.tax_amount == null ? undefined : Number(it.tax_amount),
      origQty: Number(it.quantity) || 0,
      priorReturned: prior[it.id] || 0,
    }));
    setSelectedReturnBill(billId);
    setOrderItems(items);
    setOrderSource("manual");
    toast.success(`Loaded ${items.length} item(s) from ${bill.invoice_no || "previous bill"} — adjust quantities to return`);
  };

  const handleSelectPatient = (patient: ClinicPatient) => {
    setSelectedPatient(patient);
    setSearchQuery("");
    setOrderSource(null);
    setOrderItems([]);
    setShowPayment(false);
    setOrderCompleted(false);
    setPaymentMode("");
    setGlobalDiscount(0);
  };

  const handleNewOrder = () => {
    setOrderItems([]);
    setOrderSource("manual");
  };

  const findMedicineByName = (name: string) => {
    const n = (name || "").toLowerCase().trim();
    return (
      allMedicines.find((m) => m.name.toLowerCase() === n) ||
      allMedicines.find((m) => n.startsWith(m.name.toLowerCase()) || m.name.toLowerCase().startsWith(n)) ||
      null
    );
  };

  /** Loads a doctor's prescription order into the cart. No stock is deducted until the sale completes. */
  const handleDispenseRxOrder = async (order: PrescriptionOrder) => {
    // Hard guard — a finished or cancelled order can never be dispensed a second time.
    if (["Dispensed", "Completed", "Cancelled"].includes(order.status)) {
      toast.error(`This order is already ${order.status.toLowerCase()} and cannot be dispensed again`);
      setRxQueueToken((t) => t + 1);
      return;
    }
    // Pharmacy acknowledgement — locks ward-side cancellation for IPD orders.
    try { await prescriptionOrderService.accept(order.id); }
    catch(e:any) { toast.error(e?.message || 'Prescription acceptance failed'); setRxQueueToken(t=>t+1); return; }
    setRxQueueToken(t=>t+1);

    const patient = allPatients.find((p) => p.registrationNumber === order.registrationNumber) || null;
    // Prescription order details take precedence so age / gender / doctor are never blank.
    setSelectedPatient({
      ...(patient ?? { lastVisit: "", totalVisits: 0, visitHistory: [] }),
      id: patient?.id || order.patientId || order.id,
      registrationNumber: order.registrationNumber || patient?.registrationNumber || "",
      name: order.patientName || patient?.name || "",
      mobile: order.mobile || patient?.mobile || "",
      gender: order.gender || patient?.gender || "",
      age: order.age ?? patient?.age ?? null,
      doctor: order.doctorName || patient?.doctor || "",
      diagnosis: order.diagnosis || patient?.diagnosis || "",
    } as ClinicPatient);
    // Cancelled (e.g. out-of-stock) lines are never dispensed, billed or deducted.
    const items: PharmacyOrderItem[] = order.items
      .filter((pi) => pi.status !== "Cancelled")
      .map((pi) => {
        const med = (pi.medicineId && allMedicines.find((m) => m.id === pi.medicineId)) || findMedicineByName(pi.medicineName);
        // Only the remaining quantity is loaded — supports partial dispensing across visits.
        const remaining = Math.max((pi.quantity || 1) - (pi.quantityDispensed || 0), 0);
        const available = Math.max(Number(med?.stock ?? 0), 0);
        const qty = Math.max(Math.min(remaining, available), 0);
        return {
          prescriptionItemId:pi.id,
          medicineId: med?.id ?? "",
          medicineName: med?.name ?? pi.medicineName,
          batchNo: med?.batchNo ?? "",
          quantity: qty,
          mrp: med?.mrp ?? 0,
          discount: 0,
          gstPercent: med?.gstPercent ?? 0,
          amount: (med?.mrp ?? 0) * qty,
        };
      })
      .filter((i) => i.quantity > 0);
    const missing = items.filter((i) => !i.medicineId).map((i) => i.medicineName);
    setActiveRxOrder(order);
    setOrderItems(items);
    setOrderSource("doctor");
    setShowPayment(false);
    setOrderCompleted(false);
    setGlobalDiscount(0);
    setSearchQuery("");
    if (missing.length > 0) toast.warning(`Not found in inventory: ${missing.join(", ")}`);
    else toast.success(`Prescription loaded for ${order.patientName}`);
  };

  const handleStartDirectSale = () => {
    setSelectedPatient(null);
    setSearchQuery("");
    setOrderItems([]);
    setOrderSource("manual");
    setShowPayment(false);
    setOrderCompleted(false);
    setPaymentMode("Cash");
    setGlobalDiscount(0);
    setDirectCustomer({ name: "", mobile: "" });
  };

  const addMedicine = (med: Medicine) => {
    const existing = orderItems.find((i) => i.medicineId === med.id);
    if (existing) {
      setOrderItems((prev) =>
        prev.map((i) =>
          i.medicineId === med.id
            ? { ...i, quantity: i.quantity + 1, amount: i.mrp * (i.quantity + 1) }
            : i
        )
      );
    } else {
      setOrderItems((prev) => [
        ...prev,
        {
          medicineId: med.id,
          medicineName: med.name,
          batchNo: med.batchNo,
          quantity: 1,
          mrp: med.mrp,
          discount: 0,
          gstPercent: med.gstPercent,
          amount: med.mrp,
        },
      ]);
    }
  };

  const addMedicineFromSmart = (m: DbMedicine) => {
    const local = allMedicines.find((x) => x.id === m.id);
    if (local) addMedicine(local);
  };

  const addMedicineWithQty = (med: Medicine, qty: number) => {
    if (!eligibleBatch({...med,isActive:true}) || !Number.isInteger(qty) || qty<=0) { toast.error('Select an eligible batch and valid quantity'); return; }
    if (activeRxOrder) { toast.error('Only the loaded prescribed medicines can be dispensed'); return; }
    const existing = orderItems.find((i) => i.medicineId === med.id);
    const stock = med.stock ?? 0;
    const current = existing?.quantity || 0;
    if (current + qty > stock) {
      toast.error(`Only ${Math.max(0, stock - current)} available for ${med.name} (stock ${stock})`);
      return;
    }
    if (existing) {
      setOrderItems((prev) =>
        prev.map((i) =>
          i.medicineId === med.id
            ? { ...i, quantity: i.quantity + qty, amount: i.mrp * (i.quantity + qty) }
            : i,
        ),
      );
    } else {
      setOrderItems((prev) => [
        ...prev,
        {
          medicineId: med.id,
          medicineName: med.name,
          batchNo: med.batchNo,
          quantity: qty,
          mrp: med.mrp,
          discount: 0,
          gstPercent: med.gstPercent,
          amount: med.mrp * qty,
        },
      ]);
    }
  };

  const updateItemQty = (medId: string, delta: number) => {
    setOrderItems((prev) =>
      prev
        .map((i) =>
          i.medicineId === medId
            ? { ...i, quantity: Math.max(0, i.quantity + delta), amount: i.mrp * Math.max(0, i.quantity + delta) }
            : i
        )
        .filter((i) => i.quantity > 0)
    );
  };

  const removeItem = (medId: string) => {
    setOrderItems((prev) => prev.filter((i) => i.medicineId !== medId));
  };

  const handleProceedToPayment = () => {
    if (isReturn && (!selectedReturnBill || !returnReason.trim())) { toast.error('Choose the original sale and enter a return reason'); return; }
    if (!Number.isFinite(globalDiscount) || globalDiscount<0 || globalDiscount>100) { toast.error('Discount must be between 0 and 100'); return; }
    if (isDirectSale && !directCustomer.name.trim()) {
      toast.error("Please enter customer name");
      return;
    }
    if (orderItems.length === 0) {
      toast.error("Add at least one medicine");
      return;
    }
    if (!isReturn && !paymentMode) setPaymentMode("Cash");
    if (splitEnabled && splitLines.length === 0) setSplitLines([{ mode: "Cash", amount: netAmount }]);
    setShowPayment(true);
  };

  const handleCompleteOrder = async () => {
    if (postingRef.current) return;
    if (isDirectSale && !directCustomer.name.trim()) { toast.error('Please enter customer name'); return; }
    if (!isReturn && !paymentComplete) { toast.error('Enter a valid collected amount and payment mode'); return; }
    if (isReturn && (!selectedReturnBill || !returnReason.trim())) { toast.error('Original sale and return reason are required'); return; }
    postingRef.current=true;setPosting(true);
    try {
      const payments = isReturn ? (refundNow && netAmount > 0 ? [{mode:'Cash',amount:netAmount}] : []) : splitEnabled ? splitLines.map(l => ({ ...l, amount: Math.round((Number(l.amount) || 0) * 100) / 100 })) : (paymentMode==='Credit' || collectedAmount===0 ? [] : [{mode:paymentMode,amount:Math.round((collectedAmount ?? netAmount) * 100) / 100}]);
      const customerName=isDirectSale ? directCustomer.name.trim() : selectedPatient?.name || '';
      const created=await pharmacyService.completeSale({
        hospital_id:hospitalId,patient_id:selectedPatient?.id || null,customer_name:customerName,patient_name:customerName,
        customer_mobile:isDirectSale ? directCustomer.mobile.trim() : selectedPatient?.mobile || '',sale_channel:isDirectSale ? 'Direct' : 'Patient',
        issue_type:isDirectSale ? 'OP Sale' : issueType,posting_request_id:requestIdentity(saleScope),
        prescription_order_id:activeRxOrder?.id || null,prescription_scan_id:activeScanId || null,
        original_sale_id:isReturn ? selectedReturnBill : null,return_reason:isReturn ? returnReason.trim() : null,
        discount_percent:globalDiscount,payments,
      } as any,orderItems.map(i=>({medicine_id:i.medicineId,quantity:i.quantity,prescription_item_id:i.prescriptionItemId || null,
        original_sale_item_id:i.originalSaleItemId || null,return_condition:isReturn ? returnCondition : null} as any)));
      // Once committed, never retry posting just because receipt read-back or refresh fails.
      sessionStorage.setItem(`pharmacy:last-receipt:${hospitalId}`,created.id);
      clearRequestIdentity(saleScope);setActiveRxOrder(null);setOrderCompleted(true);setSavedSale(created);
      setRxQueueToken(t=>t+1);
      try { setSavedSale(await pharmacyService.getSavedSale(created.id)); }
      catch { toast.warning('Sale confirmed; receipt details could not be loaded. Reprint by invoice ID.'); }
      void refetchMedicines();
      toast.success(isReturn ? (created.amountRefunded ? 'Return and refund recorded' : 'Return recorded; no money refunded') : 'Sale and dispensing confirmed');
    } catch(e:any) { toast.error(e?.message || 'Posting not confirmed; retry the same transaction'); }
    finally {postingRef.current=false;setPosting(false);}
  };

  const handleNewTransaction = () => {
    setSelectedPatient(null);
    setOrderSource(null);
    setOrderItems([]);
    setShowPayment(false);
    setOrderCompleted(false);
    setPaymentMode("");
    setSplitEnabled(false);
    setSplitLines([]);
    setSearchQuery("");
    setGlobalDiscount(0);
    setDirectCustomer({ name: "", mobile: "" });
    setActiveScanId("");
    setActiveRxOrder(null);
    setCollectedAmount(null);setSavedSale(null);setSelectedReturnBill('');setReturnReason('');setRefundNow(false);
    setRxQueueToken((t) => t + 1);
  };

  const handlePrintReceipt = async () => {
    const id=savedSale?.id || receiptId.trim() || sessionStorage.getItem(`pharmacy:last-receipt:${hospitalId}`);
    if (!id) {toast.error('Enter the saved invoice ID');return;}
    try {
      const sale=await pharmacyService.getSavedSale(id);
      const lh=buildLetterhead(hospitalProfile as any,{title:'Pharmacy Receipt',module:'pharmacy'});
      printHtmlDocument(`<html><head><title>Pharmacy ${escapeHtml(sale.invoiceNo)}</title><style>${lh.styles} table{width:100%;border-collapse:collapse}th,td{border:1px solid;padding:6px;text-align:left}</style></head><body><div class="lh-doc">${lh.header}${savedReceiptBody(sale)}${lh.footer}</div></body></html>`,{title:'Pharmacy Receipt'});
    } catch(e:any) {toast.error(e?.message || 'Saved invoice could not be read');}
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-xl font-display font-bold text-foreground flex items-center gap-2">
          <Pill className="h-5 w-5 text-primary" /> Pharmacy
        </h1>
        <p className="text-sm text-muted-foreground">Issue medicines, process prescriptions & manage returns</p>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <Input aria-label="Saved invoice ID" placeholder="Saved invoice ID" value={receiptId} onChange={e=>setReceiptId(e.target.value)} className="sm:max-w-xs" />
        <Button variant="outline" onClick={handlePrintReceipt}><Printer className="h-4 w-4 mr-2"/>Reprint last / saved receipt</Button>
      </div>
      {/* Issue Type Selector */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        {(["Direct Sale", "IP Sale", "IP Return", "OP Sale", "OP Return"] as IssueType[]).map((type) => {
          const isActive = issueType === type;
          const isReturnType = type.includes("Return");
          const isDirectType = type === "Direct Sale";
          return (
            <button
              key={type}
              onClick={() => { setIssueType(type); type === "Direct Sale" ? handleStartDirectSale() : handleNewTransaction(); }}
              className={cn(
                "rounded-xl border-2 p-4 text-center transition-all font-medium text-sm min-h-28",
                isActive
                  ? isDirectType
                    ? "border-success bg-success/5 text-success"
                    : isReturnType
                    ? "border-destructive bg-destructive/5 text-destructive"
                    : "border-primary bg-primary/5 text-primary"
                  : "border-border bg-card text-muted-foreground hover:border-muted-foreground/40"
              )}
            >
              <div className="flex items-center justify-center gap-2 mb-1">
                {isReturnType ? <Package className="h-4 w-4" /> : isDirectType ? <Banknote className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
                {type}
              </div>
              <p className="text-xs opacity-70">
                {type === "Direct Sale" && "Walk-in pharmacy counter sale"}
                {type === "IP Sale" && "In-Patient Medicine Issue"}
                {type === "IP Return" && "In-Patient Medicine Return"}
                {type === "OP Sale" && "Out-Patient Medicine Issue"}
                {type === "OP Return" && "Out-Patient Medicine Return"}
              </p>
            </button>
          );
        })}
      </div>

      {!isDirectSale && !isReturn && !orderCompleted && (
        <>
          <PrescriptionOrderQueue
            key={issueType}
            title={isIP ? "In-Patient Medication Orders (IPD)" : "Out-Patient Prescription Orders (OPD)"}
            sources={isIP ? ["IPD"] : ["OPD"]}
            refreshToken={rxQueueToken}
            activeOrderId={activeRxOrder?.id}
            onDispense={handleDispenseRxOrder}
            stockByName={(name) => {
              const m = findMedicineByName(name);
              return m ? { id: m.id, stock: m.stock } : null;
            }}
          />
          {!isIP && (
            <PrescriptionOrderQueue
              key="daycare-queue"
              title="Day Care Medicine Orders"
              sources={["Day Care"]}
              refreshToken={rxQueueToken}
              activeOrderId={activeRxOrder?.id}
              onDispense={handleDispenseRxOrder}
              stockByName={(name) => {
                const m = findMedicineByName(name);
                return m ? { id: m.id, stock: m.stock } : null;
              }}
            />
          )}
        </>
      )}


      {isDirectSale && !orderCompleted && (
        <div className="bg-card rounded-xl border border-border p-5 mb-6">
          <div className="flex items-center gap-2 mb-4">
            <Banknote className="h-4 w-4 text-success" />
            <h2 className="font-semibold text-sm text-foreground">Direct Counter Sale</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label className="text-sm mb-2 block">Customer Name</Label>
              <Input value={directCustomer.name} onChange={(e) => setDirectCustomer((prev) => ({ ...prev, name: e.target.value }))} placeholder="Enter customer name" required maxLength={100} />
            </div>
            <div>
              <Label className="text-sm mb-2 block">Mobile (optional)</Label>
              <Input value={directCustomer.mobile} onChange={(e) => setDirectCustomer((prev) => ({ ...prev, mobile: e.target.value }))} placeholder="Customer mobile" />
            </div>
          </div>
        </div>
      )}

      {/* Patient Search */}
      {!selectedPatient && !isDirectSale && (
        <div className="bg-card rounded-xl border border-border p-6 mb-6">
          <Label className="text-sm font-medium text-foreground mb-2 block">Search Patient</Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by mobile, registration no, or name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          {searchResults.length > 0 && (
            <div className="mt-3 border border-border rounded-lg overflow-hidden max-h-60 overflow-y-auto">
              {searchResults.map((p) => (
                <button
                  key={p.id}
                  onClick={() => handleSelectPatient(p)}
                  className="w-full flex items-center justify-between p-3 hover:bg-muted/50 transition-colors text-left border-b border-border last:border-b-0"
                >
                  <div>
                    <p className="font-medium text-sm text-foreground">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{p.registrationNumber} · {p.mobile}</p>
                  </div>
                  <div className="text-right">
                    <Badge variant="outline" className="text-xs">{p.gender || "—"}{p.age ? `, ${p.age}y` : ""}</Badge>
                    {p.doctor ? <p className="text-xs text-muted-foreground mt-1">Dr. {p.doctor.replace("Dr. ", "")}</p> : null}
                  </div>
                </button>
              ))}
            </div>
          )}
          {searchQuery.length >= 2 && searchResults.length === 0 && (
            <p className="text-sm text-muted-foreground mt-3 text-center py-4">No patients found</p>
          )}
        </div>
      )}

      {/* Patient Header */}
      {(selectedPatient || isDirectSale) && !orderCompleted && (
        <>
          {selectedPatient && <div className="bg-card rounded-xl border border-border p-4 mb-6">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                <span className="font-semibold text-foreground text-sm">Patient Details</span>
              </div>
              <Button variant="ghost" size="sm" onClick={handleNewTransaction} className="text-xs">Change Patient</Button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: "Name", value: selectedPatient.name || "—" },
                { label: "Reg. No.", value: selectedPatient.registrationNumber || "—" },
                { label: "Age", value: selectedPatient.age ? `${selectedPatient.age} yrs` : "—" },
                { label: "Gender", value: selectedPatient.gender || "—" },
                { label: "Mobile", value: selectedPatient.mobile || "—" },
                { label: "Doctor", value: activeRxOrder?.doctorName || selectedPatient.doctor || "—" },
                { label: "Case Status", value: activeRxOrder ? activeRxOrder.status : "Counter Sale" },
                { label: "Issue Date", value: format(new Date(), "dd/MM/yyyy") },
              ].map((f) => (
                <div key={f.label}>
                  <p className="text-[11px] text-muted-foreground uppercase tracking-wider">{f.label}</p>
                  <p className="text-sm font-medium text-foreground truncate">{f.value}</p>
                </div>
              ))}
            </div>
          </div>}

          {/* Return against a previous bill */}
          {isReturn && selectedPatient && (
            <div className="bg-card rounded-xl border border-destructive/20 p-4 mb-6">
              <div className="flex items-center gap-2 mb-3">
                <Package className="h-4 w-4 text-destructive" />
                <h3 className="font-semibold text-sm text-foreground">Return Against Previous Bill</h3>
              </div>
              <p className="text-xs text-muted-foreground mb-3">
                Pick an earlier pharmacy bill to pull its medicines into the return cart, then adjust quantities. Only eligible unopened, saleable quantities may be restocked.
              </p>
              {loadingBills ? (
                <p className="text-xs text-muted-foreground">Loading previous bills…</p>
              ) : returnBills.length === 0 ? (
                <p className="text-xs text-muted-foreground">No completed bills found for this patient. An original sale is required.</p>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <Select value={selectedReturnBill} onValueChange={handleLoadReturnBill}>
                    <SelectTrigger className="sm:max-w-md"><SelectValue placeholder="Select a previous bill" /></SelectTrigger>
                    <SelectContent>
                      {returnBills.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {(b.invoice_no || "Bill")} · {b.issue_date} · ₹{Number(b.net_amount || 0).toFixed(2)} · {(b.pharmacy_order_items || []).length} items
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2 mt-3">
                <Input aria-label="Return reason" placeholder="Return reason" value={returnReason} onChange={e=>setReturnReason(e.target.value)} />
                <Select value={returnCondition} onValueChange={setReturnCondition}><SelectTrigger aria-label="Return condition"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="saleable">Unopened / saleable</SelectItem><SelectItem value="damaged">Damaged</SelectItem><SelectItem value="expired">Expired</SelectItem></SelectContent></Select>
              </div>
            </div>
          )}

          {/* Order Source Selection */}
          {orderSource === null && !isReturn && (
            <div className="bg-card rounded-xl border border-border p-6 mb-6">
              <h3 className="font-medium text-foreground text-sm mb-4">How would you like to create the order?</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button
                  onClick={handleNewOrder}
                  className="rounded-xl border-2 border-info/30 hover:border-info bg-info/5 p-5 text-left transition-all cursor-pointer"
                >
                  <Plus className="h-5 w-5 text-info mb-2" />
                  <p className="font-medium text-sm text-foreground">Create New Order</p>
                  <p className="text-xs text-muted-foreground mt-1">Manually select medicines from inventory</p>
                </button>
              </div>
            </div>
          )}

          {/* Order Items */}
          {orderSource !== null && !showPayment && (
            <div className="space-y-4 mb-6">
              {/* Medicine Selector */}
              {!isReturn && !activeRxOrder && <div className="bg-card rounded-xl border border-border p-4">
                <div className="flex items-center justify-between mb-3">
                  <Label className="text-sm font-medium text-foreground">Add Medicines</Label>
                  {orderSource === "doctor" && (
                    <Badge variant="outline" className="text-xs">Loaded from prescription</Badge>
                  )}
                </div>
                <MedicineInputBar
                  getCartQty={(id) => orderItems.find((i) => i.medicineId === id)?.quantity || 0}
                  medicines={allMedicines as any}
                  onAdd={(m, qty) => addMedicineWithQty(m as unknown as Medicine, qty)}
                />
              </div>}

              {/* Cart Table */}
              {orderItems.length > 0 && (
                <div className="bg-card rounded-xl border border-border overflow-hidden">
                  <div className="p-4 border-b border-border flex items-center justify-between">
                    <h3 className="font-medium text-foreground text-sm flex items-center gap-2">
                      <ShoppingCart className="h-4 w-4" /> Order Items ({orderItems.length})
                    </h3>
                    {isReturn && <Badge variant="outline" className="text-destructive border-destructive/20">Return</Badge>}
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8">#</TableHead>
                        <TableHead>Medicine</TableHead>
                        <TableHead>Batch</TableHead>
                        <TableHead className="text-center">Qty</TableHead>
                        <TableHead className="text-right">MRP (₹)</TableHead>
                        <TableHead className="text-right">GST%</TableHead>
                        <TableHead className="text-right">Amount (₹)</TableHead>
                        <TableHead className="w-10"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {orderItems.map((item, idx) => (
                        <TableRow key={item.medicineId}>
                          <TableCell className="text-muted-foreground text-xs">{idx + 1}</TableCell>
                          <TableCell className="font-medium text-sm">{item.medicineName}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{item.batchNo}</TableCell>
                          <TableCell>
                            <div className="flex items-center justify-center gap-1">
                              <Button variant="outline" size="icon" className="h-6 w-6" onClick={() => updateItemQty(item.medicineId, -1)}>
                                <Minus className="h-3 w-3" />
                              </Button>
                              <span className="w-8 text-center text-sm font-medium">{item.quantity}</span>
                              <Button variant="outline" size="icon" className="h-6 w-6" onClick={() => updateItemQty(item.medicineId, 1)}>
                                <Plus className="h-3 w-3" />
                              </Button>
                            </div>
                          </TableCell>
                          <TableCell className="text-right text-sm">₹{item.mrp.toFixed(2)}</TableCell>
                          <TableCell className="text-right text-xs">{item.gstPercent}%</TableCell>
                          <TableCell className="text-right font-semibold text-sm">₹{item.amount.toFixed(2)}</TableCell>
                          <TableCell>
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={() => removeItem(item.medicineId)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>

                  {/* Totals */}
                  <div className="border-t border-border p-4">
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-3">
                        <Label className="text-sm">Discount %</Label>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={globalDiscount}
                          onChange={(e) => setGlobalDiscount(Number(e.target.value))}
                          className="w-20 h-8 text-sm"
                        />
                      </div>
                      <div className="text-right space-y-1">
                        <p className="text-sm text-muted-foreground">Subtotal: <span className="text-foreground font-medium">₹{subtotal.toFixed(2)}</span></p>
                        <p className="text-sm text-muted-foreground">GST: <span className="text-foreground font-medium">₹{gstAmount.toFixed(2)}</span></p>
                        {globalDiscount > 0 && (
                          <p className="text-sm text-success">Discount ({globalDiscount}%): <span className="font-medium">-₹{discountAmount.toFixed(2)}</span></p>
                        )}
                        <p className="text-base font-bold text-foreground border-t border-border pt-1 mt-1">
                          {isReturn ? "Refund" : "Net"}: ₹{netAmount.toFixed(2)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex justify-end">
                      <Button onClick={handleProceedToPayment} className="gap-2">
                        <CreditCard className="h-4 w-4" /> Proceed to {isReturn ? "Refund" : "Payment"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Payment Dialog */}
          <Dialog open={showPayment && !orderCompleted} onOpenChange={(open) => { if (!open) setShowPayment(false); }}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-primary" />
                  {isReturn ? "Process Refund" : "Payment"}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="bg-muted/50 rounded-lg p-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{isDirectSale ? "Customer" : "Patient"}</span>
                    <span className="font-medium text-foreground">{activeCustomerName}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Items</span>
                    <span className="font-medium text-foreground">{orderItems.length}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="text-foreground">₹{subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">GST</span>
                    <span className="text-foreground">₹{gstAmount.toFixed(2)}</span>
                  </div>
                  {globalDiscount > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Discount</span>
                      <span className="text-success">-₹{discountAmount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold border-t border-border pt-2 mt-2">
                    <span>{isReturn ? "Refund Amount" : "Total"}</span>
                    <span className="text-primary">₹{netAmount.toFixed(2)}</span>
                  </div>
                </div>

                {/* Payment Mode */}
                {!isReturn ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-sm">Payment Mode</Label>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs"
                        onClick={() => {
                          setSplitEnabled((v) => {
                            const next = !v;
                            if (next && splitLines.length === 0) setSplitLines([{ mode: "Cash", amount: netAmount }]);
                            return next;
                          });
                        }}
                      >
                        {splitEnabled ? "Single payment" : "Split payment"}
                      </Button>
                    </div>

                    {!splitEnabled ? (
                      <div className="grid grid-cols-2 gap-3">
                        {PAYMENT_MODES.map((m) => (
                          <button
                            key={m}
                            onClick={() => setPaymentMode(m)}
                            className={cn(
                              "rounded-lg border-2 p-3 text-center transition-all",
                              paymentMode === m
                                ? "border-primary bg-primary/5 text-primary"
                                : "border-border hover:border-muted-foreground/40",
                            )}
                          >
                            {m === "Cash" ? <Banknote className="h-5 w-5 mx-auto mb-1" /> : <CreditCard className="h-5 w-5 mx-auto mb-1" />}
                            <p className="text-sm font-medium">{m}</p>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {splitLines.map((l, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <Select
                              value={l.mode}
                              onValueChange={(v) => setSplitLines((p) => p.map((x, i) => (i === idx ? { ...x, mode: v } : x)))}
                            >
                              <SelectTrigger className="w-32 h-9"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {PAYMENT_MODES.filter(m=>m!=='Credit').map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                              </SelectContent>
                            </Select>
                            <Input
                              type="number" min={0} step="0.01" className="h-9"
                              value={l.amount}
                              onChange={(e) => setSplitLines((p) => p.map((x, i) => (i === idx ? { ...x, amount: Number(e.target.value) || 0 } : x)))}
                            />
                            <Button
                              variant="ghost" size="icon" className="h-9 w-9 text-destructive"
                              onClick={() => setSplitLines((p) => p.filter((_, i) => i !== idx))}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                        <div className="flex items-center justify-between">
                          <Button
                            variant="outline" size="sm"
                            onClick={() => setSplitLines((p) => [...p, { mode: "UPI", amount: Math.max(0, splitBalance) }])}
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" /> Add mode
                          </Button>
                          <p className={cn("text-xs", Math.abs(splitBalance) < 0.01 ? "text-success" : "text-destructive")}>
                            Paid ₹{paidTotal.toFixed(2)} · Balance ₹{splitBalance.toFixed(2)}
                          </p>
                        </div>
                      </div>
                    )}
                    {!splitEnabled && paymentMode!=='Credit' && <div><Label>Collected amount</Label><Input aria-label="Collected amount" type="number" min={0} max={netAmount} step="0.01" value={collectedAmount ?? netAmount} onChange={e=>setCollectedAmount(Number(e.target.value))}/></div>}
                    {activeRxOrder?.daycareSessionId && (
                      <p className="text-xs text-muted-foreground">
                        Linked Day Care case — this pharmacy bill is collected separately from the Day Care bill.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="bg-success/5 border border-success/20 rounded-lg p-3 flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-success" />
                    <label className="text-sm text-foreground flex gap-2"><input type="checkbox" checked={refundNow} onChange={e=>setRefundNow(e.target.checked)}/>Record cash refund now</label>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowPayment(false)}>Cancel</Button>
                <Button onClick={handleCompleteOrder} disabled={posting || (!isReturn && !paymentComplete)} className="gap-2">
                  <CheckCircle2 className="h-4 w-4" />
                  {posting ? "Confirming…" : isReturn ? "Confirm Return" : "Confirm Sale & Dispense"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      {/* Order Completed */}
      {orderCompleted && (selectedPatient || isDirectSale) && (
        <div className="bg-card rounded-xl border border-border p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="h-8 w-8 text-success" />
          </div>
          <h2 className="text-lg font-bold text-foreground mb-1">
            {isReturn ? "Return Confirmed" : "Sale Confirmed"}
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            {issueType} for {activeCustomerName} ({activeRegistration})
          </p>
          <div className="inline-block bg-muted/50 rounded-lg px-6 py-3 mb-6">
            <p className="text-2xl font-bold text-primary">₹{Number(savedSale?.netAmount ?? netAmount).toFixed(2)}</p>
            <p className="text-xs text-muted-foreground">
              {savedSale?.invoiceNo} · {savedSale?.paymentStatus} · {orderItems.length} items
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <Button variant="outline" onClick={handlePrintReceipt} className="gap-2">
              <Printer className="h-4 w-4" /> Print Receipt
            </Button>
            <Button onClick={handleNewTransaction} className="gap-2">
              <Plus className="h-4 w-4" /> New Transaction
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Pharmacy;
