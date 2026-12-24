// Cross-check: the browser risk maths must reproduce the Python engine to 1e-6.
// Inputs come from tests/fixtures/crosscheck.json and the expected reports from
// tests/fixtures/regression_v01.json (both written by the engine; pytest keeps them current).

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { BetaMethod, Dataset, LookbackYears, MonteCarlo, RiskReport } from "../../types";
import { averageEstr, buildRiskReport } from "../report";
import { histogram } from "../risk";
import { binomCdf, chi2Sf1, excessKurtosis, normCdf, normPpf, quantile, skewness, std } from "../stats";

const FIXTURES = path.resolve(__dirname, "../../../../tests/fixtures");
const load = <T>(name: string): T => JSON.parse(readFileSync(path.join(FIXTURES, name), "utf-8")) as T;

interface Primitives {
  norm_ppf: [number, number][];
  norm_cdf: [number, number][];
  chi2_sf1: [number, number][];
  binom_cdf: [number, number, number, number][];
  sample: number[];
  quantile: [number, number][];
  std: number;
  skewness: number;
  excess_kurtosis: number;
  histogram: { edges: number[]; counts: number[]; normal_density: number[] };
}

const { dataset, primitives: P, risk_free: riskFree } = load<{
  dataset: Dataset;
  primitives: Primitives;
  risk_free: Record<string, { average: number; sharpe: number; sortino: number }>;
}>("crosscheck.json");
const golden = load<Record<string, Omit<RiskReport, "as_of">>>("regression_v01.json");

/** Documented tolerance: relative 1e-6, with an absolute floor for values near zero. */
export const REL_TOL = 1e-6;
export const ABS_TOL = 1e-9;

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(REL_TOL * Math.max(Math.abs(a), Math.abs(b)), ABS_TOL);

/** Every value in `expected` must be present and equal (numbers within tolerance) in `actual`. */
function mismatches(expected: unknown, actual: unknown, at: string, out: string[] = []): string[] {
  if (out.length > 20) return out;
  const act = typeof actual === "number" && !Number.isFinite(actual) ? null : actual;
  if (expected === null || typeof expected !== "object") {
    if (typeof expected === "number" && typeof act === "number") {
      if (!close(expected, act)) out.push(`${at}: expected ${expected}, got ${act}`);
    } else if (expected !== act) out.push(`${at}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(act)}`);
    return out;
  }
  if (act === null || typeof act !== "object") {
    out.push(`${at}: expected an object/array, got ${JSON.stringify(act)}`);
    return out;
  }
  if (Array.isArray(expected) && (!Array.isArray(act) || act.length !== expected.length)) {
    out.push(`${at}: length ${expected.length} vs ${Array.isArray(act) ? act.length : "n/a"}`);
    return out;
  }
  for (const [k, v] of Object.entries(expected)) mismatches(v, (act as Record<string, unknown>)[k], `${at}.${k}`, out);
  return out;
}

function monteCarloFrom(report: Omit<RiskReport, "as_of">, years: LookbackYears): MonteCarlo {
  const rows = report.var_table.filter((r) => r.method.startsWith("Monte Carlo"));
  return {
    lookback_years: years,
    simulations: report.settings.mc_simulations,
    distribution: "t",
    dof: report.settings.mc_dof,
    estimates: rows.map((r) => ({ confidence: r.confidence, var_1d: r.var_1d!, cvar_1d: r.cvar_1d! })),
  };
}

describe("statistical primitives match numpy/scipy", () => {
  it("normal quantile", () => P.norm_ppf.forEach(([p, v]) => expect(close(normPpf(p), v), `ppf(${p})`).toBe(true)));
  it("normal CDF", () => P.norm_cdf.forEach(([x, v]) => expect(Math.abs(normCdf(x) - v)).toBeLessThan(1e-14)));
  it("chi-square tail (1 df)", () => P.chi2_sf1.forEach(([x, v]) => expect(close(chi2Sf1(x), v), `sf(${x})`).toBe(true)));
  it("binomial CDF", () => P.binom_cdf.forEach(([k, n, p, v]) => expect(close(binomCdf(k, n, p), v), `${k},${n},${p}`).toBe(true)));
  it("quantiles (linear interpolation)", () =>
    P.quantile.forEach(([q, v]) => expect(close(quantile(P.sample, q), v), `q=${q}`).toBe(true)));
  it("moments", () => {
    expect(close(std(P.sample), P.std)).toBe(true);
    expect(close(skewness(P.sample), P.skewness)).toBe(true);
    expect(close(excessKurtosis(P.sample), P.excess_kurtosis)).toBe(true);
  });
  it("histogram", () => expect(mismatches(P.histogram, histogram(P.sample), "histogram")).toEqual([]));
});

