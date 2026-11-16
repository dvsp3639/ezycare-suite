import { supabase } from "@/integrations/supabase/client";
import { istDateStr } from "@/lib/datetime";
import { readAllPages } from "@/modules/accounts/reporting";
import { requestIdentity, clearRequestIdentity } from '@/modules/pharmacy/safety';
import type {
  PayableInvoice, PayableTotals, PaymentSplit, PurchaseReturn,
  Supplier, SupplierSummary, VendorPayment,
} from "./types";

const num = (v: any) => Number(v) || 0;

function mapSupplier(r: any): Supplier {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    name: r.name,
    contactPerson: r.contact_person,
    mobile: r.mobile,
    contact: r.contact,
    email: r.email,
    gstNo: r.gst_no,
    address: r.address,
    paymentTerms: r.payment_terms || "Credit",
    creditDays: num(r.credit_days),
    status: (r.status || "Active") as Supplier["status"],
    createdAt: r.created_at,
  };
}

const KNOWN_STATUSES = ["UNPAID", "PARTIALLY PAID", "PAID", "OVERDUE"];

/** Legacy bills created before payables tracking carry Paid/Pending/Partial — derive a payable status. */
function normaliseStatus(raw: string | null, outstanding: number, dueDate: string | null): string {
  if (raw && KNOWN_STATUSES.includes(raw)) return raw;
  const today = istDateStr();
  if (outstanding <= 0.009) return "PAID";
  if (dueDate && dueDate < today) return "OVERDUE";
  return "UNPAID";
}

function mapInvoice(r: any): PayableInvoice {
  return {
    id: r.id,
    vendorId: r.vendor_id,
    vendor: r.vendor,
    invoiceNo: r.invoice_no,
    billDate: r.bill_date,
    receivedDate: r.received_date,
    poNumber: r.po_number,
    paymentTerms: r.payment_terms,
    creditDays: num(r.credit_days),
    dueDate: r.due_date,
    totalAmount: num(r.total_amount),
    netPayable: r.net_payable === null ? null : num(r.net_payable),
    paidAmount: num(r.paid_amount),
    creditAmount: num(r.credit_amount),
    outstandingAmount: num(r.outstanding_amount),
    paymentStatus: normaliseStatus(r.payment_status, num(r.outstanding_amount), r.due_date),
  };
}

function mapPayment(r: any): VendorPayment {
  return {
    id: r.id,
    vendorId: r.vendor_id,
    vendorName: r.vendor_name,
    purchaseBillId: r.purchase_bill_id,
    kind: r.kind,
    amount: num(r.amount),
    paymentMode: r.payment_mode,
    referenceNo: r.reference_no,
    paidOn: r.paid_on,
    notes: r.notes,
    createdByName: r.created_by_name,
    createdAt: r.created_at,
  };
}

