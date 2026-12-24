// Everything the website's sentences are built from: one dataset with the reports the dashboard
// itself computes from it (buildRiskReport, buildPositions). Kept free of React for direct tests.

import { riskContributions, type RiskContributions } from "../quant/contribution";
import { benchmarkHistory, buildPositions, type PortfolioPositions } from "../quant/positions";
import { buildRiskReport, sliceLookback, type LookbackData, type Weights } from "../quant/report";
import { DEFAULTS } from "../settings";
import type { Dataset, FactorModel, LookbackYears, RiskReport, Snapshot, StressReplays, StressSensitivities } from "../types";
import { holdingName } from "./example";

export interface Facts {
  ds: Dataset;
  report: RiskReport;
  positions: PortfolioPositions;
  /** The returns behind the report. */
  returns: LookbackData;
  years: LookbackYears;
  /** Amount the daily figures refer to. */
  amount: number;
  stress?: StressReplays;
  links?: StressSensitivities;
  /** Null when the factor data could not be fetched. */
  factors?: FactorModel | null;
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
    factors: snap.factors,
  };
}

/** Value of the benchmark bought with the same amount on the same day. */
export const benchmarkValue = ({ ds, positions }: Facts): number[] => benchmarkHistory(ds, positions);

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

/** The holdings' parts of the risk, largest first, on a bad day in 20: with the target weights
 *  of the risk pages unless others are given. The same calculation as the Risk drivers page. */
export function holdingRisks(f: Facts, weights: Weights = f.ds.weights): RiskContributions {
  const risks = riskContributions(f.ds, f.years, weights, 0.95);
  return { ...risks, holdings: risks.holdings.filter((h) => h.weight > 0).sort((a, b) => b.risk_share - a.risk_share) };
}

/** What every holding's share has become since the first day. */
export const todaysWeights = (f: Facts): Weights => Object.fromEntries(f.positions.positions.map((p) => [p.ticker, p.weight]));

/** The day with the largest loss. */
export function worstDay({ returns: { portfolio, dates }, amount }: Facts): { date: string; loss: number } {
  const i = portfolio.reduce((low, x, k) => (x < portfolio[low] ? k : low), 0);
  return { date: dates[i], loss: -portfolio[i] * amount };
}
