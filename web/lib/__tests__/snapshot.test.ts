import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { trackEngineRequest } from "../engine";
import { isDemoPortfolio, isStale } from "../snapshot";
import type { Snapshot } from "../types";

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

describe("engine activity", () => {
  it("passes results and errors through unchanged", async () => {
    await expect(trackEngineRequest(async () => 42)).resolves.toBe(42);
    await expect(trackEngineRequest(async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
  });
});
