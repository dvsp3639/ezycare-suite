import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export type AdjustmentSource = "medicine" | "inventory";
export type AdjustmentStatus = "Pending" | "Approved" | "Rejected";
export type AdjustmentDirection = "increase" | "decrease";

export const ADJUSTMENT_REASONS = ["Damage", "Expired", "Wastage", "Loss", "Other"] as const;

export interface StockAdjustment {
  id: string;
  hospitalId: string;
  source: AdjustmentSource;
  itemId: string;
  itemName: string;
  batchNo: string;
  direction: AdjustmentDirection;
  quantity: number;
  reason: string;
  notes: string;
  status: AdjustmentStatus;
  stockBefore: number | null;
  stockAfter: number | null;
  requestedByName: string;
  reviewedByName: string;
  reviewedAt: string | null;
  reviewNotes: string;
  createdAt: string;
}

function mapRow(r: any): StockAdjustment {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    source: r.source,
    itemId: r.item_id,
    itemName: r.item_name,
    batchNo: r.batch_no || "",
    direction: r.direction,
    quantity: Number(r.quantity) || 0,
    reason: r.reason || "",
    notes: r.notes || "",
    status: r.status,
    stockBefore: r.stock_before === null || r.stock_before === undefined ? null : Number(r.stock_before),
    stockAfter: r.stock_after === null || r.stock_after === undefined ? null : Number(r.stock_after),
    requestedByName: r.requested_by_name || "",
    reviewedByName: r.reviewed_by_name || "",
    reviewedAt: r.reviewed_at || null,
    reviewNotes: r.review_notes || "",
    createdAt: r.created_at,
  };
}

export const stockAdjustmentService = {
  async list(): Promise<StockAdjustment[]> {
    const { data, error } = await supabase
      .from("stock_adjustments" as any)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) throw error;
    return (data as any[] | null || []).map(mapRow);
  },

  async request(input: {
    source: AdjustmentSource;
    itemId: string;
    batchNo: string;
    direction: AdjustmentDirection;
    quantity: number;
    reason: string;
    notes?: string;
  }): Promise<StockAdjustment> {
    const { data, error } = await supabase.rpc("request_stock_adjustment" as any, {
      _source: input.source,
      _item_id: input.itemId,
      _batch_no: input.batchNo || "",
      _direction: input.direction,
      _quantity: input.quantity,
      _reason: input.reason,
      _notes: input.notes || "",
    });
    if (error) throw error;
    if (!data || typeof data !== "object" || !(data as any).id) throw new Error("Adjustment was not confirmed");
    return mapRow(data);
  },

  async review(adjustmentId: string, approve: boolean, notes?: string): Promise<StockAdjustment> {
    const { data, error } = await supabase.rpc("review_stock_adjustment" as any, {
      _adjustment_id: adjustmentId,
      _approve: approve,
      _notes: notes || "",
    });
    if (error) throw error;
    if (!data || typeof data !== "object" || (data as any).status !== (approve ? "Approved" : "Rejected")) throw new Error("Review was not confirmed");
    return mapRow(data);
  },

  /** Batches available for a given item name (rows share a name, differ by batch). */
  async batchesForItem(source: AdjustmentSource, itemName: string) {
    const table = source === "medicine" ? "medicines" : "inventory_items";
    const { data, error } = await supabase
      .from(table as any)
      .select("id,name,batch_no,expiry_date,stock")
      .eq("name", itemName);
    if (error) throw error;
    return (data as any[] | null || []).map((r) => ({
      id: r.id as string,
      batchNo: (r.batch_no as string) || "",
      expiryDate: (r.expiry_date as string) || "",
      stock: Number(r.stock) || 0,
    }));
  },
};

const KEY = ["inventory", "stock-adjustments"] as const;

export function useStockAdjustments() {
  const { user, roles } = useAuth();
  return useQuery({ queryKey: [...KEY, user?.id, roles.map(r => `${r.hospital_id}:${r.role}`).sort().join("|")], enabled: !!user, queryFn: stockAdjustmentService.list, refetchInterval: 30000 });
}

export function useRequestStockAdjustment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: stockAdjustmentService.request,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inventory"] }),
  });
}

export function useReviewStockAdjustment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, approve, notes }: { id: string; approve: boolean; notes?: string }) =>
      stockAdjustmentService.review(id, approve, notes),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inventory"] }),
  });
}
