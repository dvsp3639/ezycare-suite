import { describe, expect, it } from "vitest";
import { findTariff, isInForce, type BillingMasterItem } from "../master";

const item = (over: Partial<BillingMasterItem> = {}): BillingMasterItem => ({
  id: "1", hospitalId: "h", name: "Doctor Visit", code: "IPD_DOCTOR_VISIT",
  category: "Doctor / Consultation Charges", itemType: "SERVICE", billingUnit: "PER_VISIT",
  defaultRate: 500, taxRate: 0, taxInclusive: false, autoDaily: false, isActive: true,
  effectiveFrom: "2026-01-01", effectiveTo: null, sourceModule: "BILLING",
  inventoryItemId: null, description: null, createdByName: null, updatedByName: null,
  createdAt: "", updatedAt: "", ...over,
});

describe("billing master tariff resolution", () => {
  it("ignores inactive tariffs", () => {
    expect(isInForce(item({ isActive: false }))).toBe(false);
  });

  it("respects effective window", () => {
    expect(isInForce(item({ effectiveFrom: "2099-01-01" }))).toBe(false);
    expect(isInForce(item({ effectiveTo: "2020-01-01" }))).toBe(false);
    expect(isInForce(item())).toBe(true);
  });

  it("matches by code first, then by name", () => {
    const items = [item({ id: "a", code: null, name: "Doctor Visit" }), item({ id: "b" })];
    expect(findTariff(items, { code: "IPD_DOCTOR_VISIT", name: "Doctor Visit" })?.id).toBe("b");
    expect(findTariff(items, { name: "Doctor Visit" })?.id).toBe("a");
    expect(findTariff(items, { code: "MISSING" })).toBeUndefined();
  });
});

import { generateCode, isCodeTaken, findDuplicateByName, searchMaster, suggestBillingUnit } from "../master";

describe("billing master form helpers", () => {
  const items = [
    item({ id: "1", name: "Doctor Visit", code: "IPD-DOCTOR-VISIT" }),
    item({ id: "2", name: "Nursing Care", code: "IPD-NURSING-CARE", category: "Nursing Charges", billingUnit: "PER_DAY" }),
    item({ id: "3", name: "Physiotherapy Session", code: "IPD-PHYSIOTHERAPY-SESSION", isActive: false }),
  ];

  it("detects case-insensitive duplicates", () => {
    expect(findDuplicateByName(items, "doctor  visit")?.id).toBe("1");
    expect(findDuplicateByName(items, "Dressing")).toBeUndefined();
    expect(findDuplicateByName(items, "Doctor Visit", "1")).toBeUndefined();
  });

  it("generates unique readable codes", () => {
    expect(generateCode(items, "Dressing", "Other IPD Services")).toBe("IPD-DRESSING");
    expect(generateCode(items, "Doctor Visit", "Doctor / Consultation Charges")).toBe("IPD-DOCTOR-VISIT-02");
    expect(isCodeTaken(items, "ipd-doctor-visit")).toBe(true);
    expect(isCodeTaken(items, "IPD-DOCTOR-VISIT", "1")).toBe(false);
  });

  it("suggests billing units from name then category", () => {
    expect(suggestBillingUnit("Physiotherapy", "Other Charges")).toBe("PER_SESSION");
    expect(suggestBillingUnit("Nursing Care", "Nursing Charges")).toBe("PER_DAY");
    expect(suggestBillingUnit("Doctor Visit", "Other Charges")).toBe("PER_VISIT");
    expect(suggestBillingUnit("Dressing", "Ward / Bed Charges")).toBe("PER_SERVICE");
    expect(suggestBillingUnit("Blood Sugar", "Diagnostics / Laboratory")).toBe("PER_TEST");
  });

  it("searches active first, prefix before mid-word", () => {
    const r = searchMaster(items, "phys");
    expect(r[0].id).toBe("3");
    const r2 = searchMaster(items, "care");
    expect(r2.map((i) => i.id)).toEqual(["2"]);
    expect(searchMaster(items, "")).toEqual([]);
  });
});

import { validateBillingInput } from '../master';
describe('tariff validation',()=>{
 it('rejects non-finite and negative prices',()=>{expect(()=>validateBillingInput({...item(),defaultRate:NaN})).toThrow('finite');expect(()=>validateBillingInput({...item(),defaultRate:-1})).toThrow('nonnegative');});
 it('rejects tax outside 0–100',()=>{expect(()=>validateBillingInput({...item(),taxRate:101})).toThrow('0 and 100');expect(()=>validateBillingInput({...item(),taxRate:-1})).toThrow('0 and 100');});
 it('rejects reversed effective dates',()=>{expect(()=>validateBillingInput({...item(),effectiveFrom:'2026-11-15',effectiveTo:'2026-11-14'})).toThrow('End date');});
 it('does not allow daily automation on per-visit tariffs',()=>{expect(()=>validateBillingInput({...item(),autoDaily:true,billingUnit:'PER_VISIT'})).toThrow('PER_DAY');});
});
