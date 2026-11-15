import { beforeEach, describe, expect, it, vi } from "vitest";
import { staffService } from "../services";

const { builder, from } = vi.hoisted(() => {
  const builder = { update: vi.fn(), eq: vi.fn(), select: vi.fn(), single: vi.fn(), order: vi.fn(), range: vi.fn() };
  return { builder, from: vi.fn(() => builder) };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
beforeEach(() => {
  vi.clearAllMocks();
  for (const method of [builder.update, builder.eq, builder.select, builder.order]) method.mockReturnValue(builder);
});

describe("staff history containment and confirmed persistence", () => {
  it("deactivates an employee rather than deleting dependent history", async () => {
    builder.single.mockResolvedValue({ data: { id: "employee" }, error: null });
    await staffService.deleteStaff("employee");
    expect(from).toHaveBeenCalledWith("staff_members");
    expect(builder.update).toHaveBeenCalledWith({ status: "Inactive" });
    expect(builder.eq).toHaveBeenCalledWith("id", "employee");
  });
  it("rejects zero-row employee updates", async () => {
    builder.single.mockResolvedValue({ data: null, error: null });
    await expect(staffService.updateStaff("missing", { status: "Inactive" })).rejects.toThrow("unavailable");
  });
  it("rejects salary Paid status without any database write", async () => {
    await expect(staffService.updateSalaryRecord("salary", { status: "Paid" })).rejects.toThrow("persisted");
    expect(from).not.toHaveBeenCalled();
  });
  it("rejects unaudited advance approval without any database write", async () => {
    await expect(staffService.updateAdvance("advance", { status: "Approved" })).rejects.toThrow("audited");
    expect(from).not.toHaveBeenCalled();
  });
  it("does not fetch bank or government identifiers in the directory", async () => {
    builder.range.mockResolvedValue({ data: [], error: null });
    await staffService.getStaff();
    const fields = builder.select.mock.calls[0][0].split(",");
    expect(fields).not.toContain("bank_account");
    expect(fields).not.toContain("aadhar_no");
    expect(fields).not.toContain("pan_no");
    expect(fields).toContain("employee_id");
  });
  it("rejects a failed page instead of reporting an empty directory", async () => {
    builder.range.mockResolvedValue({ data: null, error: { message: "Unavailable" } });
    await expect(staffService.getStaff()).rejects.toThrow("Unavailable");
  });
});