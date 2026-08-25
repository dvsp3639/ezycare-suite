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
