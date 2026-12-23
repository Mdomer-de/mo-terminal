// Everything the website's sentences are built from: one dataset with the reports the dashboard
// itself computes from it (buildRiskReport, buildPositions). Kept free of React for direct tests.

import { buildPositions, type PortfolioPositions } from "../quant/positions";
import { buildRiskReport, sliceLookback, type LookbackData } from "../quant/report";
import { DEFAULTS } from "../settings";
import type { Dataset, RiskReport, Snapshot, StressReplays, StressSensitivities } from "../types";
import { holdingName } from "./example";

export interface Facts {
  ds: Dataset;
  report: RiskReport;
  positions: PortfolioPositions;
  /** The returns behind the report. */
  returns: LookbackData;
  years: number;
  /** Amount the daily figures refer to. */
  amount: number;
  stress?: StressReplays;
  links?: StressSensitivities;
}

export function exampleFacts(snap: Snapshot): Facts {
  const ds = snap.dataset;
  const { lookbackYears, betaMethod, notionalEur, investedEur } = DEFAULTS;
  const mc = snap.monte_carlo.find((m) => m.lookback_years === lookbackYears) ?? null;
  return {
    ds,
    report: buildRiskReport(ds, { lookbackYears, betaMethod, notionalEur, riskFreeAnnual: null }, mc, false),
    positions: buildPositions(ds, investedEur),
    returns: sliceLookback(ds, lookbackYears),
    years: lookbackYears,
    amount: notionalEur,
    stress: snap.stress,
    links: snap.sensitivities,
  };
}

/** Value of the benchmark bought with the same amount on the same day. */
export const benchmarkValue = ({ ds, positions }: Facts): number[] => {
  const px = ds.prices[ds.benchmark];
  return px.map((p) => (positions.invested_eur * p) / px[0]);
};

export const marketName = (ds: Dataset): string => (ds.benchmark === DEFAULTS.benchmark ? "the world stock market" : ds.benchmark);

export interface Pair {
  a: string;
  b: string;
  value: number;
}

/** The two holdings that move together most, and least; null with fewer than two holdings. */
export function extremePairs({ ds, report }: Facts): { most: Pair; least: Pair } | null {
  const { labels, matrix } = report.correlation;
  const pairs = labels.flatMap((a, i) => labels.slice(i + 1).map((b, j) => ({ a: holdingName(ds, a), b: holdingName(ds, b), value: matrix[i][i + 1 + j] }))).filter((p) => Number.isFinite(p.value));
  if (!pairs.length) return null;
  pairs.sort((x, y) => y.value - x.value);
  return { most: pairs[0], least: pairs[pairs.length - 1] };
}

/** The day with the largest loss. */
export function worstDay({ returns: { portfolio, dates }, amount }: Facts): { date: string; loss: number } {
  const i = portfolio.reduce((low, x, k) => (x < portfolio[low] ? k : low), 0);
  return { date: dates[i], loss: -portfolio[i] * amount };
}
