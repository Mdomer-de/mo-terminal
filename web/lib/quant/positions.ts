// Buy-and-hold positions, ported one-for-one from engine/portfolio/positions.py (the
// reference). `investedEur` is split at target weights on the start day the engine sends with the
// dataset and converted to fractional shares at that day's EUR close; nothing is rebalanced
// afterwards, so weights drift. Prices are dividend-adjusted, so dividends count as reinvested.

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
  /** Portfolio value in EUR on every date of `dates`, which start at inception. */
  history: number[];
  dates: string[];
}

/** Calendar days between two ISO dates. */
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

/** Annual rate from a total growth factor over `days` calendar days (actual / 365). */
export const annualise = (growth: number, days: number): number => (days <= 0 ? 0 : growth ** (DAYS_PER_YEAR / days) - 1);

/** Position of the start day in `ds.dates`. Data from before v0.3.5 starts on its first date. */
function startIndex(ds: Dataset): number {
  const start = ds.holding_period?.start;
  return start ? Math.max(0, ds.dates.findIndex((d) => d >= start)) : 0;
}

/** Day the buy-and-hold results start. */
export const inceptionOf = (ds: Dataset): string => ds.dates[startIndex(ds)];

/** Value of the benchmark bought with the same amount on the same day, on every date of `p`. */
export function benchmarkHistory(ds: Dataset, p: Pick<PortfolioPositions, "invested_eur">): number[] {
  const px = (ds.prices[ds.benchmark] ?? []).slice(startIndex(ds));
  return px.map((v) => (p.invested_eur * v) / px[0]);
}

export function buildPositions(ds: Dataset, investedEur: number): PortfolioPositions {
  if (!(investedEur > 0)) throw new Error("The amount invested at inception must be positive.");
  const from = startIndex(ds);
  const dates = ds.dates.slice(from);
  const n = dates.length;
  if (n === 0) throw new Error("No prices to value the portfolio.");
  const last = n - 1;
  const prev = n > 1 ? n - 2 : 0;
  const total = ds.tickers.reduce((s, t) => s + (ds.weights[t] ?? 0), 0);

  const prices = ds.tickers.map((t) => ds.prices[t].slice(from));
  const shares = ds.tickers.map((t, k) => (investedEur * (ds.weights[t] ?? 0)) / total / prices[k][0]);
  const history = dates.map((_, i) => prices.reduce((s, px, k) => s + px[i] * shares[k], 0));
  const value = history[last];
  const before = history[prev];

  const positions = ds.tickers.map<Position>((t, k) => {
    const px = prices[k];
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
    inception: dates[0],
    as_of: dates[last],
    invested_eur: investedEur,
    value_eur: value,
    pnl_eur: value - investedEur,
    pnl_pct: value / investedEur - 1,
    day_change_eur: value - before,
    day_change_pct: value / before - 1,
    cagr: annualise(value / investedEur, daysBetween(dates[0], dates[last])),
    best: best.ticker,
    worst: worst.ticker,
    positions,
    history,
    dates,
  };
}

/** Buy-and-hold results since the launch: total returns, never annualised. */
export interface SinceLaunch {
  start: string;
  as_of: string;
  total_return: number;
  benchmark_return: number;
}

/** Bought at target weights at the launch day's close, against the benchmark bought the same day.
 *  Null while there is no later price, or none on the launch day. */
export function sinceLaunch(ds: Dataset, launch = ds.holding_period?.launch): SinceLaunch | null {
  const at = launch ? ds.dates.indexOf(launch) : -1;
  const last = ds.dates.length - 1;
  const market = ds.prices[ds.benchmark];
  if (at < 0 || at >= last || !market) return null;
  const total = ds.tickers.reduce((s, t) => s + (ds.weights[t] ?? 0), 0);
  const growth = ds.tickers.reduce((s, t) => s + ((ds.weights[t] ?? 0) * ds.prices[t][last]) / ds.prices[t][at], 0);
  return { start: ds.dates[at], as_of: ds.dates[last], total_return: growth / total - 1, benchmark_return: market[last] / market[at] - 1 };
}
