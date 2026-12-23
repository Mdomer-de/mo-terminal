// Cross-check: the browser's savings plan must reproduce engine/portfolio/whatif.py
// (tests/fixtures/crosscheck.json, written by the engine) to 1e-6.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Dataset, WhatIf } from "../../types";
import { covers, simulate, xirr, type Plan } from "../whatif";

type Path = Omit<WhatIf["portfolio"], "values"> & { history_sum: number };
type Reference = Pick<WhatIf, "start" | "end" | "instalments" | "contributed_eur" | "contributions"> & {
  plan: Plan;
  portfolio: Path;
  benchmark_outcome: Path;
};

const FIXTURES = path.resolve(__dirname, "../../../../tests/fixtures");
const { dataset, whatif } = JSON.parse(readFileSync(path.join(FIXTURES, "crosscheck.json"), "utf-8")) as { dataset: Dataset; whatif: Reference[] };

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6 * Math.max(Math.abs(a), Math.abs(b)), 1e-9);

function same(actual: object, expected: object, at: string) {
  for (const [k, v] of Object.entries(expected)) {
    const got = actual[k as keyof typeof actual] as unknown;
    if (typeof v === "number") expect(close(got as number, v), `${at}.${k}: ${got} vs ${v}`).toBe(true);
    else expect(got, `${at}.${k}`).toBe(v);
  }
}

describe("savings plans match the engine", () => {
  it("has plans to compare", () => expect(whatif).toHaveLength(4));
  for (const { plan, portfolio, benchmark_outcome, contributions, ...totals } of whatif) {
    const name = `€${plan.lump_sum_eur} + €${plan.monthly_eur} a month, ${plan.start} to ${plan.end}`;
    it(name, () => {
      const r = simulate(dataset, plan);
      same(r, totals, "totals");
      for (const [got, { history_sum, ...ref }] of [[r.portfolio, portfolio], [r.benchmark_outcome, benchmark_outcome]] as const) {
        same(got, ref, "path");
        expect(close(got.values.reduce((s, v) => s + v, 0), history_sum)).toBe(true);
      }
      contributions.forEach((c, i) => same(r.contributions[i], c, c.ticker));
      expect(r.dates).toHaveLength(r.contributed.length);
      expect(r.contributed.at(-1)).toBeCloseTo(totals.contributed_eur, 6);
    });
  }
});

/** One holding, one benchmark, month ends that can be checked by hand. */
const tiny = {
  tickers: ["A"],
  weights: { A: 1 },
  benchmark: "B",
  dates: ["2024-01-02", "2024-01-31", "2024-02-01", "2024-02-29"],
  prices: { A: [10, 5, 5, 10], B: [1, 1, 1, 1] },
  windows: [],
} as unknown as Dataset;

describe("hand-checked cases", () => {
  it("buys on the first trading day of each month", () => {
    const r = simulate(tiny, { start: "2024-01-01", end: "2024-02-29", lump_sum_eur: 0, monthly_eur: 100 });
    expect(r.contributed).toEqual([100, 100, 200, 200]);
    // 10 shares at 10, then 20 shares at 5: 30 shares worth 10 each.
    expect(r.portfolio.values).toEqual([100, 50, 150, 300]);
    expect(r.contributions).toEqual([{ ticker: "A", invested_eur: 200, value_eur: 300, profit_eur: 100 }]);
    // The price halved in January, and the February payment does not hide it.
    expect([r.portfolio.worst_month, r.portfolio.worst_month_label, r.portfolio.max_drawdown]).toEqual([-0.5, "2024-01", -0.5]);
    expect(r.portfolio.time_weighted_return).toBeCloseTo(0, 12);
    expect(r.benchmark_outcome.profit_eur).toBe(0);
  });

  it("matches the published spreadsheet XIRR example (37.34%)", () => {
    const flows: [string, number][] = [["2008-01-01", -10000], ["2008-03-01", 2750], ["2008-10-30", 4250], ["2009-02-15", 3250], ["2009-04-01", 2750]];
    expect(xirr(flows)).toBeCloseTo(0.373362535, 7);
  });

  it("a plan that loses almost everything still has a rate", () => {
    expect(xirr([["2023-01-01", -100], ["2024-01-01", 1]])).toBeCloseTo(-0.99, 10);
  });

  it("refuses a period that is too short", () => {
    expect(() => simulate(tiny, { start: "2024-01-31", end: "2024-02-05", lump_sum_eur: 1, monthly_eur: 0 })).toThrow(/at least one month/);
    expect(() => simulate(tiny, { start: "2025-01-01", end: "2025-02-05", lump_sum_eur: 1, monthly_eur: 0 })).toThrow(/Not enough price history/);
  });

  it("knows which periods the loaded prices cover", () => {
    expect(covers(tiny, "2024-01-02", "2024-02-29")).toBe(true);
    expect(covers(tiny, "2024-01-01", "2024-02-29")).toBe(false); // earlier prices may exist on the engine
    expect(covers(tiny, "2024-01-02", "2024-03-01")).toBe(false);
  });
});
