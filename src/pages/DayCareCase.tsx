import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Plus, Trash2, Receipt, CheckCircle, Stethoscope, User, Phone, Clock, IndianRupee,
  RotateCcw, Repeat, History, FlaskConical, FileText,
} from "lucide-react";
import { daycareService } from "@/modules/daycare/services";
import { useDayCareTreatments } from "@/modules/daycare/hooks";
import { useMedicines } from "@/modules/pharmacy/hooks";
import { useLabTestCatalog } from "@/modules/diagnostics/hooks";
import { useInventoryItems } from "@/modules/inventory/hooks";
import { useAuth } from "@/contexts/AuthContext";
import { treatmentIcon } from "@/modules/daycare/treatmentIcons";
import { MedicineReturnDialog, type MedicineOption } from "@/components/daycare/MedicineReturnDialog";
import { DayCareItemPicker, type StockItemOption } from "@/components/daycare/DayCareItemPicker";
import { DayCareTreatmentPicker, type TreatmentLine } from "@/components/daycare/DayCareTreatmentPicker";
import { PatientDetailsBar } from "@/components/common/PatientDetailsBar";
import { LabReportViewerDialog } from "@/components/diagnostics/LabReportViewerDialog";
import { DayCareBillDialog } from "@/components/daycare/DayCareBillDialog";
import { DayCarePaymentDialog, type SplitLine } from "@/components/daycare/DayCarePaymentDialog";
import type { DayCareBillDoc } from "@/lib/daycareBill";
import { istDisplayDate, istDisplayDateTime } from "@/lib/datetime";

type ItemType = "Treatment" | "Medicine" | "Lab" | "Consumable";
type AddMode = ItemType | "Item";

const typeColor: Record<ItemType, string> = {
  Treatment: "bg-info/10 text-info border-info/30",
  Medicine: "bg-primary/10 text-primary border-primary/30",
  Lab: "bg-warning/10 text-warning border-warning/30",
  Consumable: "bg-muted text-muted-foreground border-border",
};

const billCategory: Record<ItemType, string> = {
  Treatment: "Treatment",
  Medicine: "Medicine",
  Lab: "Investigation",
  Consumable: "Consumable",
};

// DB check constraint allows only these values
const dbItemType: Record<ItemType, string> = {
  Treatment: "procedure",
  Medicine: "medicine",
  Lab: "investigation",
  Consumable: "consumable",
};

const uiItemType = (raw: string): ItemType => {
  switch ((raw || "").toLowerCase()) {
    case "procedure": return "Treatment";
    case "medicine": return "Medicine";
    case "investigation": return "Lab";
    case "consumable": return "Consumable";
    default: return (raw as ItemType) || "Treatment";
  }
};

const txnLabel: Record<string, string> = {
  issue: "Used",
  return: "Returned",
  wastage: "Wastage",
  exchange_out: "Exchanged out",
  exchange_in: "Exchanged in",
};

const txnColor: Record<string, string> = {
  issue: "bg-primary/10 text-primary border-primary/30",
  return: "bg-success/10 text-success border-success/30",
  wastage: "bg-destructive/10 text-destructive border-destructive/30",
  exchange_out: "bg-warning/10 text-warning border-warning/30",
  exchange_in: "bg-info/10 text-info border-info/30",
};

