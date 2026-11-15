import { describe, expect, it } from "vitest";
import { advanceSchedule, leaveDays, normalizeEmployeeId, staffCacheScope, validStaffDate } from "../validation";

describe("staff input safeguards and non-posting advance preview", () => {
  it("normalizes employee identity without merging any records", () => {
    expect(normalizeEmployeeId(" emp-001 ")).toBe("EMP-001");
    expect(() => normalizeEmployeeId("  ")).toThrow();
  });
  it("rejects impossible calendar dates", () => {
    expect(validStaffDate("2026-02-30")).toBe(false);
    expect(validStaffDate("2028-02-29")).toBe(true);
  });
  it("rejects reversed leave dates instead of coercing to one day", () => {
    expect(() => leaveDays("2026-11-16", "2026-11-15")).toThrow();
  });
  it("counts an inclusive date range independently of device timezone", () => {
    expect(leaveDays("2026-11-15", "2026-11-17")).toBe(3);
  });
  it("previews the required 100 rupee recovery without overrecovery", () => {
    expect(advanceSchedule(100, 3)).toEqual([34, 33, 33]);
    expect(advanceSchedule(100, 3).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("retains residual paise in the final installment", () => {
    expect(advanceSchedule(100.01, 3)).toEqual([34, 33, 33.01]);
  });
  it("rejects nonpositive repayment terms", () => {
    expect(() => advanceSchedule(100, 0)).toThrow();
    expect(() => advanceSchedule(100, 1.5)).toThrow();
  });
  it("rejects negative or nonfinite advance values", () => {
    expect(() => advanceSchedule(-100, 3)).toThrow();
    expect(() => advanceSchedule(Infinity, 3)).toThrow();
  });
  it("isolates users and hospital membership changes in cache identity", () => {
    expect(staffCacheScope("a", ["h1"])).not.toEqual(staffCacheScope("b", ["h1"]));
    expect(staffCacheScope("a", ["h1"])).not.toEqual(staffCacheScope("a", ["h2"]));
    expect(staffCacheScope("a", ["h2", "h1", "h1"])).toEqual({ userId: "a", hospitals: ["h1", "h2"] });
  });
});