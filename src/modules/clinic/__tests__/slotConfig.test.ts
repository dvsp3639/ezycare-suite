import { describe, expect, it } from "vitest";
import { generateSlotsFromRanges, validateSlotRanges } from "../slotConfig";
import { istDateStr, istTimeStr } from "@/lib/datetime";
describe("Doctor Slots configuration", () => {
  it("generates the existing 30-minute booking windows with exclusive end time", () => {
    expect(generateSlotsFromRanges([{ from: "9:00 AM", to: "10:00 AM", tokensPerSlot: 5 }]).map(s => s.time)).toEqual(["9:00 AM", "9:30 AM"]);
  });
  it("preserves separate morning and evening sessions", () => {
    expect(generateSlotsFromRanges([{ from: "9:00 AM", to: "10:00 AM", tokensPerSlot: 5 }, { from: "4:00 PM", to: "5:00 PM", tokensPerSlot: 3 }]).map(s => [s.time, s.maxPatients])).toEqual([["9:00 AM", 5], ["9:30 AM", 5], ["4:00 PM", 3], ["4:30 PM", 3]]);
  });
  it("rejects overlapping sessions instead of silently choosing one token capacity", () => {
    expect(validateSlotRanges([{ from: "9:00 AM", to: "11:00 AM", tokensPerSlot: 5 }, { from: "10:00 AM", to: "12:00 PM", tokensPerSlot: 2 }])).toMatch(/overlap/i);
  });
  it("rejects fractional token limits", () => {
    expect(validateSlotRanges([{ from: "9:00 AM", to: "10:00 AM", tokensPerSlot: 1.5 }])).toMatch(/whole number/i);
  });
  it("uses India's date across UTC midnight boundaries", () => {
    expect(istDateStr("2026-11-12T20:00:00Z")).toBe("2026-11-13");
    expect(istTimeStr("2026-11-12T20:00:00Z")).toBe("01:30");
  });
  it("rejects overnight sessions overlapping an early morning session", () => {
    expect(validateSlotRanges([{ from: "10:00 PM", to: "2:00 AM", tokensPerSlot: 5 }, { from: "1:00 AM", to: "3:00 AM", tokensPerSlot: 5 }])).toMatch(/overlap/i);
  });
});