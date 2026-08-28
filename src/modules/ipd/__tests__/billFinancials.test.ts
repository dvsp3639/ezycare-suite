import { describe, expect, it } from "vitest";
import { financialsFromBill } from "../dischargeSummary";
import type { IpdBillBundle, IpdBill, IpdBillItem } from "../billing";

const bill = (over: Partial<IpdBill> = {}): IpdBill => ({
  id: "b1",
  hospitalId: "h1",
  admissionId: "a1",
  billNo: "IPD-1",
  status: "DRAFT",
  grossTotal: 0,
  discountType: null,
  discountValue: 0,
  discountAmount: 0,
  discountReason: null,
  discountByName: null,
  discountApprovedBy: null,
  discountAt: null,
  taxRate: 0,
  taxAmount: 0,
  netTotal: 0,
  advanceTotal: 0,
  paidTotal: 0,
  balanceDue: 0,
  refundDue: 0,
  finalizedAt: null,
  finalizedByName: null,
  lastSyncedAt: null,
  cancelledAt: null,
  cancelReason: null,
  createdByName: null,
  createdAt: "2026-01-01T00:00:00Z",
  ...over,
});

const item = (over: Partial<IpdBillItem> = {}): IpdBillItem => ({
  id: Math.random().toString(36).slice(2),
  admissionId: "a1",
  patientId: "p1",
  category: "Medicines",
  description: "Paracetamol",
  sourceModule: "Pharmacy",
  sourceRefTable: null,
  sourceRefId: null,
  quantity: 1,
  unitPrice: 100,
  discount: 0,
  taxRate: 0,
  taxAmount: 0,
  total: 100,
  isCustom: false,
  note: null,
  occurredAt: "2026-01-01T00:00:00Z",
  cancelledAt: null,
  createdByName: null,
  ...over,
});

const bundle = (b: IpdBill, items: IpdBillItem[] = []): IpdBillBundle => ({
  bill: b,
  items,
  payments: [],
  audit: [],
});

describe("financialsFromBill", () => {
  it("A. single category charge", () => {
    const f = financialsFromBill(bundle(bill({ grossTotal: 100, netTotal: 100, balanceDue: 100 }), [item()]));
    expect(f.lines).toHaveLength(1);
    expect(f.lines[0]).toMatchObject({ label: "Medicines", amount: 100, count: 1 });
    expect(f.gross).toBe(100);
    expect(f.status).toBe("DUE");
  });

  it("B. groups multiple categories and counts items", () => {
    const f = financialsFromBill(
      bundle(bill({ grossTotal: 1300, netTotal: 1300, balanceDue: 1300 }), [
        item({ total: 100 }),
        item({ total: 200 }),
        item({ category: "Ward / Bed Charges", total: 1000 }),
      ]),
    );
    expect(f.lines.find((l) => l.label === "Medicines")).toMatchObject({ amount: 300, count: 2 });
    expect(f.lines.find((l) => l.label === "Ward / Bed Charges")).toMatchObject({ amount: 1000, count: 1 });
    expect(f.gross).toBe(1300);
  });

  it("C. excludes cancelled items from the category lines", () => {
    const f = financialsFromBill(
      bundle(bill({ grossTotal: 100, netTotal: 100, balanceDue: 100 }), [
        item({ total: 100 }),
        item({ total: 500, cancelledAt: "2026-01-02T00:00:00Z" }),
      ]),
    );
    expect(f.lines).toHaveLength(1);
    expect(f.lines[0].amount).toBe(100);
  });

  it("D. partial payment (advance + payment) reports PARTIALLY PAID", () => {
    const f = financialsFromBill(
      bundle(bill({ grossTotal: 1000, netTotal: 1000, advanceTotal: 200, paidTotal: 300, balanceDue: 500 }), [item({ total: 1000 })]),
    );
    expect(f.amountPaid).toBe(500);
    expect(f.balance).toBe(500);
    expect(f.status).toBe("PARTIALLY PAID");
  });

  it("E. fully paid bill reports PAID with zero balance", () => {
    const f = financialsFromBill(
      bundle(bill({ grossTotal: 1000, netTotal: 1000, paidTotal: 1000, balanceDue: 0 }), [item({ total: 1000 })]),
    );
    expect(f.balance).toBe(0);
    expect(f.status).toBe("PAID");
  });

  it("F. honours discount and tax from the authoritative bill", () => {
    const f = financialsFromBill(
      bundle(bill({ grossTotal: 1000, discountAmount: 100, taxRate: 5, taxAmount: 45, netTotal: 945, balanceDue: 945 }), [item({ total: 1000 })]),
    );
    expect(f.discount).toBe(100);
    expect(f.netPayable).toBe(945);
    expect(f.balance).toBe(945);
  });

  it("G. never reports a negative balance on overpayment", () => {
    const f = financialsFromBill(
      bundle(bill({ grossTotal: 500, netTotal: 500, paidTotal: 800, balanceDue: 0, refundDue: 300 }), [item({ total: 500 })]),
    );
    expect(f.balance).toBe(0);
    expect(f.status).toBe("PAID");
  });

  it("H. empty bill yields zeroed totals and no lines", () => {
    const f = financialsFromBill(bundle(bill()));
    expect(f.lines).toHaveLength(0);
    expect(f.gross).toBe(0);
    expect(f.netPayable).toBe(0);
    expect(f.status).toBe("DUE");
  });

  it("I. is idempotent — same bundle always maps to the same totals", () => {
    const b = bundle(bill({ grossTotal: 300, netTotal: 300, balanceDue: 300 }), [item({ total: 300 })]);
    expect(financialsFromBill(b)).toEqual(financialsFromBill(b));
  });

  it("J. falls back to item sum when gross is not yet recalculated", () => {
    const f = financialsFromBill(bundle(bill(), [item({ total: 250 })]));
    expect(f.gross).toBe(250);
    expect(f.netPayable).toBe(250);
  });

  it("K. reports advance and payments separately and carries the bill number", () => {
    const f = financialsFromBill(
      bundle(
        bill({ billNo: "IPD-42", grossTotal: 62094.4, discountAmount: 1000, netTotal: 61094.4, advanceTotal: 20000, paidTotal: 0, balanceDue: 41094.4 }),
        [item({ total: 62094.4 })],
      ),
    );
    expect(f.advance).toBe(20000);
    expect(f.payments).toBe(0);
    expect(f.amountPaid).toBe(20000);
    expect(f.balance).toBeCloseTo(41094.4, 2);
    expect(f.billNo).toBe("IPD-42");
    expect(f.isEstimate).toBe(false);
  });

});