export const payablesService = {
  // ─── Supplier master (reuses existing `vendors` table) ───
  async listSuppliers(includeInactive = true): Promise<Supplier[]> {
    let q = supabase.from("vendors").select("*").order("name");
    if (!includeInactive) q = q.eq("status", "Active");
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map(mapSupplier);
  },

  async saveSupplier(input: Partial<Supplier> & { name: string }): Promise<Supplier> {
    const payload: any = {
      name: input.name.trim(),
      contact_person: input.contactPerson || null,
      mobile: input.mobile || null,
      contact: input.mobile || input.contact || null,
      email: input.email || null,
      gst_no: input.gstNo || null,
      address: input.address || null,
      payment_terms: input.paymentTerms || "Credit",
      credit_days: input.creditDays ?? 30,
      status: input.status || "Active",
    };
    if (input.id) {
      const { data, error } = await supabase.from("vendors").update(payload).eq("id", input.id).select().single();
      if (error) throw error;
      return mapSupplier(data);
    }
    const { data: uh } = await supabase.rpc("get_user_hospital_id", { _user_id: (await supabase.auth.getUser()).data.user?.id as string });
    const { data, error } = await supabase.from("vendors").insert({ ...payload, hospital_id: uh as any }).select().single();
    if (error) throw error;
    return mapSupplier(data);
  },

  async setSupplierStatus(id: string, status: "Active" | "Inactive"): Promise<void> {
    const { error } = await supabase.from("vendors").update({ status }).eq("id", id);
    if (error) throw error;
  },

  // ─── Supplier ledger ───
  async listPayableInvoices(filters?: { from?: string; to?: string; vendorId?: string; status?: string }): Promise<PayableInvoice[]> {
    let q = supabase
      .from("purchase_bills")
      .select("id,vendor_id,vendor,invoice_no,bill_date,received_date,po_number,payment_terms,credit_days,due_date,total_amount,net_payable,paid_amount,credit_amount,outstanding_amount,payment_status")
      .order("bill_date", { ascending: false });
    if (filters?.from) q = q.gte("bill_date", filters.from);
    if (filters?.to) q = q.lte("bill_date", filters.to);
    if (filters?.vendorId) q = q.eq("vendor_id", filters.vendorId);
    const data = await readAllPages<any>((start, end) => q.order("id").range(start, end));
    let rows = (data || []).map(mapInvoice);
    if (filters?.status) rows = rows.filter((r) => r.paymentStatus === filters.status);
    return rows;
  },

  async listPayments(filters?: { vendorId?: string; billId?: string }): Promise<VendorPayment[]> {
    let q = supabase.from("vendor_payments").select("*").order("created_at", { ascending: false });
    if (filters?.vendorId) q = q.eq("vendor_id", filters.vendorId);
    if (filters?.billId) q = q.eq("purchase_bill_id", filters.billId);
    const data = await readAllPages<any>((start, end) => q.order("id").range(start, end));
    return (data || []).map(mapPayment);
  },

  async listReturns(billId?: string): Promise<PurchaseReturn[]> {
    let q = supabase.from("purchase_returns").select("*").order("created_at", { ascending: false });
    if (billId) q = q.eq("purchase_bill_id", billId);
    const data = await readAllPages<any>((start, end) => q.order("id").range(start, end));
    return (data || []).map((r: any) => ({
      id: r.id,
      purchaseBillId: r.purchase_bill_id,
      vendorId: r.vendor_id,
      vendorName: r.vendor_name,
      returnNo: r.return_no,
      returnDate: r.return_date,
      reason: r.reason,
      totalValue: num(r.total_value),
      createdByName: r.created_by_name,
      createdAt: r.created_at,
    }));
  },

  async listBillItems(billId: string) {
    const { data, error } = await supabase
      .from("purchase_bill_items")
      .select("id,medicine_id,medicine_name,batch_no,expiry_date,quantity,free_quantity,purchase_rate,amount")
      .eq("purchase_bill_id", billId)
      .order("medicine_name");
    if (error) throw error;
    return (data || []).map((r: any) => ({
      id: r.id,
      medicineName: r.medicine_name,
      batchNo: r.batch_no,
      expiryDate: r.expiry_date,
      quantity: num(r.quantity),
      freeQuantity: num(r.free_quantity),
      purchaseRate: num(r.purchase_rate),
      amount: num(r.amount),
    }));
  },

  async listAudit(limit = 200) {
    const { data, error } = await supabase
      .from("vendor_ledger_audit")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return data || [];
  },

  // ─── Actions (atomic RPCs) ───
  async recordPayment(args: { vendorId?: string | null; billId?: string | null; splits: PaymentSplit[]; notes?: string; paidOn?: string }) {
    const scope=`pharmacy:supplier-payment:${args.billId || args.vendorId}`;
    const { data, error } = await (supabase as any).rpc("pharmacy_record_vendor_payment", {
      _request_id:requestIdentity(scope),
      _vendor_id: args.vendorId || null,
      _bill_id: args.billId || null,
      _splits: args.splits as any,
      _notes: args.notes || null,
      _paid_on: args.paidOn || null,
    });
    if (error) throw error;
    clearRequestIdentity(scope);
    return data as any;
  },

  async createReturn(args: { billId: string; items: { billItemId: string; quantity: number; rate?: number }[]; reason?: string; returnDate?: string }) {
    const scope=`pharmacy:supplier-return:${args.billId}`;
    const { data, error } = await (supabase as any).rpc("pharmacy_create_purchase_return", {
      _request_id:requestIdentity(scope),
      _bill_id: args.billId,
      _items: args.items as any,
      _reason: args.reason || null,
      _return_date: args.returnDate || null,
    });
    if (error) throw error;
    clearRequestIdentity(scope);
    return data as any;
  },

  async allocateAdvance(vendorId: string, billId: string, amount: number) {
    const scope=`pharmacy:supplier-advance:${billId}`;
    const { data, error } = await (supabase as any).rpc("pharmacy_allocate_vendor_advance", {
      _request_id:requestIdentity(scope),
      _vendor_id: vendorId,
      _bill_id: billId,
      _amount: amount,
    });
    if (error) throw error;
    clearRequestIdentity(scope);
    return data as any;
  },

  // ─── Aggregations (single source: purchase_bills + vendor_payments + returns) ───
  summarise(invoices: PayableInvoice[], payments: VendorPayment[], returns: PurchaseReturn[]): PayableTotals {
    const today = istDateStr();
    const advances = payments.filter((p) => p.kind === "advance").reduce((s, p) => s + p.amount, 0);
    const allocated = payments.filter((p) => p.kind === "advance_allocation").reduce((s, p) => s + p.amount, 0);
    return {
      totalPurchases: invoices.reduce((s, i) => s + (i.netPayable ?? i.totalAmount), 0),
      totalPaid: invoices.reduce((s, i) => s + i.paidAmount, 0),
      totalOutstanding: invoices.reduce((s, i) => s + i.outstandingAmount, 0),
      totalOverdue: invoices.filter((i) => i.outstandingAmount > 0 && i.dueDate && i.dueDate < today)
        .reduce((s, i) => s + i.outstandingAmount, 0),
      advances: Math.max(advances - allocated, 0),
      returns: returns.reduce((s, r) => s + r.totalValue, 0),
    };
  },

  supplierSummaries(invoices: PayableInvoice[], payments: VendorPayment[], returns: PurchaseReturn[]): SupplierSummary[] {
    const today = istDateStr();
    const map = new Map<string, SupplierSummary>();
    const key = (id: string | null, name: string) => id || `name:${name.toLowerCase()}`;
    for (const inv of invoices) {
      const k = key(inv.vendorId, inv.vendor);
      const s = map.get(k) || { vendorId: inv.vendorId, vendorName: inv.vendor, totalPurchases: 0, totalPaid: 0, totalOutstanding: 0, overdue: 0, advanceRemaining: 0, returns: 0 };
      s.totalPurchases += inv.netPayable ?? inv.totalAmount;
      s.totalPaid += inv.paidAmount;
      s.totalOutstanding += inv.outstandingAmount;
      if (inv.outstandingAmount > 0 && inv.dueDate && inv.dueDate < today) s.overdue += inv.outstandingAmount;
      map.set(k, s);
    }
    for (const r of returns) {
      const k = key(r.vendorId, r.vendorName);
      const s = map.get(k);
      if (s) s.returns += r.totalValue;
    }
    for (const p of payments) {
      if (p.kind !== "advance" && p.kind !== "advance_allocation") continue;
      const k = key(p.vendorId, p.vendorName);
      const s = map.get(k) || { vendorId: p.vendorId, vendorName: p.vendorName, totalPurchases: 0, totalPaid: 0, totalOutstanding: 0, overdue: 0, advanceRemaining: 0, returns: 0 };
      s.advanceRemaining += p.kind === "advance" ? p.amount : -p.amount;
      map.set(k, s);
    }
    return Array.from(map.values()).sort((a, b) => b.totalOutstanding - a.totalOutstanding);
  },
};
