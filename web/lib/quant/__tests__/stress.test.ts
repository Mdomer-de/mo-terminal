// Cross-check: replays weighted in the browser must reproduce engine/scenarios/replay.py
// outcome(), and custom shocks engine/scenarios/shock.py shock_portfolio(), to 1e-6
// (tests/fixtures/crosscheck.json, written by the engine).

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Dataset, RiskReport, Sensitivity, Shock, StressReplay, StressReplays, StressSensitivities } from "../../types";
import type { Weights } from "../report";
import { FACTORS, modelCheck, replayOutcome, shockOutcome, varAtWeights } from "../stress";

const FIXTURES = path.resolve(__dirname, "../../../../tests/fixtures");
const load = <T>(name: string): T => JSON.parse(readFileSync(path.join(FIXTURES, name), "utf-8")) as T;

interface Reference {
  weights: Weights;
  crisis: string;
  total_return: number;
  worst_return: number;
  worst_date: string;
  worst_day_return: number;
  worst_day_date: string;
  contributions: Record<string, number>;
}
interface ShockReference {
  shock: Shock;
  total_return: number;
  by_factor: Shock;
  returns: Record<string, number>;
}
const { dataset, stress, shocks } = load<{
  dataset: Dataset;
  stress: { replays: StressReplays; outcomes: Reference[] };
  shocks: { sensitivities: StressSensitivities; weights: Weights; results: ShockReference[] };
}>("crosscheck.json");
const golden = load<Record<string, Omit<RiskReport, "as_of">>>("regression_v01.json");

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6 * Math.max(Math.abs(a), Math.abs(b)), 1e-9);

describe("weighted replays match the engine", () => {
  it("covers three crises at target and at today's weights", () => expect(stress.outcomes).toHaveLength(6));

  it.each(stress.outcomes.map((ref, i) => [`${ref.crisis} #${i}`, ref] as const))("%s", (_, ref) => {
    const got = replayOutcome(stress.replays.replays.find((r) => r.id === ref.crisis)!, ref.weights)!;
    for (const k of ["total_return", "worst_return", "worst_day_return"] as const) expect(close(got[k], ref[k]), k).toBe(true);
    expect([got.worst_date, got.worst_day_date]).toEqual([ref.worst_date, ref.worst_day_date]);
    expect(got.holdings).toHaveLength(Object.keys(ref.contributions).length);
    for (const h of got.holdings) expect(close(h.contribution, ref.contributions[h.path.ticker]), h.path.ticker).toBe(true);
    expect(close(got.holdings.reduce((s, h) => s + h.contribution, 0), got.total_return)).toBe(true);
  });
});

describe("replayOutcome", () => {
  const holding = (ticker: string, growth: number[], estimated = false) =>
    ({ ticker, kind: estimated ? "estimated" : "actual", stand_in: null, beta: null, growth }) as const;
  const replay: StressReplay = {
    id: "x",
    name: "x",
    description: "",
    dates: ["2020-01-01", "2020-01-02", "2020-01-03"],
    holdings: [holding("A", [1, 0.5, 0.8]), holding("B", [1, 1, 1.2], true)],
    benchmark: null,
    issues: [],
  };

  it("hand-checked: 75% A, 25% B", () => {
    const o = replayOutcome(replay, { A: 3, B: 1 })!;
    expect(o.path.map((v) => +v.toFixed(10))).toEqual([1, 0.625, 0.9]);
    expect(o.total_return).toBeCloseTo(-0.1, 12);
    expect([o.worst_date, o.worst_day_date]).toEqual(["2020-01-02", "2020-01-02"]);
    expect(o.worst_return).toBeCloseTo(-0.375, 12);
    expect(o.holdings.map((h) => +h.contribution.toFixed(10))).toEqual([-0.15, 0.05]);
    expect([o.estimated_share, o.left_out_share]).toEqual([0.25, 0]);
  });

  it("scales up the rest when a holding cannot be replayed, and says how much is missing", () => {
    const o = replayOutcome(replay, { A: 0.6, C: 0.4 })!;
    expect(o.total_return).toBeCloseTo(-0.2, 12);
    expect(o.left_out_share).toBeCloseTo(0.4, 12);
    expect(replayOutcome(replay, { C: 1 })).toBeNull();
  });
});

describe("custom shocks match the engine", () => {
  it.each(shocks.results.map((ref) => [JSON.stringify(ref.shock), ref] as const))("%s", (_, ref) => {
    const got = shockOutcome(shocks.sensitivities.holdings, ref.shock, shocks.weights)!;
    expect(close(got.total_return, ref.total_return)).toBe(true);
    for (const f of FACTORS) expect(close(got.by_factor[f], ref.by_factor[f]), f).toBe(true);
    expect(got.holdings).toHaveLength(Object.keys(ref.returns).length);
    for (const h of got.holdings) expect(close(h.total_return, ref.returns[h.link.ticker]), h.link.ticker).toBe(true);
    expect(close(got.holdings.reduce((s, h) => s + h.contribution, 0), got.total_return)).toBe(true);
  });
});

describe("shockOutcome", () => {
  const link = (ticker: string, l: Partial<Sensitivity>): Sensitivity => ({ ticker, kind: "measured", stand_in: null, us: 0, europe: 0, rates: 0, dollar: 0, r_squared: 0.5, weeks: 156, ...l });
  const none: Shock = { us: 0, europe: 0, rates: 0, dollar: 0 };

  it("hand-checked: beta 1 falls with the market, the missing holding is reported", () => {
    const o = shockOutcome([link("A", { us: 1 }), link("B", { kind: "estimated", europe: 1 })], { ...none, us: -0.5 }, { A: 0.6, B: 0.2, C: 0.2 })!;
    expect(o.total_return).toBeCloseTo(-0.375, 12); // 75% of the rest falls by half
    expect(o.by_factor.us).toBeCloseTo(-0.375, 12);
    expect([o.estimated_share, o.left_out_share].map((v) => +v.toFixed(10))).toEqual([0.25, 0.2]);
    expect(shockOutcome([link("A", { us: 1 })], none, { C: 1 })).toBeNull();
  });
});

describe("modelCheck", () => {
  it("compares model and replay on the same holdings, for every crisis", () => {
    const rows = modelCheck(shocks.sensitivities, stress.replays, shocks.weights);
    expect(rows.map((r) => r.move.id)).toEqual(stress.replays.replays.map((r) => r.id));
    for (const r of rows) {
      const replay = stress.replays.replays.find((x) => x.id === r.move.id)!;
      expect(r.actual).toBe(replayOutcome(replay, shocks.weights)!.total_return);
      expect(Math.abs(r.model! - r.actual!)).toBeLessThan(0.1); // rough, but the right size
    }
    const without = { ...shocks.sensitivities, holdings: shocks.sensitivities.holdings.filter((h) => h.ticker !== "NVDA") };
    const others = Object.fromEntries(Object.entries(shocks.weights).filter(([t]) => t !== "NVDA"));
    expect(modelCheck(without, stress.replays, shocks.weights)).toEqual(modelCheck(without, stress.replays, others));
  });
});

describe("varAtWeights", () => {
  it("equals the risk report's VaR at the portfolio's own weights", () => {
    const report = Object.values(golden).find((r) => r.settings.beta_method === "weekly" && r.start === dataset.dates[dataset.dates.findIndex((d) => d >= dataset.windows.find((w) => w.years === 3)!.start) + 1]);
    expect(report).toBeDefined();
    expect(close(varAtWeights(dataset, 3, dataset.weights, 0.99), report!.kpis.var_99)).toBe(true);
  });
});
