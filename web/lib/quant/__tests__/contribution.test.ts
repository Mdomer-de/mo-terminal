// Cross-check: risk contributions must reproduce engine/risk/contribution.py to 1e-6
// (tests/fixtures/crosscheck.json, written by the engine).

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Dataset, LookbackYears } from "../../types";
import { type HoldingContribution, type RiskContributions, riskContributions } from "../contribution";
import { buildRiskReport, type Weights } from "../report";

interface Reference {
  years: LookbackYears;
  weights: Weights;
  result: RiskContributions;
}
const file = path.resolve(__dirname, "../../../../tests/fixtures/crosscheck.json");
const { dataset, contributions } = JSON.parse(readFileSync(file, "utf-8")) as { dataset: Dataset; contributions: Reference[] };

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6 * Math.max(Math.abs(a), Math.abs(b)), 1e-9);
const total = (c: RiskContributions, key: Exclude<keyof HoldingContribution, "ticker">) => c.holdings.reduce((s, h) => s + h[key], 0);

describe("risk contributions match the engine", () => {
  it("covers three lookbacks, two weightings and two confidence levels", () => expect(contributions).toHaveLength(12));

  it.each(contributions.map((ref, i) => [`${ref.years}Y ${ref.result.confidence} #${i}`, ref] as const))("%s", (_, ref) => {
    const got = riskContributions(dataset, ref.years, ref.weights, ref.result.confidence);
    expect(got.tail_days).toBe(ref.result.tail_days);
    expect(close(got.var, ref.result.var), "var").toBe(true);
    expect(close(got.cvar, ref.result.cvar), "cvar").toBe(true);
    expect(got.holdings.map((h) => h.ticker)).toEqual(ref.result.holdings.map((h) => h.ticker));
    got.holdings.forEach((h, i) => {
      const { ticker, ...expected } = ref.result.holdings[i];
      for (const [key, value] of Object.entries(expected)) {
        expect(close(h[key as keyof typeof expected], value), `${ticker} ${key}`).toBe(true);
      }
    });
  });
});

describe("the parts add up to the numbers on the VAR tab", () => {
  const report = buildRiskReport(dataset, { lookbackYears: 3, betaMethod: "weekly", notionalEur: 1e6, riskFreeAnnual: 0 });

  it.each([0.95, 0.99])("at %d", (confidence) => {
    const c = riskContributions(dataset, 3, dataset.weights, confidence);
    const row = (method: string) => report.var_table.find((r) => r.method.startsWith(method) && r.confidence === confidence)!;
    expect(total(c, "risk_share")).toBeCloseTo(1, 12);
    expect(total(c, "var")).toBeCloseTo(row("Parametric").var_1d!, 12);
    expect(total(c, "tail_loss")).toBeCloseTo(row("Historical").cvar_1d!, 12);
  });

  it("weights need not add up to 1", () => {
    const doubled = Object.fromEntries(Object.entries(dataset.weights).map(([t, w]) => [t, 2 * w]));
    expect(riskContributions(dataset, 1, doubled, 0.95).var).toBeCloseTo(riskContributions(dataset, 1, dataset.weights, 0.95).var, 12);
  });
});
