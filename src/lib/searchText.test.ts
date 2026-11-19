import { describe, it, expect } from "vitest";
import { toSafeSearchTerm } from "./searchText";
describe("toSafeSearchTerm", () => {
  it("strips filter syntax that could add extra conditions", () => {
    expect(toSafeSearchTerm("a%,hospital_id.neq.x")).toBe("a hospital id neq x");
  });
  it("strips wildcards, brackets, quotes and colons", () => {
    expect(toSafeSearchTerm(`*(x)_"y':z\\`)).toBe("x y z");
  });
  it("keeps ordinary text", () => { expect(toSafeSearchTerm("  Ravi 98765 ")).toBe("Ravi 98765"); });
});
