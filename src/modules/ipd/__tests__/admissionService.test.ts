import { beforeEach, describe, expect, it, vi } from "vitest";
import { ipdService } from "../services";
const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from } }));
beforeEach(() => vi.clearAllMocks());
describe("atomic IPD admission", () => {
  it("uses one transaction for admission, bed and bill and returns confirmed identity", async () => {
    rpc.mockResolvedValue({ data: { success: true, admission: { id: "admission", admission_number: "IPD-000001", bed_id: "bed" } }, error: null });
    const admission = await ipdService.createAdmission({ patient_id: "patient", bed_id: "bed", admitting_doctor: "Doctor" });
    expect(rpc).toHaveBeenCalledWith("admit_ipd_patient", expect.objectContaining({ _payload: expect.objectContaining({ patient_id: "patient", bed_id: "bed" }) }));
    expect(from).not.toHaveBeenCalled();
    expect(admission).toMatchObject({ id: "admission", admissionNumber: "IPD-000001", bedId: "bed" });
  });
  it("never reports a rejected duplicate as an admission", async () => {
    rpc.mockResolvedValue({ data: { success: false, error: "Patient already has an active admission" }, error: null });
    await expect(ipdService.createAdmission({ patient_id: "patient", bed_id: "bed", admitting_doctor: "Doctor" })).rejects.toThrow("Patient already has an active admission");
  });
  it("rejects missing patient or bed context before any write", async () => {
    await expect(ipdService.createAdmission({ admitting_doctor: "Doctor" })).rejects.toThrow("Select a patient, doctor and available bed");
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });
});