// Crisis replays: apply portfolio weights to each holding's path. `replayOutcome` is ported
// one-for-one from engine/scenarios/replay.py outcome() (the reference): the holdings are
// bought at the given weights on the first day and never rebalanced.

import type { Dataset, LookbackYears, StressPath, StressReplay } from "../types";
import { sliceLookback } from "./report";
import { historicalVar } from "./risk";

export type Weights = Record<string, number>;

export interface HoldingOutcome {
  path: StressPath;
  /** Share of the portfolio on the first day (all rows add up to 1). */
  weight: number;
  total_return: number;
  /** This holding's part of the portfolio's return (all rows add up to it). */
  contribution: number;
}

export interface ReplayOutcome {
  /** Portfolio value per date, first day = 1. */
  path: number[];
  total_return: number;
  worst_return: number;
  worst_date: string;
  worst_day_return: number;
  worst_day_date: string;
  holdings: HoldingOutcome[];
  /** Share of the replayed portfolio that rests on a stand-in index. */
  estimated_share: number;
  /** Share of the full portfolio with no usable prices; the rest is scaled up to 100%. */
  left_out_share: number;
}

const argMin = (xs: readonly number[]): number => xs.reduce((best, x, i) => (x < xs[best] ? i : best), 0);

/** Null when none of the weighted holdings can be replayed. */
export function replayOutcome(replay: StressReplay, weights: Weights): ReplayOutcome | null {
  const all = Object.values(weights).reduce((s, w) => s + w, 0);
  const held = replay.holdings.filter((h) => (weights[h.ticker] ?? 0) > 0);
  const usable = held.reduce((s, h) => s + weights[h.ticker], 0);
  if (usable <= 0 || replay.dates.length < 2) return null;

  const share = held.map((h) => weights[h.ticker] / usable);
  const path = replay.dates.map((_, i) => held.reduce((s, h, k) => s + share[k] * h.growth[i], 0));
  const daily = path.slice(1).map((v, i) => v / path[i] - 1);
  const worst = argMin(path);
  const worstDay = argMin(daily);
  const holdings = held.map<HoldingOutcome>((h, k) => {
    const total_return = h.growth[h.growth.length - 1] - 1;
    return { path: h, weight: share[k], total_return, contribution: share[k] * total_return };
  });
  return {
    path,
    total_return: path[path.length - 1] - 1,
    worst_return: path[worst] - 1,
    worst_date: replay.dates[worst],
    worst_day_return: daily[worstDay],
    worst_day_date: replay.dates[worstDay + 1],
    holdings,
    estimated_share: holdings.reduce((s, h) => s + (h.path.kind === "estimated" ? h.weight : 0), 0),
    left_out_share: Math.max(0, 1 - usable / all),
  };
}

/** One-day historical VaR of the dataset's holdings at other weights than its own. */
export function varAtWeights(ds: Dataset, years: LookbackYears, weights: Weights, confidence: number): number {
  const total = ds.tickers.reduce((s, t) => s + (weights[t] ?? 0), 0);
  const scaled = Object.fromEntries(ds.tickers.map((t) => [t, (weights[t] ?? 0) / total]));
  return historicalVar(sliceLookback({ ...ds, weights: scaled }, years).portfolio, confidence);
}
