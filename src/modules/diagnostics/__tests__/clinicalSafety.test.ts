import { describe, expect, it } from "vitest";
import { classifyResult, DEFAULT_LAB_REPORT_CONFIG } from "@/lib/labReportConfig";
import { resolveReferenceRange } from "../rangeResolution";

describe("laboratory classification safety", () => {
  it("does not invent critical or borderline thresholds", () => {
    expect(classifyResult("200", "70-100").status).toBe("high");
    expect(classifyResult("71", "70-100").status).toBe("normal");
  });
  it("does not label qualitative results normal or critical", () => {
    expect(classifyResult("Positive", "Negative").status).toBe("not-applicable");
    expect(classifyResult("Positive", "Negative", true)).toMatchObject({ status: "not-applicable", isAbnormal: true });
  });
  it("does not strip text to make a numeric result", () => {
    expect(classifyResult("90 mg/dL", "70-100").status).toBe("not-applicable");
    expect(classifyResult("1,000", "70-100").status).toBe("not-applicable");
  });
  it("keeps missing or inverted ranges unclassified", () => {
    expect(classifyResult("90", "").status).toBe("unclassified");
    expect(classifyResult("90", "100-70").status).toBe("unclassified");
  });
  it("respects inclusive and exclusive configured bounds", () => {
    expect(classifyResult("200", "<200").status).toBe("high");
    expect(classifyResult("200", "<=200").status).toBe("normal");
    expect(classifyResult("40", ">40").status).toBe("low");
  });
  it("does not supply accreditation, verification QR or turnaround promises", () => {
    expect(DEFAULT_LAB_REPORT_CONFIG.accreditation).toEqual([]);
    expect(DEFAULT_LAB_REPORT_CONFIG.showQrCode).toBe(false);
    expect(DEFAULT_LAB_REPORT_CONFIG.turnaroundTime).toBe("");
  });
});

describe("reference range applicability", () => {
  it("selects by sex and structured age instead of first row", () => {
    expect(resolveReferenceRange([
      { sex: "male", normalRange: "10-20" },
      { sex: "female", minAge: 18, maxAge: "50", normalRange: "30-40" },
    ], 25, "Female")).toBe("30-40");
  });
  it("rejects ambiguous applicability", () => {
    expect(() => resolveReferenceRange([{ normalRange: "1-2" }, { normalRange: "3-4" }], 25, "Male")).toThrow("Multiple reference ranges");
  });
  it("requires review of legacy free-text ages", () => {
    expect(() => resolveReferenceRange([{ maxAge: "Adult", normalRange: "1-2" }], 25, "Male")).toThrow("laboratory review");
  });
  it("does not select age-specific ranges without patient age", () => {
    expect(resolveReferenceRange([{ minAge: 18, normalRange: "1-2" }], null, "Male")).toBe("");
  });
});