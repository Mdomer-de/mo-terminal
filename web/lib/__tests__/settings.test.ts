import { describe, expect, it } from "vitest";
import { define } from "../glossary";
import { DEFAULTS, parseRiskFree, restoreSettings } from "../settings";

const holdings = [{ ticker: "SAP.DE", weight: 1 }];

describe("restoring saved settings", () => {
  it("fills in defaults, €STR included", () => {
    expect(restoreSettings({ holdings })).toEqual({ ...DEFAULTS, holdings });
    expect(DEFAULTS.riskFreeManual).toBeNull();
  });
  it("turns the old 0% default into €STR but keeps a rate the user chose", () => {
    const old = restoreSettings({ holdings, riskFreeAnnual: 0 });
    expect(old?.riskFreeManual).toBeNull();
    expect(old).not.toHaveProperty("riskFreeAnnual");
    expect(restoreSettings({ holdings, riskFreeAnnual: 0.03 })?.riskFreeManual).toBe(0.03);
  });
  it("keeps a manual 0% set since v0.2.6", () => {
    expect(restoreSettings({ holdings, riskFreeManual: 0 })?.riskFreeManual).toBe(0);
  });
  it("rejects storage without a portfolio", () => {
    for (const bad of [null, {}, { holdings: [] }, { holdings: "x" }]) expect(restoreSettings(bad)).toBeNull();
  });
  it("maps old lookbacks", () => expect(restoreSettings({ holdings, lookbackYears: 2 as 3 })?.lookbackYears).toBe(3));
});

describe("manual risk-free rate", () => {
  it("reads percentages, with a point or a comma", () => {
    expect(parseRiskFree("2.5")).toBeCloseTo(0.025, 12);
    expect(parseRiskFree("2,5")).toBeCloseTo(0.025, 12);
    expect(parseRiskFree("-0.5")).toBeCloseTo(-0.005, 12);
    expect(parseRiskFree("0")).toBe(0);
  });
  it("explains invalid input", () => {
    for (const bad of ["", "abc", "21", "-6"]) expect(parseRiskFree(bad)).toBe("The risk-free rate must be a percentage between -5 and 20.");
  });
});

describe("the Sharpe tooltip names the rate and its period", () => {
  const context = { lookbackYears: 3, betaMethod: "weekly", benchmark: "IWDA.AS" } as const;
  const period = { start: "2023-12-01", end: "2026-11-30" };
  it("€STR", () =>
    expect(define("sharpe", { ...context, riskFree: { annual: 0.02871, source: "estr", ...period } })).toContain(
      "2.87% a year, the average €STR (euro overnight rate, ECB) from 2023-12-01 to 2026-11-30",
    ));
  it("manual", () => expect(define("sharpe", { ...context, riskFree: { annual: 0.02, source: "manual", ...period } })).toContain("2.00% a year, set by hand"));
  it("missing", () => expect(define("sharpe", { ...context, riskFree: { annual: 0, source: "missing", ...period } })).toContain("0%, because €STR is not available"));
});
