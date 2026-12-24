// Savings plans, ported one-for-one from engine/portfolio/whatif.py and xirr.py (the
// references): a lump sum at the first close and/or a monthly amount at the close of each
// month's first trading day, bought at target weights and never rebalanced. The benchmark
// gets the same payments on the same days. Dataset prices are dividend-adjusted EUR closes.

import type { Dataset, WhatIf, WhatIfOutcome } from "../types";
import { annualise, DAYS_PER_YEAR, daysBetween } from "./positions";

/** About a month between the first and the last price. */
const MIN_DAYS = 28;

export interface Plan {
  start: string;
  end: string;
  lump_sum_eur: number;
  monthly_eur: number;
}

/** Whether the loaded prices are enough. Earlier starts need the engine's longer history. */
export const covers = (ds: Dataset, start: string, end: string): boolean => start >= ds.dates[0] && end <= ds.dates[ds.dates.length - 1];

const TOLERANCE = 1e-12;
const HIGHEST_RATE = 1e6;

/** Yearly money-weighted return of [date, amount] flows: paid in is negative. NaN when no rate
 *  fits. For payments in followed by one value out there is a single root, so bisection is safe. */
export function xirr(flows: readonly (readonly [string, number])[]): number {
  const timed = flows.map(([d, cf]) => [daysBetween(flows[0][0], d) / DAYS_PER_YEAR, cf] as const);
  const npv = (rate: number) => timed.reduce((s, [t, cf]) => s + cf / (1 + rate) ** t, 0);
  let lo = -1 + TOLERANCE;
  let hi = 1;
  const low = npv(lo);
  while (low * npv(hi) > 0 && hi < HIGHEST_RATE) hi *= 10;
  if (!(low * npv(hi) <= 0)) return NaN;
  while (hi - lo > TOLERANCE * Math.max(1, Math.abs(lo))) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) break; // as close as the number format allows
    if (low * npv(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Runs the payments through one set of assets; also returns the final value held in each. */
function follow(dates: readonly string[], prices: readonly number[][], weights: readonly number[], flows: readonly number[]): { outcome: WhatIfOutcome; held: number[] } {
  const shares = weights.map(() => 0);
  const values = dates.map((_, i) => {
    let value = 0;
    for (let k = 0; k < shares.length; k++) {
      shares[k] += (flows[i] * weights[k]) / prices[k][i];
      value += shares[k] * prices[k][i];
    }
    return value;
  });

  // Time-weighted index: each day's return excludes the cash added at that day's close.
  let index = 1;
  let peak = 1;
  let drawdown = 0;
  let worst = Infinity;
  let worstLabel = "";
  let monthStart = 1;
  for (let i = 0; i < dates.length; i++) {
    if (i > 0) index *= (values[i] - flows[i]) / values[i - 1];
    peak = Math.max(peak, index);
    drawdown = Math.min(drawdown, index / peak - 1);
    const month = dates[i].slice(0, 7);
    if (dates[i + 1]?.slice(0, 7) !== month) {
      const change = index / monthStart - 1;
      if (change < worst) [worst, worstLabel] = [change, month];
      monthStart = index;
    }
  }

  const last = dates.length - 1;
  const paid = dates.flatMap((d, i) => (flows[i] > 0 ? [[d, -flows[i]] as const] : []));
  return {
    outcome: {
      final_value_eur: values[last],
      profit_eur: values[last] - flows.reduce((s, f) => s + f, 0),
      money_weighted_return: values[last] > 0 ? xirr([...paid, [dates[last], values[last]]]) : -1,
      time_weighted_return: annualise(index, daysBetween(dates[0], dates[last])),
      max_drawdown: drawdown,
      worst_month: worst,
      worst_month_label: worstLabel,
      values,
    },
    held: shares.map((s, k) => s * prices[k][last]),
  };
}

/** The plan over the part of the dataset between its two dates (see `covers`). */
export function simulate(ds: Dataset, plan: Plan): WhatIf {
  const { start, end, lump_sum_eur, monthly_eur } = plan;
  const from = ds.dates.findIndex((d) => d >= start);
  const after = ds.dates.findIndex((d) => d > end);
  const cut = <T>(xs: readonly T[]): T[] => (from < 0 ? [] : xs.slice(from, after < 0 ? undefined : after));
  const dates = cut(ds.dates);
  if (dates.length < 2) throw new Error("Not enough price history for this period.");
  if (daysBetween(dates[0], dates[dates.length - 1]) < MIN_DAYS) throw new Error("The period is too short: choose at least one month.");

  if (!ds.prices[ds.benchmark]) throw new Error(`No prices for ${ds.benchmark} to compare with.`);

  const newMonth = dates.map((d, i) => i === 0 || d.slice(0, 7) !== dates[i - 1].slice(0, 7));
  const flows = newMonth.map((first, i) => (i === 0 ? lump_sum_eur : 0) + (first ? monthly_eur : 0));
  let paid = 0;
  const contributed = flows.map((f) => (paid += f));

  const total = ds.tickers.reduce((s, t) => s + (ds.weights[t] ?? 0), 0);
  const weights = ds.tickers.map((t) => (ds.weights[t] ?? 0) / total);
  const { outcome: portfolio, held } = follow(dates, ds.tickers.map((t) => cut(ds.prices[t])), weights, flows);
  const { outcome: benchmark_outcome } = follow(dates, [cut(ds.prices[ds.benchmark])], [1], flows);
  return {
    start: dates[0],
    end: dates[dates.length - 1],
    benchmark: ds.benchmark,
    lump_sum_eur,
    monthly_eur,
    instalments: monthly_eur > 0 ? newMonth.filter(Boolean).length : 0,
    contributed_eur: paid,
    dates,
    contributed,
    portfolio,
    benchmark_outcome,
    contributions: ds.tickers.map((ticker, k) => ({ ticker, invested_eur: paid * weights[k], value_eur: held[k], profit_eur: held[k] - paid * weights[k] })),
    // Notes over the whole history. Data from before v0.3.5: the longest lookback covers it.
    issues: ds.issues ?? ds.windows.reduce((a, b) => (b.years > a.years ? b : a), { years: 0, issues: [] as WhatIf["issues"] }).issues,
  };
}
