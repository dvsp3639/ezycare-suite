import { describe, expect, it } from "vitest";
import { csvCell, financialDate, financialPeriod, readAllPages, remainingBalance, serializeCsv, sumMoney } from "../reporting";

describe("financial acceptance arithmetic (not posting authorization)", () => {
  it("reports 600 due for a 1000 bill with 400 collected", () => expect(remainingBalance(1000, [400])).toBe(600));
  it("reports 6000 due for a 10000 bill with 4000 collected", () => expect(remainingBalance(10000, [4000])).toBe(6000));
  it("reports 4000 due after 2000 Cash, 3000 UPI and 1000 Card", () => expect(remainingBalance(10000, [2000, 3000, 1000])).toBe(4000));
  it("reports 5000 due from a 20000 live bill with 15000 collected", () => expect(remainingBalance(20000, [15000])).toBe(5000));
  it("refunds reverse collections rather than new charges", () => expect(remainingBalance(1000, [1000], [400])).toBe(400));
  it("sums currency in minor units", () => expect(sumMoney([0.1, 0.2, 0.01])).toBe(0.31));
  it("rejects invalid amounts", () => expect(() => sumMoney([NaN])).toThrow());
});

describe("Indian financial periods", () => {
  it("includes end-of-day fractions and excludes next-day midnight", () => {
    const range = financialPeriod("2026-11-14", "2026-11-14");
    expect(new Date(range.start).toISOString()).toBe("2026-11-13T18:30:00.000Z");
    expect(new Date(range.end).toISOString()).toBe("2026-11-14T18:30:00.000Z");
    expect(Date.parse("2026-11-14T18:29:59.999Z") < Date.parse(range.end)).toBe(true);
  });
  it("attributes timestamp after IST midnight to the next Indian day", () => expect(financialDate("2026-11-13T18:30:00Z")).toBe("2026-11-14"));
  it("preserves date-only source values", () => expect(financialDate("2026-11-14")).toBe("2026-11-14"));
  it("rejects reversed and invalid calendar ranges", () => {
    expect(() => financialPeriod("2026-11-15", "2026-11-14")).toThrow();
    expect(() => financialPeriod("2026-02-30", "2026-03-01")).toThrow();
  });
});

describe("CSV financial serialization", () => {
  it("doubles quotes and preserves commas and embedded newlines", () => expect(csvCell('Invoice "A",\nline 2')).toBe('"Invoice ""A"",\nline 2"'));
  it("neutralizes formula prefixes including leading whitespace", () => {
    for (const value of ["=SUM(1,2)", "+cmd", "-cmd", "@cmd", "  =cmd", "\tcmd"]) expect(csvCell(value)).toMatch(/^"'/);
  });
  it("preserves negative numeric refunds and paise as numbers", () => expect(csvCell(-400.25)).toBe("-400.25"));
  it("uses CRLF record separators", () => expect(serializeCsv([{ amount: 400.25 }, { amount: -10 }])).toBe('"amount"\r\n400.25\r\n-10'));
});

describe("complete report reads", () => {
  it("does not truncate beyond the old 1000-row cap", async () => {
    const input = Array.from({ length: 1201 }, (_, i) => i);
    const result = await readAllPages(async (start, end) => ({ data: input.slice(start, end + 1), error: null }));
    expect(result).toHaveLength(1201);
    expect(result[1200]).toBe(1200);
  });
  it("rejects an incomplete report after a failed later page", async () => {
    await expect(readAllPages(async start => start === 0
      ? { data: [1, 2], error: null }
      : { data: null, error: { message: "Permission denied" } }, 2)).rejects.toThrow("Permission denied");
  });
});