import { describe, expect, it } from "vitest";
import { eur, eurCompact } from "../format";

describe("amounts in EUR", () => {
  it("puts the minus sign before the currency sign", () => {
    expect([eur(-443_398), eur(1234.5, 2), eur(0), eur(null)]).toEqual(["-€443,398", "€1,234.50", "€0", "—"]);
    expect([eurCompact(-443_398), eurCompact(-1_250_000), eurCompact(-900), eurCompact(2_150_000)]).toEqual(["-€443.4K", "-€1.25M", "-€900", "€2.15M"]);
  });

  it("shows a loss that rounds to nothing as €0", () => expect(eur(-0.2)).toBe("€0"));
});
