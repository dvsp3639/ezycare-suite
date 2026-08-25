import { describe, expect, it } from "vitest";
import type { ChargeSnapshot } from "../billing";

const sourceKey = (billId: string, charge: ChargeSnapshot) =>
  [billId, charge.source_module, charge.source_ref_table, charge.source_ref_id].join(":");

const charge = (over: Partial<ChargeSnapshot> = {}): ChargeSnapshot => ({
  category: "Diagnostics / Laboratory",
  description: "CBC",
  source_module: "Diagnostics",
  source_ref_table: "lab_orders",
  source_ref_id: "lab-1",
  quantity: 1,
  unit_price: 500,
  total: 500,
  ...over,
});

describe("IPD charge source identity", () => {
  it("is stable when descriptive or financial snapshot values change", () => {
    expect(sourceKey("bill-1", charge())).toBe(
      sourceKey("bill-1", charge({ description: "Complete Blood Count", total: 600 })),
    );
  });

  it("keeps genuinely different source transactions separate", () => {
    expect(sourceKey("bill-1", charge({ source_ref_id: "lab-1" }))).not.toBe(
      sourceKey("bill-1", charge({ source_ref_id: "lab-2" })),
    );
  });

  it("keeps identical transaction IDs from different modules separate", () => {
    expect(sourceKey("bill-1", charge())).not.toBe(
      sourceKey("bill-1", charge({ source_module: "IPD", source_ref_table: "diagnostic_entries" })),
    );
  });

  it("scopes the same source transaction to its admission bill", () => {
    expect(sourceKey("bill-1", charge())).not.toBe(sourceKey("bill-2", charge()));
  });
});