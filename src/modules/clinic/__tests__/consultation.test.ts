import { describe, expect, it, vi } from "vitest";
import { persistConsultationInOrder } from "../consultation";

const writes = (log: string[], fail?: string) => {
  const step = (name: string) => vi.fn(async () => { log.push(name); if (name === fail) throw new Error(`${name} failed`); });
  return {
    saveVitals: step("vitals"),
    saveLabOrders: step("labs"),
    saveFollowUp: step("followup"),
    syncPrescription: step("rx"),
    saveConsultation: vi.fn(async (complete: boolean) => { log.push(complete ? "complete" : "save"); }),
  };
};

describe("consultation save-before-complete", () => {
  it("marks the visit complete only after every other write", async () => {
    const log: string[] = [];
    await persistConsultationInOrder(writes(log), true);
    expect(log).toEqual(["vitals", "labs", "followup", "rx", "complete"]);
  });
  it.each(["vitals", "labs", "followup", "rx"])("never completes the visit when %s fails", async (fail) => {
    const log: string[] = [];
    const w = writes(log, fail);
    await expect(persistConsultationInOrder(w, true)).rejects.toThrow(`${fail} failed`);
    expect(w.saveConsultation).not.toHaveBeenCalled();
  });
  it("Save Progress saves without completing", async () => {
    const log: string[] = [];
    const w = writes(log);
    await persistConsultationInOrder(w, false);
    expect(w.saveConsultation).toHaveBeenCalledWith(false);
  });
  it("skips optional writes that have nothing to save", async () => {
    const log: string[] = [];
    const w = writes(log);
    await persistConsultationInOrder({ syncPrescription: w.syncPrescription, saveConsultation: w.saveConsultation }, true);
    expect(log).toEqual(["rx", "complete"]);
  });
});
