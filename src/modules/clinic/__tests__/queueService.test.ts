import { beforeEach, describe, expect, it, vi } from "vitest";
import { clinicService } from "../services";

const { builder, from } = vi.hoisted(() => {
  const builder = { update: vi.fn(), eq: vi.fn(), select: vi.fn(), single: vi.fn() };
  return { builder, from: vi.fn(() => builder) };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
beforeEach(() => {
  vi.clearAllMocks();
  builder.update.mockReturnValue(builder);
  builder.eq.mockReturnValue(builder);
  builder.select.mockReturnValue(builder);
});
describe("existing appointment update API", () => {
  it("writes only status with the expected persisted status and returns confirmed identity", async () => {
    builder.single.mockResolvedValue({ data: { id: "qa", status: "In Consultation", token_no: 17 }, error: null });
    const result = await clinicService.updateAppointment("qa", { status: "In Consultation" }, "Waiting");
    expect(from).toHaveBeenCalledWith("appointments");
    expect(builder.update).toHaveBeenCalledWith({ status: "In Consultation" });
    expect(builder.eq.mock.calls).toEqual([["id", "qa"], ["status", "Waiting"]]);
    expect(result).toMatchObject({ id: "qa", status: "In Consultation", tokenNo: 17 });
  });
  it("rejects zero updated rows rather than claiming success", async () => {
    builder.single.mockResolvedValue({ data: null, error: { code: "PGRST116" } });
    await expect(clinicService.updateAppointment("qa", { status: "Cancelled" }, "Waiting")).rejects.toThrow("Appointment changed or is unavailable");
  });
  it("propagates backend transition errors", async () => {
    const error = { code: "23514", message: "Only a Waiting appointment can be started" };
    builder.single.mockResolvedValue({ data: null, error });
    await expect(clinicService.updateAppointment("qa", { status: "In Consultation" }, "Cancelled")).rejects.toEqual(error);
  });
});