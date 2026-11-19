import { beforeEach, describe, expect, it, vi } from "vitest";
import { followupService } from "../services";

const { builder, from, rpc } = vi.hoisted(() => {
  const b: any = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    or: vi.fn(),
  };
  // The service awaits the query builder directly, so make it thenable.
  b.then = (resolve: (value: unknown) => void) => resolve({ data: [], error: null });
  return { builder: b, from: vi.fn(() => b), rpc: vi.fn(async () => ({ data: null, error: null })) };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from, rpc, auth: { getUser: async () => ({ data: { user: null } }) } },
}));

beforeEach(() => {
  vi.clearAllMocks();
  for (const method of [builder.select, builder.eq, builder.order, builder.limit, builder.or]) {
    method.mockReturnValue(builder);
  }
});

describe("follow-up care patient search treats typed text as search text", () => {
  it("removes filter syntax from a typed search before it reaches the database", async () => {
    await followupService.listEntitlements("hospital-1", { search: "Ravi,mobile.eq.9999999999" });
    expect(builder.or).toHaveBeenCalledTimes(1);
    const filter = builder.or.mock.calls[0][0] as string;
    expect(filter).toBe(
      "mobile.ilike.%Ravi mobile eq 9999999999%,registration_number.ilike.%Ravi mobile eq 9999999999%,patient_name.ilike.%Ravi mobile eq 9999999999%",
    );
    // Only the three fixed column separators may survive.
    expect(filter.split(",")).toHaveLength(3);
  });

  it("keeps the search inside the caller's hospital", async () => {
    await followupService.listEntitlements("hospital-1", { search: "98765" });
    expect(from).toHaveBeenCalledWith("followup_entitlements");
    expect(builder.eq).toHaveBeenCalledWith("hospital_id", "hospital-1");
  });

  it("runs no search when typed text is only filter characters", async () => {
    await followupService.listEntitlements("hospital-1", { search: `%,::"()'` });
    expect(builder.or).not.toHaveBeenCalled();
  });

  it("sanitizes a QR payload lookup the same way", async () => {
    await followupService.lookup("hospital-1", "https://opd.ezyop.in/?uhid=UH-100%,hospital_id.neq.other");
    expect(rpc).toHaveBeenCalledWith("expire_followup_entitlements");
    expect(builder.or).toHaveBeenCalledTimes(1);
    const filter = builder.or.mock.calls[0][0] as string;
    expect(filter).not.toContain("hospital_id.neq");
    expect(filter).toContain("UH-100 hospital id neq other");
    expect(filter.split(",")).toHaveLength(3);
  });
});
