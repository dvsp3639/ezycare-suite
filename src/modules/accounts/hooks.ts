import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { accountsService } from "./services";
import type { OperatingExpense, PurchaseBill } from "./types";

// User + all hospital memberships scope the cache. This is not backend authorization.
function useFinancialScope() {
  const { user, roles } = useAuth();
  return { userId: user?.id, hospitals: roles.map(role => role.hospital_id || "").sort() };
}

export const useRevenue = (from: string, to: string) => {
  const scope = useFinancialScope();
  return useQuery({
    queryKey: ["accounts", "revenue", scope, from, to],
    queryFn: () => accountsService.getRevenue(from, to),
    enabled: !!scope.userId && !!from && !!to && from <= to,
    refetchInterval: 30_000, refetchOnWindowFocus: true,
  });
};

export const useExpenses = (from: string, to: string) => {
  const scope = useFinancialScope();
  return useQuery({
    queryKey: ["accounts", "expenses", scope, from, to],
    queryFn: () => accountsService.getExpenses(from, to),
    enabled: !!scope.userId && !!from && !!to && from <= to,
    refetchInterval: 30_000, refetchOnWindowFocus: true,
  });
};

export const useOperatingExpenses = (from?: string, to?: string) => {
  const scope = useFinancialScope();
  return useQuery({
    queryKey: ["accounts", "operating", scope, from, to],
    queryFn: () => accountsService.getOperatingExpenses(from, to),
    enabled: !!scope.userId,
  });
};

export const usePurchaseBills = (from?: string, to?: string) => {
  const scope = useFinancialScope();
  return useQuery({
    queryKey: ["accounts", "purchases", scope, from, to],
    queryFn: () => accountsService.getPurchaseBills(from, to),
    enabled: !!scope.userId && (!from || !to || from <= to),
    refetchInterval: 30_000, refetchOnWindowFocus: true,
  });
};

export const useCreateOperatingExpense = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: Partial<OperatingExpense>) => accountsService.createOperatingExpense(e),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["accounts"] }),
  });
};

export const useCreatePurchaseBill = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: Partial<PurchaseBill>) => accountsService.createPurchaseBill(b),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["accounts"] }),
  });
};

export const useDeleteOperatingExpense = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => accountsService.deleteOperatingExpense(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["accounts"] }),
  });
};

export const useDeletePurchaseBill = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => accountsService.deletePurchaseBill(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["accounts"] }),
  });
};
