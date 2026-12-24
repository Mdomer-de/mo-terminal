// Portfolio settings: defaults, and restoring what was changed earlier in the visit.

import type { BetaMethod, Holding, LookbackYears } from "./types";

export interface PortfolioSettings {
  holdings: Holding[];
  lookbackYears: LookbackYears;
  benchmark: string;
  notionalEur: number;
  /** Annual rate as a decimal; null = average €STR over the lookback (the default). */
  riskFreeManual: number | null;
  betaMethod: BetaMethod;
  /** Portfolio page: EUR bought at target weights on the start day of the results. */
  investedEur: number;
}

export const LOOKBACKS: readonly LookbackYears[] = [1, 3, 5];

/** Any number of years onto the offered 1Y / 3Y / 5Y. */
export const toLookback = (years: number): LookbackYears => (years <= 1 ? 1 : years <= 3 ? 3 : 5);

export const DEFAULTS: Omit<PortfolioSettings, "holdings"> = {
  lookbackYears: 3,
  benchmark: "IWDA.AS",
  notionalEur: 1_000_000,
  riskFreeManual: null,
  betaMethod: "weekly",
  investedEur: 1_000_000,
};

/** Manual risk-free rates accepted by the editor and the API. */
export const RISK_FREE_RANGE = { min: -0.05, max: 0.2 } as const;

/** The settings of this visit (visit.ts), completed with defaults; null if there are none. */
export function restoreSettings(saved: string | null): PortfolioSettings | null {
  try {
    const s = JSON.parse(saved ?? "null") as Partial<PortfolioSettings> | null;
    return Array.isArray(s?.holdings) && s.holdings.length > 0 ? { ...DEFAULTS, ...s, holdings: s.holdings } : null;
  } catch {
    return null;
  }
}

/** Read the editor's risk-free field: a percentage, or an error message. */
export function parseRiskFree(text: string): number | string {
  const value = Number(text.trim().replace(",", "."));
  const { min, max } = RISK_FREE_RANGE;
  if (text.trim() === "" || !Number.isFinite(value) || value / 100 < min || value / 100 > max)
    return `The risk-free rate must be a percentage between ${min * 100} and ${max * 100}.`;
  return value / 100;
}
