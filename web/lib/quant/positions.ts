// Buy-and-hold positions, ported one-for-one from engine/portfolio/positions.py (the
// reference). `investedEur` is split at target weights on the dataset's first date and
// converted to fractional shares at that day's EUR close; nothing is rebalanced afterwards,
// so weights drift. Prices are dividend-adjusted, so dividends count as reinvested.

import type { Dataset } from "../types";

export const DAYS_PER_YEAR = 365;
const DAY_MS = 86_400_000;

export interface Position {
  ticker: string;
  currency: string;
  shares: number;
  cost_eur: number;
  price_eur: number;
  value_eur: number;
  /** Drifted: share of today's portfolio value. */
  weight: number;
  target_weight: number;
  pnl_eur: number;
  pnl_pct: number;
  day_change_eur: number;
  day_change_pct: number;
}

export interface PortfolioPositions {
  inception: string;
  as_of: string;
  invested_eur: number;
  value_eur: number;
  pnl_eur: number;
  pnl_pct: number;
  day_change_eur: number;
  day_change_pct: number;
  /** Annualised since inception (actual days / 365). */
  cagr: number;
  best: string;
  worst: string;
  positions: Position[];
  /** Portfolio value in EUR on every date of `dates`. */
  history: number[];
  dates: string[];
}

/** Calendar days between two ISO dates. */
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

/** Annual rate from a total growth factor over `days` calendar days (actual / 365). */
export const annualise = (growth: number, days: number): number => (days <= 0 ? 0 : growth ** (DAYS_PER_YEAR / days) - 1);

export function buildPositions(ds: Dataset, investedEur: number): PortfolioPositions {
  if (!(investedEur > 0)) throw new Error("The amount invested at inception must be positive.");
  const n = ds.dates.length;
  if (n === 0) throw new Error("No prices to value the portfolio.");
  const last = n - 1;
  const prev = n > 1 ? n - 2 : 0;
  const total = ds.tickers.reduce((s, t) => s + (ds.weights[t] ?? 0), 0);

  const shares = ds.tickers.map((t) => (investedEur * (ds.weights[t] ?? 0)) / total / ds.prices[t][0]);
  const history = ds.dates.map((_, i) => ds.tickers.reduce((s, t, k) => s + ds.prices[t][i] * shares[k], 0));
  const value = history[last];
  const before = history[prev];

  const positions = ds.tickers.map<Position>((t, k) => {
    const px = ds.prices[t];
    const target = (ds.weights[t] ?? 0) / total;
    const cost = investedEur * target;
    const now = shares[k] * px[last];
    return {
      ticker: t,
      currency: ds.currencies[t] ?? "EUR",
      shares: shares[k],
      cost_eur: cost,
      price_eur: px[last],
      value_eur: now,
      weight: now / value,
      target_weight: target,
      pnl_eur: now - cost,
      pnl_pct: cost > 0 ? now / cost - 1 : 0,
      day_change_eur: shares[k] * (px[last] - px[prev]),
      day_change_pct: px[last] / px[prev] - 1,
    };
  });
  // Python's max/min keep the first of equal values; reduce with strict comparisons does too.
  const best = positions.reduce((a, b) => (b.pnl_pct > a.pnl_pct ? b : a));
  const worst = positions.reduce((a, b) => (b.pnl_pct < a.pnl_pct ? b : a));

  return {
    inception: ds.dates[0],
    as_of: ds.dates[last],
    invested_eur: investedEur,
    value_eur: value,
    pnl_eur: value - investedEur,
    pnl_pct: value / investedEur - 1,
    day_change_eur: value - before,
    day_change_pct: value / before - 1,
    cagr: annualise(value / investedEur, daysBetween(ds.dates[0], ds.dates[last])),
    best: best.ticker,
    worst: worst.ticker,
    positions,
    history,
    dates: ds.dates,
  };
}
