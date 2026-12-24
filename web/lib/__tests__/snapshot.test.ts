import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { trackEngineRequest } from "../engine";
import { buildRiskReport } from "../quant/report";
import { isDemoPortfolio, isStale, savedDataset } from "../snapshot";
import type { Dataset, Snapshot } from "../types";

const fallback = JSON.parse(
  readFileSync(path.join(__dirname, "../../public/data/snapshot.fallback.json"), "utf8"),
) as Snapshot;

describe("snapshot", () => {
  it("recognises the demo portfolio, in any weight scale", () => {
    const { holdings, benchmark } = fallback.demo;
    expect(isDemoPortfolio(fallback, holdings, benchmark)).toBe(true);
    expect(isDemoPortfolio(fallback, holdings.map((h) => ({ ...h, weight: h.weight * 100 })), benchmark.toLowerCase())).toBe(true);
    expect(isDemoPortfolio(fallback, holdings.slice(1), benchmark)).toBe(false);
    expect(isDemoPortfolio(fallback, holdings, "^GSPC")).toBe(false);
    const tilted = holdings.map((h, i) => ({ ...h, weight: h.weight + (i === 0 ? 0.01 : 0) }));
    expect(isDemoPortfolio(fallback, tilted, benchmark)).toBe(false);
  });

  it("treats the committed fallback as stale and a recent nightly snapshot as fresh", () => {
    expect(isStale(fallback, new Date("2026-12-01T08:00:00Z"))).toBe(true);
    const nightly: Snapshot = { ...fallback, kind: "nightly" };
    expect(isStale(nightly, new Date("2026-12-03T08:00:00Z"))).toBe(false);
    expect(isStale(nightly, new Date("2026-12-06T08:00:00Z"))).toBe(true);
  });

  it("carries Monte Carlo for every lookback and holidays for both exchanges", () => {
    expect(fallback.monte_carlo.map((m) => m.lookback_years)).toEqual([1, 3, 5]);
    expect(Object.keys(fallback.holidays).sort()).toEqual(["NYSE", "XETRA"]);
  });
});

// The engine's own datasets for the same holdings (tests/engine/crosscheck.py).
const { dataset, cutouts } = JSON.parse(
  readFileSync(path.join(__dirname, "../../../tests/fixtures/crosscheck.json"), "utf8"),
) as {
  dataset: Dataset;
  cutouts: {
    weights: Record<string, number>;
    benchmark: string;
    left_out: string[];
    starts: Record<string, string>;
    holding_start: string;
    kpis: Record<string, number>;
  }[];
};

describe("datasets cut out of the saved prices", () => {
  const saved: Snapshot = { ...fallback, dataset };
  const list = (weights: Record<string, number>) => Object.entries(weights).map(([ticker, weight]) => ({ ticker, weight }));

  it.each(cutouts)("equals the engine's dataset for $weights against $benchmark", (c) => {
    const ds = savedDataset(saved, list(c.weights), c.benchmark)!;
    expect(dataset.dates.filter((d) => !ds.dates.includes(d))).toEqual(c.left_out);
    expect(Object.fromEntries(ds.windows.map((w) => [w.years, w.start]))).toEqual(c.starts);
    expect(ds.holding_period?.start).toBe(c.holding_start);
    expect(ds.risk_free?.rates).toHaveLength(ds.dates.length);
    const { kpis } = buildRiskReport(ds, { lookbackYears: 3, betaMethod: "weekly", notionalEur: 1e6, riskFreeAnnual: 0.02 }, null, true);
    for (const [name, value] of Object.entries(c.kpis)) expect(kpis[name as keyof typeof kpis], name).toBeCloseTo(value, 8);
  });

  it("really leaves days out for German shares alone", () => expect(cutouts[0].left_out.length).toBeGreaterThan(10));

  it("takes any weights and order, and is the saved dataset itself for the example", () => {
    const { holdings, benchmark } = saved.demo;
    expect(savedDataset(saved, holdings, benchmark)).toBe(saved.dataset);
    const turned = savedDataset(saved, [...holdings].reverse().map((h) => ({ ...h, weight: h.weight * 100 })), benchmark)!;
    expect(turned.tickers).toEqual(holdings.map((h) => h.ticker).reverse());
    expect(turned.weights["SAP.DE"]).toBeCloseTo(0.12, 12);
    expect(savedDataset(saved, [...holdings].reverse().map((h) => ({ ...h, weight: h.weight * 100 })), benchmark)).toBe(turned); // shared by all panels
  });

  it("leaves everything else to the engine", () => {
    const { benchmark } = saved.demo;
    expect(savedDataset(saved, [{ ticker: "BMW.DE", weight: 1 }], benchmark)).toBeNull();
    expect(savedDataset(saved, [{ ticker: "SAP.DE", weight: 1 }], "^GSPC")).toBeNull();
    expect(savedDataset(saved, [{ ticker: "SAP.DE", weight: 1 }, { ticker: "AAPL", weight: 0 }], benchmark)).toBeNull();
    expect(savedDataset(saved, [{ ticker: "SAP.DE", weight: 1 }, { ticker: "sap.de", weight: 1 }], benchmark)).toBeNull();
  });
});

describe("engine activity", () => {
  it("passes results and errors through unchanged", async () => {
    await expect(trackEngineRequest(async () => 42)).resolves.toBe(42);
    await expect(trackEngineRequest(async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
  });
});