const DayCareCase = () => {
  const { sessionId = "" } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { roles, profile } = useAuth();
  const hospitalId = roles?.[0]?.hospital_id || "";

  const { data: session } = useQuery({
    queryKey: ["daycare", "case", sessionId],
    queryFn: () => daycareService.getSession(sessionId),
    enabled: !!sessionId,
  });
  const { data: items = [], refetch: refetchItems } = useQuery({
    queryKey: ["daycare", "case-items", sessionId],
    queryFn: () => daycareService.getCaseItems(sessionId),
    enabled: !!sessionId,
  });
  const { data: medTxns = [], refetch: refetchTxns } = useQuery({
    queryKey: ["daycare", "med-txns", sessionId],
    queryFn: () => daycareService.getMedicineTxns(sessionId),
    enabled: !!sessionId,
  });
  const { data: labOrders = [], refetch: refetchLabs } = useQuery({
    queryKey: ["daycare", "lab-orders", sessionId],
    queryFn: () => daycareService.getSessionLabOrders(sessionId),
    enabled: !!sessionId,
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });
  // Medicines for this case are billed and paid at the Pharmacy counter (kept
  // separate from the Day Care bill so revenue is never counted twice).
  const { data: rxOrders = [], refetch: refetchRx } = useQuery({
    queryKey: ["daycare", "pharmacy-orders", sessionId],
    queryFn: () => daycareService.getSessionPharmacyOrders(sessionId),
    enabled: !!sessionId,
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });

  const { data: treatments = [] } = useDayCareTreatments();
  const { data: medicines = [] } = useMedicines();
  const { data: labTests = [] } = useLabTestCatalog();
  const { data: inventory = [] } = useInventoryItems();

  const [addType, setAddType] = useState<AddMode | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<{ id?: string; name: string; price: number; icon?: string | null; gstPercent?: number; consumables?: any[] } | null>(null);
  const [qty, setQty] = useState(1);
  const [discount, setDiscount] = useState(0);
  
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [medDialog, setMedDialog] = useState<{ mode: "return" | "exchange"; item: any } | null>(null);
  const [reportOrder, setReportOrder] = useState<any | null>(null);
  const [billOpen, setBillOpen] = useState(false);
  // Set when staff choose to add items after a bill has already been paid.
  const [addingExtra, setAddingExtra] = useState(false);
  const [viewBillId, setViewBillId] = useState<string | null>(null);

  const labOrderById = useMemo(
    () => new Map((labOrders as any[]).map((o) => [o.id, o])),
    [labOrders],
  );
  const addedLabNames = useMemo(
    () => new Set((labOrders as any[]).map((o) => (o.testName || "").toLowerCase())),
    [labOrders],
  );
  const addedTreatmentNames = useMemo(
    () => new Set(
      (items as any[])
        .filter((i) => i.itemType === "procedure")
        .map((i) => (i.name || "").trim().toLowerCase()),
    ),
    [items],
  );
  const treatmentOptions = useMemo(
    () => (treatments as any[])
      .filter((t) => t.isActive !== false)
      .map((t) => ({
        id: t.id,
        name: t.name,
        price: Number(t.billingPrice ?? t.price) || 0,
        icon: t.icon,
        gstPercent: Number(t.gstPercent) || 0,
        consumables: t.consumables || [],
      })),
    [treatments],
  );



  // A case can carry several bills: one open (pending) bill plus any paid bills.
  // Generating a bill never freezes the case — only collecting payment locks that bill.
  const bills: any[] = session?.bills?.length ? session.bills : session?.bill ? [session.bill] : [];
  const paidBills = bills.filter((b: any) => b.paymentStatus === "Paid");
  const openBill = bills.find((b: any) => b.paymentStatus !== "Paid") || null;
  const bill = openBill || paidBills[paidBills.length - 1] || null;
  const caseClosed = session?.status === "Completed";
  // Items already stamped to a paid bill are immutable; everything else is still editable.
  const canEdit = !caseClosed && (!!openBill || paidBills.length === 0 || addingExtra);
  const needsExtraPrompt = !caseClosed && !openBill && paidBills.length > 0 && !addingExtra;

  const viewedBill = bills.find((b: any) => b.id === viewBillId) || bill;

  const billDoc: DayCareBillDoc | null = useMemo(() => {
    const bill = viewedBill;
    if (!bill || !session) return null;
    const source = bill.items?.length
      ? bill.items
      : items.filter((i: any) => i.itemType !== "investigation" && !i.billId);
    const lines = source.map((i: any) => ({
      category: i.category || billCategory[uiItemType(i.itemType)] || "Other",
      description: i.description || i.name,
      qty: Number(i.qty) || 0,
      unitPrice: Number(i.unitPrice) || 0,
      total: Number(i.total) || 0,
    }));
    return {
      billNo: `DC-${String(bill.id).slice(0, 8).toUpperCase()}${Number(bill.billSeq) > 1 ? ` (Supplementary ${bill.billSeq})` : ""}`,
      billDate: istDisplayDateTime(bill.createdAt || new Date()),
      patientName: session.patientName || "",
      registrationNumber: session.registrationNumber || "",
      ageGender: [session.age, session.gender].filter(Boolean).join(" / "),
      mobile: session.mobile || "",
      doctorName: session.doctorName || "",
      diagnosis: session.diagnosis || "",
      sessionDate: session.sessionDate ? istDisplayDate(session.sessionDate) : "",
      admissionTime: session.admissionTime || "",
      lines,
      subtotal: Number(bill.subtotal) || 0,
      discount: Number(bill.discount) || 0,
      tax: Number(bill.tax) || 0,
      grandTotal: Number(bill.grandTotal) || 0,
      paymentMode: bill.paymentMode || "",
      paymentStatus: bill.paymentStatus || "Pending",
    };
  }, [viewedBill, session, items]);

  // Only medicines that physically exist in inventory, with live stock.
  const medicineOptions: MedicineOption[] = useMemo(
    () => (medicines as any[])
      .filter((m) => m.isActive !== false)
      .map((m) => ({
        id: m.id,
        name: m.name,
        price: Number(m.sellingPrice ?? m.mrp) || 0,
        stock: Number(m.stock) || 0,
      })),
    [medicines],
  );

  const addedMedicineIds = useMemo(
    () => new Set(items.filter((i: any) => i.itemType === "medicine").map((i: any) => i.medicineId || i.refId)),
    [items],
  );

  /** Unified master-inventory list: medicines + consumables with live stock and expiry. */
  const stockItems: StockItemOption[] = useMemo(() => {
    const meds = (medicines as any[])
      .filter((m) => m.isActive !== false)
      .map((m) => ({
        id: m.id,
        name: m.name,
        type: "Medicine" as const,
        price: Number(m.sellingPrice ?? m.mrp) || 0,
        stock: Number(m.stock) || 0,
        expiryDate: m.expiryDate ?? null,
      }));
    const cons = (inventory as any[])
      .filter((i) => (i.itemClass ?? "Consumable") !== "Medicine")
      .map((i) => ({
        id: i.id,
        name: i.name,
        type: "Consumable" as const,
        price: Number(i.sellingPrice ?? i.unitPrice) || 0,
        stock: Number(i.stock) || 0,
        expiryDate: i.expiryDate ?? null,
      }));
    return [...meds, ...cons];
  }, [medicines, inventory]);

  const addedStockItemIds = useMemo(
    () => new Set(
      items
        .filter((i: any) => i.itemType === "medicine" || i.itemType === "consumable")
        .map((i: any) => i.medicineId || i.inventoryItemId || i.refId),
    ),
    [items],
  );

  const masterList = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list: { id?: string; name: string; price: number; icon?: string | null; gstPercent?: number; consumables?: any[] }[] = [];
    if (addType === "Treatment") {
      list = (treatments as any[])
        .filter((t) => t.isActive !== false)
        .map((t) => ({
          id: t.id,
          name: t.name,
          price: Number(t.billingPrice ?? t.price) || 0,
          icon: t.icon,
          gstPercent: Number(t.gstPercent) || 0,
          consumables: t.consumables || [],
        }));
    }
    if (addType === "Medicine") {
      list = medicineOptions
        .filter((m) => m.stock > 0 && !addedMedicineIds.has(m.id))
        .map((m) => ({ id: m.id, name: m.name, price: m.price, stock: m.stock } as any));
    }
    if (addType === "Lab") {
      list = (labTests as any[])
        .filter((t) => !addedLabNames.has((t.name || "").toLowerCase()))
        .map((t) => ({ id: t.id, name: t.name, price: Number(t.price) || 0, category: t.category } as any));
    }
    if (addType === "Consumable") {
      list = (inventory as any[])
        .filter((i) => (i.itemClass ?? "Consumable") !== "Medicine" && (Number(i.stock) || 0) > 0)
        .map((i) => ({
          id: i.id,
          name: i.name,
          price: Number(i.sellingPrice ?? i.unitPrice) || 0,
          stock: Number(i.stock) || 0,
        } as any));
    }
    return list.filter((i) => !q || i.name.toLowerCase().includes(q)).slice(0, 30);
  }, [addType, search, treatments, medicineOptions, addedMedicineIds, addedLabNames, labTests, inventory]);

  const selectedStock = selected?.id
    ? addType === "Medicine"
      ? medicineOptions.find((m) => m.id === selected.id)?.stock ?? 0
      : addType === "Consumable"
        ? Number((inventory as any[]).find((i) => i.id === selected.id)?.stock ?? 0)
        : null
    : null;

  // Quick-pick chips: most common treatments, shown before the user types anything.
  const quickTreatments = useMemo(
    () => (treatments as any[]).filter((t) => t.isActive !== false).slice(0, 12),
    [treatments],
  );

  const gstAmount = selected?.gstPercent ? (qty * selected.price * selected.gstPercent) / 100 : 0;

  const openAdd = (type: AddMode) => {
    setAddType(type);
    setSearch("");
    setSelected(null);
    setQty(1);
  };

  const addItem = async () => {
    if (!addType || !selected?.name) return;

    // Medicines go through the stock-safe RPC: stock is deducted only on administration.
    if (addType === "Medicine") {
      if (!selected.id) {
        toast({ title: "Select a medicine from inventory", variant: "destructive" });
        return;
      }
      if (addedMedicineIds.has(selected.id)) {
        toast({ title: "Already added", description: `${selected.name} is already in this case.`, variant: "destructive" });
        return;
      }
      if (selectedStock !== null && qty > selectedStock) {
        toast({ title: "Not enough stock", description: `Only ${selectedStock} unit(s) available.`, variant: "destructive" });
        return;
      }
      setBusy(true);
      try {
        await daycareService.issueMedicine({ sessionId, medicineId: selected.id, qty, unitPrice: selected.price });
        await Promise.all([refetchItems(), refetchTxns()]);
        qc.invalidateQueries({ queryKey: ["pharmacy"] });
        qc.invalidateQueries({ queryKey: ["daycare"] });
        toast({ title: "Medicine administered", description: `${qty} × ${selected.name} deducted from stock` });
        setAddType(null); setSelected(null); setSearch(""); setQty(1);
      } catch (e: any) {
        toast({ title: "Could not add medicine", description: e.message, variant: "destructive" });
      } finally {
        setBusy(false);
      }
      return;
    }

    // Lab tests create a linked Diagnostics order (paper request → "Manual Entry – Day Care").
    if (addType === "Lab") {
      if (addedLabNames.has(selected.name.trim().toLowerCase())) {
        toast({ title: "Already ordered", description: `${selected.name} is already ordered for this case.`, variant: "destructive" });
        return;
      }
      setBusy(true);
      try {
        await daycareService.addLabTest({
          sessionId,
          hospitalId,
          session,
          test: { id: selected.id || null, name: selected.name.trim(), price: selected.price, category: (selected as any).category },
          orderedBy: session.doctorName || "Day Care",
          orderSource: `Manual Entry – Day Care · ${profile?.full_name || "Lab technician"}`,
        });
        await Promise.all([refetchItems(), refetchLabs()]);
        qc.invalidateQueries({ queryKey: ["diagnostics"] });
        toast({ title: "Lab order created", description: `${selected.name} sent to Diagnostics` });
        setAddType(null); setSelected(null); setSearch(""); setQty(1);
      } catch (e: any) {
        toast({ title: "Could not order test", description: e.message, variant: "destructive" });
      } finally {
        setBusy(false);
      }
      return;
    }

    // Consumables run through the shared inventory stock engine (atomic deduction + billing).
    if (addType === "Consumable" && selected.id) {
      if (selectedStock !== null && qty > selectedStock) {
        toast({ title: "Not enough stock", description: `Only ${selectedStock} unit(s) available.`, variant: "destructive" });
        return;
      }
      setBusy(true);
      try {
        await daycareService.issueConsumable({
          sessionId,
          inventoryItemId: selected.id,
          qty,
          unitPrice: selected.price,
        });
        await refetchItems();
        qc.invalidateQueries({ queryKey: ["inventory"] });
        qc.invalidateQueries({ queryKey: ["daycare"] });
        toast({ title: "Consumable used", description: `${qty} × ${selected.name} deducted from inventory` });
        setAddType(null); setSelected(null); setSearch(""); setQty(1);
      } catch (e: any) {
        toast({ title: "Could not add consumable", description: e.message, variant: "destructive" });
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await persistTreatment(selected, qty);
      await refetchItems();
      qc.invalidateQueries({ queryKey: ["inventory"] });
      setAddType(null);
      setSelected(null);
      setSearch("");
      setQty(1);
    } catch (e: any) {
      toast({ title: "Could not add item", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  /** Persist a single treatment line + its configured consumables. */
  const persistTreatment = async (
    t: { id?: string; name: string; price: number; gstPercent?: number; consumables?: any[] },
    q: number,
  ) => {
    const gst = ((Number(t.gstPercent) || 0) * q * t.price) / 100;
    await daycareService.addCaseItem({
      session_id: sessionId,
      hospital_id: hospitalId,
      item_type: dbItemType.Treatment,
      name: t.name,
      ref_id: t.id || null,
      qty: q,
      unit_price: t.price,
      total: q * t.price + gst,
      status: "Completed",
    });

    // Pull in configured consumables for this treatment
    for (const c of t.consumables || []) {
      const cQty = (Number(c.qty) || 1) * q;
      const cPrice = c.chargeSeparately === false ? 0 : Number(c.unitPrice) || 0;
      if (c.inventoryItemId) {
        // Linked to inventory → deduct stock through the shared engine.
        try {
          await daycareService.issueConsumable({
            sessionId,
            inventoryItemId: c.inventoryItemId,
            qty: cQty,
            unitPrice: cPrice,
            name: c.itemName,
          });
          continue;
        } catch (err: any) {
          toast({ title: `Stock not deducted for ${c.itemName}`, description: err.message, variant: "destructive" });
        }
      }
      await daycareService.addCaseItem({
        session_id: sessionId,
        hospital_id: hospitalId,
        item_type: dbItemType.Consumable,
        name: c.itemName,
        ref_id: c.inventoryItemId || null,
        qty: cQty,
        unit_price: cPrice,
        total: cQty * cPrice,
        status: "Completed",
      });
    }
  };

  /** Multi-select treatment add — one action, many treatments. */
  const addTreatments = async (lines: TreatmentLine[]) => {
    setBusy(true);
    const failed: string[] = [];
    for (const l of lines) {
      try {
        await persistTreatment(l, l.qty);
      } catch (e: any) {
        failed.push(`${l.name} (${e.message})`);
      }
    }
    await refetchItems();
    qc.invalidateQueries({ queryKey: ["inventory"] });
    qc.invalidateQueries({ queryKey: ["daycare"] });
    setBusy(false);
    if (failed.length) {
      toast({ title: "Some treatments failed", description: failed.join(", "), variant: "destructive" });
    } else {
      toast({ title: "Treatments added", description: `${lines.length} treatment(s) added to the case` });
      setAddType(null);
    }
  };



  const removeItem = async (item: any) => {
    try {
      if (item.itemType === "investigation" && item.labOrderId) {
        const order = labOrderById.get(item.labOrderId);
        if (order && order.status !== "Ordered") {
          toast({ title: "Cannot remove", description: "The lab has already started this test.", variant: "destructive" });
          return;
        }
        await daycareService.removeLabTest(item.id, item.labOrderId);
        await Promise.all([refetchItems(), refetchLabs()]);
        qc.invalidateQueries({ queryKey: ["diagnostics"] });
        return;
      }
      if (item.itemType === "consumable" && (item.inventoryItemId || item.refId)) {
        await daycareService.returnConsumable(item.id, "usable");
        await refetchItems();
        qc.invalidateQueries({ queryKey: ["inventory"] });
        return;
      }
      await daycareService.deleteCaseItem(item.id);
      await refetchItems();
    } catch (e: any) {
      toast({ title: "Could not remove item", description: e.message, variant: "destructive" });
    }
  };

  // Lab tests are billed by Diagnostics, so they never contribute to the Day Care bill.
  const billableItems = items.filter((i: any) => i.itemType !== "investigation");
  // Items already stamped to a paid bill are settled history — never re-billed or edited.
  const pendingItems = billableItems.filter((i: any) => !i.billId);
  const subtotal = pendingItems.reduce((s: number, i: any) => s + (Number(i.total) || 0), 0);
  const grandTotal = Math.max(0, subtotal - discount);
  const openBillTotal = openBill ? Number(openBill.grandTotal) || 0 : grandTotal;

  const refreshCase = () => qc.invalidateQueries({ queryKey: ["daycare"] });

  const generateBill = async () => {
    if (!pendingItems.length) return;
    setBusy(true);
    try {
      const created = await daycareService.createBill(
        {
          session_id: sessionId, hospital_id: hospitalId, subtotal, discount, tax: 0,
          grand_total: grandTotal, payment_status: "Pending",
        } as any,
        pendingItems.map((i: any) => ({
          hospital_id: hospitalId,
          description: i.name,
          category: billCategory[uiItemType(i.itemType)] || "Other",
          qty: i.qty,
          unit_price: i.unitPrice,
          total: i.total,
        })) as any
      );
      setAddingExtra(false);
      setViewBillId((created as any)?.id || null);
      refreshCase();
      toast({
        title: paidBills.length ? "Supplementary bill generated" : "Bill generated",
        description: `₹${grandTotal.toLocaleString()} — you can still add items until payment is collected`,
      });
    } catch (e: any) {
      toast({ title: "Could not generate bill", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const collectPayment = async (lines: SplitLine[]) => {
    if (!openBill) return;
    setBusy(true);
    try {
      // Split / part payments are recorded on the bill; items lock only when fully paid.
      const res = await daycareService.collectPayment(
        openBill.id,
        lines,
        `${openBill.id}-${Date.now()}`,
      );
      const modeLabel = lines.map((l) => l.mode).join(" + ");
      if (res.payment_status === "Paid") {
        // Lab tests are paid through this case bill — mark linked Diagnostics orders paid (no second collection).
        await daycareService.markSessionLabOrdersPaid(sessionId, modeLabel);
        setAddingExtra(false);
        setViewBillId(openBill.id);
      }
      await Promise.all([refetchLabs(), refetchItems()]);
      qc.invalidateQueries({ queryKey: ["diagnostics"] });
      refreshCase();
      setPaymentOpen(false);
      toast({
        title: res.payment_status === "Paid" ? "Payment collected" : "Part payment recorded",
        description:
          res.payment_status === "Paid"
            ? `${modeLabel} — ₹${Number(res.amount_paid).toLocaleString()}`
            : `${modeLabel} — ₹${Number(res.amount_paid).toLocaleString()} paid · ₹${Number(res.balance).toLocaleString()} due`,
      });
    } catch (e: any) {
      toast({ title: "Could not collect payment", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };


  const completeCase = async () => {
    setBusy(true);
    try {
      await daycareService.updateSession(sessionId, { status: "Completed" } as any);
      refreshCase();
      toast({ title: "Case completed" });
      setBillOpen(true);
    } catch (e: any) {
      toast({ title: "Could not complete case", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  if (!session) {
    return (
      <div className="p-6">
        <Button variant="ghost" onClick={() => navigate("/day-care")}><ArrowLeft className="h-4 w-4 mr-1" />Back</Button>
        <p className="text-muted-foreground mt-4">Loading case…</p>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-5 animate-fade-in">
      <Button variant="ghost" size="sm" onClick={() => navigate("/day-care")} className="-ml-2">
        <ArrowLeft className="h-4 w-4 mr-1" />Day Care
      </Button>

      {/* Patient / doctor / status — shared bar used across Day Care, Pharmacy and Diagnostics */}
      <PatientDetailsBar
        name={session.patientName}
        regNo={session.registrationNumber}
        age={session.age}
        gender={session.gender}
        mobile={session.mobile}
        doctor={session.doctorName}
        status={session.status}
        source="Day Care"
        extra={[
          { label: "Admitted", value: session.admissionTime },
          ...(session.diagnosis ? [{ label: "Diagnosis", value: session.diagnosis }] : []),
          ...(bill ? [{ label: "Payment", value: bill.paymentStatus }] : []),
        ]}
        actions={
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Case total</p>
            <p className="text-2xl font-bold text-foreground">₹{(bill ? Number(bill.grandTotal) : grandTotal).toLocaleString()}</p>
          </div>
        }
      />

      {/* Actions — stay available while the bill is unpaid */}
      {canEdit && (
        <div className="flex flex-wrap gap-2 items-center">
          {(["Treatment", "Item", "Lab"] as AddMode[]).map((t) => (
            <Button key={t} size="sm" variant={addType === t ? "default" : "outline"} onClick={() => (addType === t ? setAddType(null) : openAdd(t))}>
              <Plus className="h-4 w-4 mr-1" />{t === "Item" ? "Add Item" : t}
            </Button>
          ))}
          {openBill && (
            <span className="text-[11px] text-muted-foreground">
              Pending bill updates automatically with every item added.
            </span>
          )}
        </div>
      )}

      {needsExtraPrompt && (
        <div className="flex flex-wrap gap-2 items-center">
          <Button size="sm" variant="outline" onClick={() => setAddingExtra(true)}>
            <Plus className="h-4 w-4 mr-1" />Add Additional Item
          </Button>
          <span className="text-[11px] text-muted-foreground">
            The paid bill is locked. New items will be raised on a supplementary bill for this case.
          </span>
        </div>
      )}

      {/* Unified medicine + consumable composer */}
      {addType === "Item" && canEdit && (
        <DayCareItemPicker
          sessionId={sessionId}
          items={stockItems}
          addedItemIds={addedStockItemIds as Set<string>}
          onDone={async () => {
            await Promise.all([refetchItems(), refetchTxns(), refetchRx()]);
            qc.invalidateQueries({ queryKey: ["pharmacy"] });
            qc.invalidateQueries({ queryKey: ["inventory"] });
            qc.invalidateQueries({ queryKey: ["daycare"] });
          }}
          onClose={() => setAddType(null)}
        />
      )}

      {/* Multi-select treatment composer */}
      {addType === "Treatment" && canEdit && (
        <DayCareTreatmentPicker
          treatments={treatmentOptions}
          addedNames={addedTreatmentNames}
          busy={busy}
          onAdd={addTreatments}
          onClose={() => setAddType(null)}
        />
      )}

      {/* Inline composer */}
      {addType && addType !== "Item" && addType !== "Medicine" && addType !== "Treatment" && canEdit && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Add {addType}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Input
              autoFocus
              placeholder={`Search ${addType.toLowerCase()}…`}
              value={selected ? selected.name : search}
              onChange={(e) => { setSelected(null); setSearch(e.target.value); }}
            />
            {!selected && search.trim().length > 0 && (
              <div className="max-h-56 overflow-y-auto rounded-md border border-border divide-y divide-border">
                {masterList.map((m) => {
                  const Icon = null;

                  return (
                    <button
                      key={`${m.id}-${m.name}`}
                      onClick={() => setSelected(m)}
                      className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-muted text-left"
                    >
                      <span className="flex items-center gap-2">
                        {Icon && <Icon className="h-4 w-4 text-primary" />}
                        {m.name}
                        {!!m.consumables?.length && (
                          <Badge variant="outline" className="text-[10px]">+{m.consumables.length} consumable</Badge>
                        )}
                      </span>
                      <span className="text-muted-foreground flex items-center gap-2">
                        ₹{m.price.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
                {masterList.length === 0 && (
                  <button
                    onClick={() => setSelected({ name: search.trim(), price: 0 })}
                    className="w-full px-3 py-2 text-sm text-left hover:bg-muted"
                  >
                    Use “{search.trim()}” as custom {addType.toLowerCase()}
                  </button>
                )}
              </div>
            )}
            {selected && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                <div>
                  <Label className="text-xs">
                    Qty{selectedStock !== null ? ` (avail. ${selectedStock})` : ""}
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={selectedStock ?? undefined}
                    value={qty}
                    onChange={(e) => {
                      const v = Math.max(1, +e.target.value || 1);
                      setQty(selectedStock !== null ? Math.min(selectedStock || 1, v) : v);
                    }}
                  />
                </div>
                <div>
                  <Label className="text-xs">Unit price</Label>
                  <Input type="number" min={0} value={selected.price} onChange={(e) => setSelected({ ...selected, price: +e.target.value || 0 })} />
                </div>
                <div>
                  <Label className="text-xs">GST</Label>
                  <p className="text-sm pt-2">{selected.gstPercent ? `${selected.gstPercent}% · ₹${gstAmount.toFixed(2)}` : "—"}</p>
                </div>
                <div>
                  <Label className="text-xs">Total</Label>
                  <p className="text-sm font-semibold pt-2">₹{(qty * selected.price + gstAmount).toLocaleString()}</p>
                </div>
                <Button
                  onClick={addItem}
                  disabled={busy || (selectedStock !== null && (selectedStock <= 0 || qty > selectedStock))}
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Add to case
                </Button>
              </div>
            )}
            {selected?.consumables?.length ? (
              <p className="text-xs text-muted-foreground">
                Auto-adds: {selected.consumables.map((c: any) => `${c.itemName} ×${c.qty}`).join(", ")}
              </p>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Items */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Case items</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Item</TableHead>
                <TableHead className="text-center">Qty</TableHead>
                <TableHead className="text-right">Unit</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {billableItems.map((i: any) => (
                <TableRow key={i.id}>
                  <TableCell><Badge variant="outline" className={`text-xs ${typeColor[uiItemType(i.itemType)] || ""}`}>{uiItemType(i.itemType)}</Badge></TableCell>
                  <TableCell className="font-medium">
                    {i.name}
                    {i.billId && <Badge variant="outline" className="ml-2 text-[10px]">Paid</Badge>}
                    {i.itemType === "medicine" && (
                      <div className="text-[11px] text-muted-foreground font-normal">
                        {i.administeredByName ? `${i.administeredByName} · ` : ""}
                        {i.administeredAt ? istDisplayDateTime(i.administeredAt) : istDisplayDateTime(i.createdAt)}
                        {Number(i.returnedQty) > 0 ? ` · returned ${Number(i.returnedQty)}` : ""}
                        {Number(i.wastedQty) > 0 ? ` · wastage ${Number(i.wastedQty)}` : ""}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-center">{i.qty}</TableCell>
                  <TableCell className="text-right">₹{Number(i.unitPrice).toLocaleString()}</TableCell>
                  <TableCell className="text-right font-medium">₹{Number(i.total).toLocaleString()}</TableCell>
                  <TableCell className="text-right">
                    {i.itemType === "medicine" && !caseClosed && !i.billId && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => setMedDialog({ mode: "return", item: i })}>
                          <RotateCcw className="h-3.5 w-3.5 mr-1" />Return
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setMedDialog({ mode: "exchange", item: i })}>
                          <Repeat className="h-3.5 w-3.5 mr-1" />Exchange
                        </Button>
                      </>
                    )}
                    {canEdit && !i.billId && i.itemType !== "medicine" && (
                      <Button size="icon" variant="ghost" onClick={() => removeItem(i)}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {billableItems.length === 0 && (
                <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-6">No billable items yet — add treatment, medicine or consumable in any order. Lab tests are billed in Diagnostics.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Lab tests — ordered here, billed and paid in Diagnostics */}
      {labOrders.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2"><FlaskConical className="h-4 w-4" />Lab investigations</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Test</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead className="text-right">Report</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(labOrders as any[]).map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="text-xs font-medium">{o.testName}</TableCell>
                    <TableCell><Badge variant="outline" className="text-[10px]">{o.status}</Badge></TableCell>
                    <TableCell><Badge variant="outline" className="text-[10px]">{o.paymentStatus || "Pending"}</Badge></TableCell>
                    <TableCell className="text-right">
                      {o.status === "Completed" ? (
                        <Button size="sm" variant="ghost" onClick={() => setReportOrder(o)}>
                          <FileText className="h-3.5 w-3.5 mr-1" />View report
                        </Button>
                      ) : <span className="text-[11px] text-muted-foreground">Awaiting</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="text-[11px] text-muted-foreground mt-2">
              Lab charges are billed and collected in Diagnostics — they are not part of the Day Care bill.
            </p>
          </CardContent>
        </Card>
      )}

      <LabReportViewerDialog order={reportOrder} onClose={() => setReportOrder(null)} />

      {/* Medicines — billed and paid at the Pharmacy counter */}
      {rxOrders.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Receipt className="h-4 w-4" />Pharmacy medicines
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {(rxOrders as any[]).map((o) => (
              <div key={o.id} className="rounded-md border border-border p-3">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <Badge variant="outline" className="text-[10px]">{o.status}</Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {o.bill?.paymentStatus === "Paid" ? "Paid at pharmacy" : "Payment pending at pharmacy"}
                  </Badge>
                  {o.bill?.invoiceNo && <span className="text-[11px] text-muted-foreground">Invoice {o.bill.invoiceNo}</span>}
                  {o.bill?.netAmount != null && (
                    <span className="text-[11px] text-muted-foreground">₹{Number(o.bill.netAmount).toLocaleString()} · {o.bill.paymentMode}</span>
                  )}
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Medicine</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(o.items || []).map((it: any) => {
                      const cancelled = it.status === "Cancelled";
                      return (
                        <TableRow key={it.id} className={cancelled ? "opacity-70" : undefined}>
                          <TableCell className="text-xs font-medium">
                            <span className={cancelled ? "line-through" : undefined}>{it.medicineName}</span>
                            {cancelled && (
                              <>
                                <Badge variant="outline" className="ml-2 text-[10px] text-destructive border-destructive/40">Cancelled</Badge>
                                <span className="block text-[10px] text-muted-foreground">
                                  {it.cancelReason || "No reason"}
                                  {it.cancelledByName ? ` · by ${it.cancelledByName}` : ""}
                                  {it.cancelledAt ? ` · ${istDisplayDateTime(it.cancelledAt)}` : ""}
                                </span>
                              </>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-right">{Number(it.quantity)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ))}
            <p className="text-[11px] text-muted-foreground">
              Medicines are billed at the Pharmacy counter and are not part of this Day Care bill. Stock is deducted
              only after the pharmacy collects payment and dispenses.
            </p>
          </CardContent>
        </Card>
      )}

      {medTxns.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2"><History className="h-4 w-4" />Medicine audit trail</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Medicine</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead className="text-center">Qty</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Staff</TableHead>
                  <TableHead>Ref</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {medTxns.map((t: any) => (
                  <TableRow key={t.id}>
                    <TableCell className="text-xs">{istDisplayDateTime(t.createdAt)}</TableCell>
                    <TableCell className="text-xs font-medium">{t.medicineName}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[10px] ${txnColor[t.txnType] || ""}`}>{txnLabel[t.txnType] || t.txnType}</Badge>
                    </TableCell>
                    <TableCell className="text-center text-xs">{Number(t.qty)}</TableCell>
                    <TableCell className="text-right text-xs">₹{Number(t.amount).toLocaleString()}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{t.reason || "—"}</TableCell>
                    <TableCell className="text-xs">{t.staffName || "—"}</TableCell>
                    <TableCell className="text-[10px] text-muted-foreground">{t.reference || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <MedicineReturnDialog
        open={!!medDialog}
        onOpenChange={(o) => !o && setMedDialog(null)}
        mode={medDialog?.mode || "return"}
        item={medDialog ? { id: medDialog.item.id, name: medDialog.item.name, qty: Number(medDialog.item.qty), unitPrice: Number(medDialog.item.unitPrice) } : null}
        medicines={medicineOptions}
        onDone={async () => {
          await Promise.all([refetchItems(), refetchTxns()]);
          qc.invalidateQueries({ queryKey: ["pharmacy"] });
          qc.invalidateQueries({ queryKey: ["daycare"] });
        }}
      />

      {/* Billing & closure */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Receipt className="h-4 w-4" />Billing</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4 justify-between">
            <div className="space-y-1 text-sm">
              <div className="flex gap-6"><span className="text-muted-foreground">{openBill || !paidBills.length ? "Subtotal" : "Unbilled subtotal"}</span><span className="font-medium">₹{(openBill ? Number(openBill.subtotal) : subtotal).toLocaleString()}</span></div>
              <div className="flex gap-6 items-center">
                <span className="text-muted-foreground">Discount</span>
                {openBill ? <span>₹{Number(openBill.discount).toLocaleString()}</span> : (
                  <Input type="number" min={0} className="w-24 h-8" value={discount} onChange={(e) => setDiscount(Math.max(0, +e.target.value || 0))} />
                )}
              </div>
              <div className="flex gap-6 text-base font-bold border-t border-border pt-1">
                <span>{openBill ? "Pending bill" : "Grand total"}</span><span>₹{openBillTotal.toLocaleString()}</span>
              </div>
              {openBill && Number(openBill.amountPaid) > 0 && (
                <div className="flex gap-6 text-xs">
                  <span className="text-muted-foreground">Paid so far / balance</span>
                  <span>₹{Number(openBill.amountPaid).toLocaleString()} / ₹{(Number(openBill.grandTotal) - Number(openBill.amountPaid)).toLocaleString()}</span>
                </div>
              )}

              {paidBills.length > 0 && (
                <div className="flex gap-6 text-xs text-muted-foreground">
                  <span>Already paid</span>
                  <span>₹{paidBills.reduce((s: number, b: any) => s + (Number(b.grandTotal) || 0), 0).toLocaleString()}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-2">
              {!openBill && !caseClosed && (
                <Button onClick={generateBill} disabled={busy || pendingItems.length === 0}>
                  <Receipt className="h-4 w-4 mr-1" />
                  {paidBills.length ? "Generate supplementary bill" : "Generate bill"}
                </Button>
              )}
              {openBill && (
                <Button onClick={() => setPaymentOpen(true)} disabled={busy}>
                  <IndianRupee className="h-4 w-4 mr-1" />
                  {Number(openBill.amountPaid) > 0 ? "Collect balance" : "Collect payment"}
                </Button>
              )}

              {!openBill && paidBills.length > 0 && pendingItems.length === 0 && !caseClosed && (
                <Button onClick={completeCase} disabled={busy}>
                  <CheckCircle className="h-4 w-4 mr-1" />Complete case
                </Button>
              )}
              {caseClosed && (
                <Badge className="text-xs bg-success/10 text-success border-success/30">Case completed</Badge>
              )}
            </div>
          </div>

          {/* Every bill raised for this case — paid bills stay untouched */}
          {bills.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
              {bills.map((b: any) => (
                <Button
                  key={b.id}
                  size="sm"
                  variant="outline"
                  onClick={() => { setViewBillId(b.id); setBillOpen(true); }}
                >
                  <FileText className="h-4 w-4 mr-1" />
                  {Number(b.billSeq) > 1 ? `Supplementary ${b.billSeq}` : "Bill"} · ₹{Number(b.grandTotal).toLocaleString()}
                  <Badge
                    variant="outline"
                    className={`ml-2 text-[10px] ${b.paymentStatus === "Paid" ? "bg-success/10 text-success border-success/30" : ""}`}
                  >
                    {b.paymentStatus}
                  </Badge>
                </Button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <DayCareBillDialog open={billOpen} onOpenChange={setBillOpen} doc={billDoc} />

      <DayCarePaymentDialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        bill={openBill}
        busy={busy}
        onCollect={collectPayment}
      />
    </div>
  );
};

export default DayCareCase;
