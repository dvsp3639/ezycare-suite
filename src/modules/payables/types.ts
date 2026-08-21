// Vendor Credit / Accounts Payable types

export type PayableStatus = "UNPAID" | "PARTIALLY PAID" | "PAID" | "OVERDUE";

export const VENDOR_PAYMENT_MODES = ["Cash", "UPI", "Card", "Bank Transfer", "Other"] as const;
export type VendorPaymentMode = (typeof VENDOR_PAYMENT_MODES)[number];

export interface Supplier {
  id: string;
  hospitalId: string;
  name: string;
  contactPerson: string | null;
  mobile: string | null;
  contact: string | null;
  email: string | null;
  gstNo: string | null;
  address: string | null;
  paymentTerms: string;
  creditDays: number;
  status: "Active" | "Inactive";
  createdAt: string;
}

export interface PayableInvoice {
  id: string;
  vendorId: string | null;
  vendor: string;
  invoiceNo: string | null;
  billDate: string;
  receivedDate: string | null;
  poNumber: string | null;
  paymentTerms: string | null;
  creditDays: number;
  dueDate: string | null;
  totalAmount: number;
  netPayable: number | null;
  paidAmount: number;
  creditAmount: number;
  outstandingAmount: number;
  paymentStatus: PayableStatus | string;
}

export interface VendorPayment {
  id: string;
  vendorId: string | null;
  vendorName: string;
  purchaseBillId: string | null;
  kind: "payment" | "advance" | "advance_allocation" | string;
  amount: number;
  paymentMode: string;
  referenceNo: string | null;
  paidOn: string;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface PurchaseReturn {
  id: string;
  purchaseBillId: string;
  vendorId: string | null;
  vendorName: string;
  returnNo: string | null;
  returnDate: string;
  reason: string | null;
  totalValue: number;
  createdByName: string | null;
  createdAt: string;
}

export interface PaymentSplit {
  mode: VendorPaymentMode;
  amount: number;
  referenceNo?: string;
}

export interface SupplierSummary {
  vendorId: string | null;
  vendorName: string;
  totalPurchases: number;
  totalPaid: number;
  totalOutstanding: number;
  overdue: number;
  advanceRemaining: number;
  returns: number;
}

export interface PayableTotals {
  totalPurchases: number;
  totalPaid: number;
  totalOutstanding: number;
  totalOverdue: number;
  advances: number;
  returns: number;
}
