// The fixed start and the results since launch: the browser against the engine
// (tests/fixtures/crosscheck.json) to 1e-6, and hand-checked cases.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Dataset } from "../../types";
import { benchmarkHistory, buildPositions, inceptionOf, sinceLaunch, type SinceLaunch } from "../positions";

const { dataset, since_launch } = JSON.parse(readFileSync(path.resolve(__dirname, "../../../../tests/fixtures/crosscheck.json"), "utf-8")) as {
  dataset: Dataset;
  since_launch: { launch: string; result: SinceLaunch | null }[];
};

/** Prices from a week before the start, as the engine sends them from 2027 on. */
const ds = {
  tickers: ["A", "B"],
  weights: { A: 1, B: 3 },
  currencies: {},
  benchmark: "M",
  dates: ["2021-12-31", "2022-01-03", "2026-11-30", "2026-12-01"],
  prices: { A: [5, 10, 20, 24], B: [9, 20, 40, 38], M: [1, 100, 150, 163.5] },
  holding_period: { start: "2022-01-03", intended_start: "2022-01-03", limited_by: [], launch: "2026-11-30" },
} as unknown as Dataset;

describe("results start on the engine's day", () => {
  it("not on the first loaded day", () => {
    const p = buildPositions(ds, 1000);
    expect([inceptionOf(ds), p.inception, p.dates.length, p.history.length]).toEqual(["2022-01-03", "2022-01-03", 3, 3]);
    expect(p.positions.map((x) => [x.shares, x.cost_eur])).toEqual([[25, 250], [37.5, 750]]);
    expect(p.history[0]).toBe(1000);
    expect(benchmarkHistory(ds, p)).toEqual([1000, 1500, 1635]);
  });

  it("stays put while newer days arrive", () => {
    const earlier = { ...ds, dates: ds.dates.slice(0, 3), prices: Object.fromEntries(Object.entries(ds.prices).map(([t, px]) => [t, px.slice(0, 3)])) };
    const [a, b] = [buildPositions(earlier, 1000), buildPositions(ds, 1000)];
    expect(a.as_of < b.as_of).toBe(true);
    expect(a.inception).toBe(b.inception);
    expect(a.positions.map((x) => [x.shares, x.cost_eur])).toEqual(b.positions.map((x) => [x.shares, x.cost_eur]));
  });

  it("on the first day for data from before v0.3.5", () => {
    expect(inceptionOf({ ...ds, holding_period: undefined })).toBe("2021-12-31");
  });
});

describe("since launch", () => {
  it("matches the engine", () => {
    expect(since_launch).toHaveLength(3);
    for (const { launch, result } of since_launch) {
      const got = sinceLaunch(dataset, launch);
      if (!result) {
        expect(got, launch).toBeNull();
        continue;
      }
      expect([got?.start, got?.as_of]).toEqual([result.start, result.as_of]);
      expect(Math.abs((got?.total_return ?? NaN) - result.total_return)).toBeLessThan(1e-6);
      expect(Math.abs((got?.benchmark_return ?? NaN) - result.benchmark_return)).toBeLessThan(1e-6);
    }
  });

  it("is worked out by hand, also when the market did better", () => {
    const r = sinceLaunch(ds);
    expect(r?.total_return).toBeCloseTo(0.0125, 12); // a quarter +20%, three quarters -5%
    expect(r?.benchmark_return).toBeCloseTo(0.09, 12);
  });

  it("needs a price on the launch day and a later one", () => {
    expect(sinceLaunch(ds, "2026-12-01")).toBeNull();
    expect(sinceLaunch(ds, "2026-12-24")).toBeNull();
    expect(sinceLaunch({ ...ds, holding_period: undefined })).toBeNull();
  });
});
