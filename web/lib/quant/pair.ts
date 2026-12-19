// Pair analysis for two holdings (function PAIR): how closely they move together, whether that
// changes over time, and how much of one's daily move the other explains. Daily EUR returns
// over the selected lookback.

import { cov, mean, pearson, variance } from "./stats";

export const PAIR_ROLLING_WINDOW = 63; // about three months of trading days

export interface PairStats {
  observations: number;
  correlation: number;
  /** OLS slope of A's return on B's: A moves `beta` × B's move on average. */
  beta: number;
  /** OLS intercept (daily). */
  alpha: number;
  /** Share of A's daily variance explained by B (= correlation²). */
  rSquared: number;
  rolling: (number | null)[];
  rollingMin: number | null;
  rollingMax: number | null;
}

/** Pearson correlation over each trailing window; null until the window is full
 *  (same as pandas `Series.rolling(window).corr`). */
export function rollingCorrelation(a: readonly number[], b: readonly number[], window: number): (number | null)[] {
  return a.map((_, i) => (i + 1 < window ? null : pearson(a.slice(i + 1 - window, i + 1), b.slice(i + 1 - window, i + 1))));
}

export function pairStats(a: readonly number[], b: readonly number[], window = PAIR_ROLLING_WINDOW): PairStats {
  if (a.length !== b.length) throw new Error("Return series must have the same length");
  const correlation = pearson(a, b);
  const beta = cov(a, b) / variance(b);
  const rolling = rollingCorrelation(a, b, window);
  const filled = rolling.filter((x): x is number => x != null);
  return {
    observations: a.length,
    correlation,
    beta,
    alpha: mean(a) - beta * mean(b),
    rSquared: correlation * correlation,
    rolling,
    rollingMin: filled.length ? Math.min(...filled) : null,
    rollingMax: filled.length ? Math.max(...filled) : null,
  };
}
