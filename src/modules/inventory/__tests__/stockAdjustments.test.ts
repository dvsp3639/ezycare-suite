import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { stockAdjustmentService } from "../stockAdjustments";
const input = { source: "medicine" as const, itemId: "item", batchNo: "B", direction: "decrease" as const, quantity: 5, reason: "Damage" };
describe("stock adjustment confirmed server results", () => {
  beforeEach(() => rpc.mockReset());
  it("does not report success for an unconfirmed request", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(stockAdjustmentService.request(input)).rejects.toThrow("not confirmed");
  });
  it("does not report approval when the server returns Pending", async () => {
    rpc.mockResolvedValue({ data: { id: "request", status: "Pending" }, error: null });
    await expect(stockAdjustmentService.review("request", true)).rejects.toThrow("not confirmed");
  });
  it("propagates denied approval rather than masking it", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("Not authorized for adjustment") });
    await expect(stockAdjustmentService.review("request", true)).rejects.toThrow("Not authorized");
  });
  it("preserves the hospital identity returned by an approved review", async () => {
    rpc.mockResolvedValue({ data: { id: "request", hospital_id: "hospital-A", status: "Approved", stock_before: 100, stock_after: 95 }, error: null });
    await expect(stockAdjustmentService.review("request", true)).resolves.toMatchObject({ hospitalId: "hospital-A", status: "Approved", stockBefore: 100, stockAfter: 95 });
  });
});