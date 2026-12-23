import { describe, expect, it } from "vitest";
import type { Position } from "@/lib/quant/positions";
import { axisEur, earliestStart, groupAllocation, slices, sortPositions, validateWhatIf, type WhatIfForm, parseAmount } from "../portfolio";

const pos = (ticker: string, value: number, currency = "EUR", target = 0.1): Position => ({
  ticker,
  currency,
  shares: 1,
  cost_eur: value,
  price_eur: value,
  value_eur: value,
  weight: 0,
  target_weight: target,
  pnl_eur: 0,
  pnl_pct: value / 100 - 1,
  day_change_eur: 0,
  day_change_pct: 0,
});

const SEC = {
  A: { name: "Alpha", sector: "Tech", country: "Germany", asset_class: "Equity" },
  B: { name: "Beta", sector: "Tech", country: "United States", asset_class: "Equity" },
};

describe("allocation", () => {
  const book = [pos("A", 100), pos("B", 300, "USD"), pos("C", 100, "USD")];

  it("groups by classification, largest first, unknown tickers unclassified", () => {
    const sectors = groupAllocation(book, "sector", SEC);
    expect(sectors.map((g) => [g.key, g.value, g.tickers])).toEqual([
      ["Tech", 400, ["A", "B"]],
      ["Unclassified", 100, ["C"]],
    ]);
    expect(sectors[0].weight).toBeCloseTo(0.8, 12);
    expect(groupAllocation(book, "currency").map((g) => g.key)).toEqual(["USD", "EUR"]);
    // Ties sort by name, so the order is stable.
    expect(groupAllocation([pos("Z", 1), pos("Y", 1)], "holding").map((g) => g.key)).toEqual(["Y", "Z"]);
  });

  it("folds everything after five groups into Other", () => {
    const many = ["A", "B", "C", "D", "E", "F", "G"].map((t, i) => pos(t, 70 - i * 10));
    const s = slices(groupAllocation(many, "holding"));
    expect(s.map((g) => g.key)).toEqual(["A", "B", "C", "D", "E", "Other"]);
    expect(s[5].tickers).toEqual(["F", "G"]);
    expect(s[5].value).toBe(30);
    expect(slices(groupAllocation(many.slice(0, 5), "holding"))).toHaveLength(5);
  });
});

describe("holdings table sort", () => {
  const book = [pos("A", 100), pos("B", 300), pos("C", 200)];
  it("sorts numbers and text in either direction", () => {
    expect(sortPositions(book, { key: "value_eur", desc: true }).map((p) => p.ticker)).toEqual(["B", "C", "A"]);
    expect(sortPositions(book, { key: "ticker", desc: true }).map((p) => p.ticker)).toEqual(["C", "B", "A"]);
    expect(sortPositions(book, { key: "name", desc: false }, SEC).map((p) => p.ticker)).toEqual(["A", "B", "C"]);
  });
});

describe("what-if validation", () => {
  const ok: WhatIfForm = { start: "2020-01-01", end: "2026-11-30", lumpSum: "10000", monthly: "500" };
  const latest = "2026-11-30";
  it("accepts a valid plan, with either amount alone", () => {
    expect(validateWhatIf(ok, latest)).toBeNull();
    expect(validateWhatIf({ ...ok, monthly: "" }, latest)).toBeNull();
    expect(validateWhatIf({ ...ok, lumpSum: "0" }, latest)).toBeNull();
  });
  it.each([
    [{ start: "" }, /start date/],
    [{ end: "2026-12-01" }, /on or before 2026-11-30/],
    [{ start: "2026-11-30" }, /before the end date/],
    [{ start: "2016-11-29" }, /at most 10 years/],
    [{ lumpSum: "0", monthly: "0" }, /lump sum, a monthly amount, or both/],
    [{ lumpSum: "-5" }, /lump sum must be zero or a positive/],
    [{ monthly: "abc" }, /monthly amount must be zero or a positive/],
  ])("rejects %o", (change, message) => {
    expect(validateWhatIf({ ...ok, ...change }, latest)).toMatch(message);
  });
  it("ten years back from the end date", () => {
    expect(earliestStart("2026-11-30")).toBe("2016-11-30");
    expect(validateWhatIf({ ...ok, start: "2016-11-30" }, latest)).toBeNull();
  });
});

describe("axis labels", () => {
  it("drop trailing zeros", () => {
    expect([axisEur(2_400_000), axisEur(900_000), axisEur(45_500), axisEur(800), axisEur(-1_250_000)]).toEqual(["€2.4M", "€900K", "€45.5K", "€800", "€-1.25M"]);
  });
});

describe("amounts as people type them", () => {
  it("reads thousands and decimals in English and German style", () => {
    const read = ["10000", "10,000", "10.000", "1.250.000", "€ 500", "99.5", "99,50", " 1 000 ", "", "0"].map(parseAmount);
    expect(read).toEqual([10000, 10000, 10000, 1_250_000, 500, 99.5, 99.5, 1000, 0, 0]);
  });
  it("rejects what is not an amount", () => expect(["abc", "1.2.3", "10,00,0", "5e3"].map(parseAmount)).toEqual([NaN, NaN, NaN, NaN]));
  it("keeps a minus sign so that the form can explain it", () => expect(parseAmount("-50")).toBe(-50));
});
