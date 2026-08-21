import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { payablesService } from "./services";
import type { PaymentSplit, Supplier } from "./types";

const KEYS = {
  suppliers: ["payables", "suppliers"] as const,
  invoices: (f?: any) => ["payables", "invoices", f ?? {}] as const,
  payments: (f?: any) => ["payables", "payments", f ?? {}] as const,
  returns: (billId?: string) => ["payables", "returns", billId ?? "all"] as const,
  billItems: (billId: string) => ["payables", "bill-items", billId] as const,
  audit: ["payables", "audit"] as const,
};

function useInvalidatePayables() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["payables"] });
    qc.invalidateQueries({ queryKey: ["accounts"] });
    qc.invalidateQueries({ queryKey: ["inventory"] });
  };
}

export function useSuppliers(includeInactive = true) {
  return useQuery({ queryKey: [...KEYS.suppliers, includeInactive], queryFn: () => payablesService.listSuppliers(includeInactive) });
}

export function useSaveSupplier() {
  const invalidate = useInvalidatePayables();
  return useMutation({
    mutationFn: (input: Partial<Supplier> & { name: string }) => payablesService.saveSupplier(input),
    onSuccess: invalidate,
  });
}

export function useSetSupplierStatus() {
  const invalidate = useInvalidatePayables();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: "Active" | "Inactive" }) => payablesService.setSupplierStatus(id, status),
    onSuccess: invalidate,
  });
}

export function usePayableInvoices(filters?: { from?: string; to?: string; vendorId?: string; status?: string }) {
  return useQuery({ queryKey: KEYS.invoices(filters), queryFn: () => payablesService.listPayableInvoices(filters) });
}

export function useVendorPayments(filters?: { vendorId?: string; billId?: string }) {
  return useQuery({ queryKey: KEYS.payments(filters), queryFn: () => payablesService.listPayments(filters) });
}

export function usePurchaseReturns(billId?: string) {
  return useQuery({ queryKey: KEYS.returns(billId), queryFn: () => payablesService.listReturns(billId) });
}

export function usePurchaseBillItems(billId?: string) {
  return useQuery({
    queryKey: KEYS.billItems(billId || ""),
    queryFn: () => payablesService.listBillItems(billId as string),
    enabled: !!billId,
  });
}

export function useVendorLedgerAudit() {
  return useQuery({ queryKey: KEYS.audit, queryFn: () => payablesService.listAudit() });
}

export function useRecordVendorPayment() {
  const invalidate = useInvalidatePayables();
  return useMutation({
    mutationFn: (args: { vendorId?: string | null; billId?: string | null; splits: PaymentSplit[]; notes?: string; paidOn?: string }) =>
      payablesService.recordPayment(args),
    onSuccess: invalidate,
  });
}

export function useCreatePurchaseReturn() {
  const invalidate = useInvalidatePayables();
  return useMutation({
    mutationFn: (args: { billId: string; items: { billItemId: string; quantity: number; rate?: number }[]; reason?: string }) =>
      payablesService.createReturn(args),
    onSuccess: invalidate,
  });
}

export function useAllocateAdvance() {
  const invalidate = useInvalidatePayables();
  return useMutation({
    mutationFn: ({ vendorId, billId, amount }: { vendorId: string; billId: string; amount: number }) =>
      payablesService.allocateAdvance(vendorId, billId, amount),
    onSuccess: invalidate,
  });
}
