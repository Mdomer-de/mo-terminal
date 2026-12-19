// Cross-check: browser buy-and-hold positions must reproduce engine/portfolio/positions.py
// (tests/fixtures/crosscheck.json, written by the engine) to 1e-6.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Dataset } from "../../types";
import { annualise, buildPositions, daysBetween } from "../positions";

const FIXTURES = path.resolve(__dirname, "../../../../tests/fixtures");
const { dataset, positions: ref } = JSON.parse(readFileSync(path.join(FIXTURES, "crosscheck.json"), "utf-8")) as {
  dataset: Dataset;
  positions: Record<string, unknown> & { positions: Record<string, unknown>[]; history_last: number; history_min: number };
};

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6 * Math.max(Math.abs(a), Math.abs(b)), 1e-9);

describe("buy-and-hold positions match the engine", () => {
  const p = buildPositions(dataset, ref.invested_eur as number);

  it("portfolio totals", () => {
    for (const k of ["invested_eur", "value_eur", "pnl_eur", "pnl_pct", "day_change_eur", "day_change_pct", "cagr"] as const)
      expect(close(p[k], ref[k] as number), k).toBe(true);
    expect([p.inception, p.as_of, p.best, p.worst]).toEqual([ref.inception, ref.as_of, ref.best, ref.worst]);
    expect(close(p.history[p.history.length - 1], ref.history_last)).toBe(true);
    expect(close(Math.min(...p.history), ref.history_min)).toBe(true);
  });

  it("every position, every field", () => {
    expect(p.positions.length).toBe(ref.positions.length);
    ref.positions.forEach((r, i) => {
      for (const [k, v] of Object.entries(r)) {
        const got = p.positions[i][k as keyof (typeof p.positions)[number]];
        if (typeof v === "number") expect(close(got as number, v), `${r.ticker}.${k}`).toBe(true);
        else expect(got, `${r.ticker}.${k}`).toBe(v);
      }
    });
  });

  it("drifted weights sum to one", () => {
    expect(p.positions.reduce((s, x) => s + x.weight, 0)).toBeCloseTo(1, 12);
  });
});

describe("hand-checked cases", () => {
  it("annualises over actual days / 365", () => {
    expect(daysBetween("2024-01-01", "2025-01-01")).toBe(366);
    expect(annualise(1.05, 366)).toBeCloseTo(1.05 ** (365 / 366) - 1, 14);
    expect(annualise(2, 0)).toBe(0);
  });

  it("two holdings, bought once and left to drift", () => {
    const ds = {
      tickers: ["A", "B"],
      weights: { A: 1, B: 1 },
      currencies: { A: "USD" },
      dates: ["2024-01-01", "2024-07-01", "2025-01-01"],
      prices: { A: [10, 11, 12], B: [20, 20, 18] },
    } as unknown as Dataset;
    const p = buildPositions(ds, 1000);
    expect(p.positions.map((x) => x.shares)).toEqual([50, 25]);
    expect(p.value_eur).toBeCloseTo(1050, 10);
    expect(p.positions[0].weight).toBeCloseTo(600 / 1050, 12);
    expect([p.best, p.worst]).toEqual(["A", "B"]);
    expect(p.positions[1].currency).toBe("EUR");
    expect(() => buildPositions(ds, 0)).toThrow(/positive/);
  });
});