describe("browser risk report equals the engine report", () => {
  for (const [key, expected] of Object.entries(golden)) {
    const [years, method] = key.split("Y-") as [string, BetaMethod];
    it(key, () => {
      const lookbackYears = Number(years) as LookbackYears;
      const actual = buildRiskReport(
        dataset,
        { lookbackYears, betaMethod: method, notionalEur: expected.settings.notional_eur, riskFreeAnnual: expected.settings.risk_free_annual },
        monteCarloFrom(expected, lookbackYears),
      );
      // The data-quality notes are text from the engine, reworded in v0.2.7 (tests/engine/test_gaps.py).
      expect(mismatches({ ...expected, issues: [] }, { ...actual, issues: [] }, key)).toEqual([]);
      expect(actual.holdings.every((h) => h.last_move?.sessions === 1)).toBe(true);
    });
  }
});

describe("€STR as the risk-free rate equals the engine", () => {
  const settings = { betaMethod: "weekly", notionalEur: 1e6 } as const;
  for (const [key, ref] of Object.entries(riskFree)) {
    const lookbackYears = Number(key) as LookbackYears;
    it(`${key}Y average, Sharpe and Sortino`, () => {
      const r = buildRiskReport(dataset, { ...settings, lookbackYears, riskFreeAnnual: null });
      const actual = { average: r.settings.risk_free_annual, sharpe: r.kpis.sharpe, sortino: r.kpis.sortino };
      expect(mismatches(ref, actual, key)).toEqual([]);
      expect(r.settings.risk_free_source).toBe("estr");
    });
  }
  it("a manual rate wins; without rates the report falls back to 0% and says so", () => {
    const manual = buildRiskReport(dataset, { ...settings, lookbackYears: 3, riskFreeAnnual: 0.01 });
    expect(manual.settings).toMatchObject({ risk_free_annual: 0.01, risk_free_source: "manual" });
    const old = { ...dataset, risk_free: undefined }; // a snapshot built before v0.2.6
    expect(averageEstr(old, 3)).toBeNull();
    const report = buildRiskReport(old, { ...settings, lookbackYears: 3, riskFreeAnnual: null });
    expect(report.settings).toMatchObject({ risk_free_annual: 0, risk_free_source: "missing" });
  });
});

describe("a day still in progress", () => {
  const settings = { betaMethod: "weekly", notionalEur: 1e6, lookbackYears: 3, riskFreeAnnual: null } as const;
  const jump = { ...dataset, prices: { ...dataset.prices, "SAP.DE": dataset.prices["SAP.DE"].with(-1, 1) } };
  const end = dataset.dates.at(-2)!;

  it("counts in the latest price, but in no risk figure", () => {
    const calm = buildRiskReport({ ...dataset, risk_end: end }, settings);
    const wild = buildRiskReport({ ...jump, risk_end: end }, settings);
    expect(wild.kpis).toEqual(calm.kpis);
    expect(wild.backtests).toEqual(calm.backtests);
    expect(wild.settings.risk_free_annual).toBe(calm.settings.risk_free_annual);
    expect(wild.end).toBe(end);
    expect(wild.observations).toBe(buildRiskReport(dataset, settings).observations - 1);
    const sap = wild.holdings.find((h) => h.ticker === "SAP.DE")!;
    expect(sap.last_price_eur).toBe(1);
    expect(sap.day_change).toBeCloseTo(1 / dataset.prices["SAP.DE"].at(-2)! - 1, 12);
  });

  it("counts everywhere once it is complete", () => {
    expect(buildRiskReport(jump, settings).kpis.var_99).not.toBe(buildRiskReport(dataset, settings).kpis.var_99);
    expect(buildRiskReport({ ...dataset, risk_end: undefined }, settings)).toEqual(buildRiskReport(dataset, settings)); // before v0.4.4
  });
});
