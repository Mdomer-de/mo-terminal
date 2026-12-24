// Cross-check: the split by market driver must reproduce engine/factors/decomposition.py to 1e-6
// (tests/fixtures/crosscheck.json, written by the engine on generated factor data).

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { FactorModel } from "../../types";
import { splitByDriver, type DriverSplit } from "../drivers";
import type { Weights } from "../report";

const read = (file: string) => JSON.parse(readFileSync(path.resolve(__dirname, "../../../..", file), "utf-8"));
const { model, splits } = read("tests/fixtures/crosscheck.json").factors as { model: FactorModel; splits: { weights: Weights; result: DriverSplit }[] };
const published = read("web/public/data/snapshot.fallback.json").factors as FactorModel;

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6 * Math.max(Math.abs(a), Math.abs(b)), 1e-8);
const sum = (parts: Record<string, number>) => Object.values(parts).reduce((a, b) => a + b, 0);

describe("the split by driver matches the engine", () => {
  it("covers target weights, drifted weights and one holding", () => expect(splits.map((s) => Object.keys(s.weights).length)).toEqual([12, 12, 1]));

  it.each(splits.map((s, i) => [i, s] as const))("#%i", (_, { weights, result }) => {
    const got = splitByDriver(model, weights)!;
    for (const key of ["own_risk", "cash", "unexplained", "margin", "total_return"] as const) expect(close(got[key], result[key]), key).toBe(true);
    for (const driver of model.drivers) {
      expect(close(got.risk[driver], result.risk[driver]), `risk ${driver}`).toBe(true);
      expect(close(got.returns[driver], result.returns[driver]), `return ${driver}`).toBe(true);
    }
  });
});

describe("the parts add up", () => {
  it("risk to 100%, return to the total", () => {
    const s = splitByDriver(published, { "SAP.DE": 2, AGG: 1 })!;
    expect(sum(s.risk) + s.own_risk).toBeCloseTo(1, 12);
    expect(s.cash + sum(s.returns) + s.unexplained).toBeCloseTo(s.total_return, 12);
  });

  it("one holding alone: the drivers explain its R²", () => {
    for (const h of published.holdings) expect(1 - splitByDriver(published, { [h.ticker]: 1 })!.own_risk).toBeCloseTo(h.r_squared, 6);
  });
});

describe("published results agree with common knowledge", () => {
  const link = (ticker: string, driver: FactorModel["drivers"][number]) => published.holdings.find((h) => h.ticker === ticker)!.links[published.drivers.indexOf(driver)];
  it("a US index fund follows the US market and the dollar one to one", () => {
    expect(link("SPY", "market")).toBeCloseTo(1, 1);
    expect(link("SPY", "dollar")).toBeCloseTo(1, 1);
  });
  it("a bank leans to value, a chip maker to growth, bonds fall when rates rise", () => {
    expect(link("JPM", "value")).toBeGreaterThan(0.5);
    expect(link("NVDA", "value")).toBeLessThan(-0.5);
    expect(link("AGG", "rates")).toBeLessThan(-0.04);
  });
});

it("nothing to split gives null", () => {
  expect(splitByDriver(model, {})).toBeNull();
  expect(splitByDriver(model, { "OTHER.DE": 1 })).toBeNull();
  expect(splitByDriver({ ...model, return_cov: model.return_cov.map((row) => row.map(() => 0)) }, { MSFT: 1 })).toBeNull();
});
