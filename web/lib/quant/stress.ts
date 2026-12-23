// Stress testing: apply portfolio weights to each holding's path through a crisis, or to its
// reaction to a custom shock. `replayOutcome` is ported one-for-one from
// engine/scenarios/replay.py outcome(), `shockOutcome` from engine/scenarios/shock.py
// shock_portfolio() (the references). Replayed holdings are bought at the given weights on the
// first day and never rebalanced.

import type {
  CrisisMove,
  Dataset,
  Factor,
  LookbackYears,
  Sensitivity,
  Shock,
  StressPath,
  StressReplay,
  StressReplays,
  StressSensitivities,
} from "../types";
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

export const FACTORS: readonly Factor[] = ["us", "europe", "rates", "dollar"];

export interface HoldingShock {
  link: Sensitivity;
  weight: number;
  total_return: number;
  /** This holding's part of the portfolio's return, in total and per market. */
  contribution: number;
  by_factor: Shock;
}

export interface ShockOutcome {
  total_return: number;
  /** The return split by market; the parts add up to it. */
  by_factor: Shock;
  holdings: HoldingShock[];
  /** Share of the shocked portfolio that borrows the links of its home index. */
  estimated_share: number;
  /** Share of the full portfolio without links; the rest is scaled up to 100%. */
  left_out_share: number;
}

const perFactor = (value: (f: Factor) => number): Shock => ({
  us: value("us"),
  europe: value("europe"),
  rates: value("rates"),
  dollar: value("dollar"),
});
const sum = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0);

/** The holding's return split by market. Returns multiply, so the total is shared out in
 *  proportion to each market's log effect (engine apply_shock). */
function applyShock(link: Sensitivity, shock: Shock): Shock {
  const logs = perFactor((f) => link[f] * (f === "rates" ? shock.rates : Math.log1p(shock[f])));
  const total = sum(FACTORS.map((f) => logs[f]));
  const scale = total ? Math.expm1(total) / total : 1;
  return perFactor((f) => logs[f] * scale);
}

/** Null when none of the weighted holdings has links. */
export function shockOutcome(links: readonly Sensitivity[], shock: Shock, weights: Weights): ShockOutcome | null {
  const all = sum(Object.values(weights));
  const held = links.filter((l) => (weights[l.ticker] ?? 0) > 0);
  const usable = sum(held.map((l) => weights[l.ticker]));
  if (usable <= 0) return null;

  const holdings = held.map<HoldingShock>((link) => {
    const weight = weights[link.ticker] / usable;
    const parts = applyShock(link, shock);
    const total_return = sum(FACTORS.map((f) => parts[f]));
    return { link, weight, total_return, contribution: weight * total_return, by_factor: perFactor((f) => weight * parts[f]) };
  });
  const by_factor = perFactor((f) => sum(holdings.map((h) => h.by_factor[f])));
  return {
    total_return: sum(FACTORS.map((f) => by_factor[f])),
    by_factor,
    holdings,
    estimated_share: sum(holdings.map((h) => (h.link.kind === "estimated" ? h.weight : 0))),
    left_out_share: Math.max(0, 1 - usable / all),
  };
}

export interface ModelCheck {
  move: CrisisMove;
  /** What the links predict for the crisis's real market moves; null without holdings. */
  model: number | null;
  /** What the replay shows for the same holdings. */
  actual: number | null;
}

/** How well the links would have predicted each past crisis. */
export function modelCheck(links: StressSensitivities, replays: StressReplays, weights: Weights): ModelCheck[] {
  return links.crises.flatMap((move) => {
    const replay = replays.replays.find((r) => r.id === move.id);
    if (!replay) return [];
    const both = Object.fromEntries(
      Object.entries(weights).filter(
        ([t]) => links.holdings.some((h) => h.ticker === t) && replay.holdings.some((h) => h.ticker === t),
      ),
    );
    return [
      {
        move,
        model: shockOutcome(links.holdings, move, both)?.total_return ?? null,
        actual: replayOutcome(replay, both)?.total_return ?? null,
      },
    ];
  });
}

/** One-day historical VaR of the dataset's holdings at other weights than its own. */
export function varAtWeights(ds: Dataset, years: LookbackYears, weights: Weights, confidence: number): number {
  const total = ds.tickers.reduce((s, t) => s + (weights[t] ?? 0), 0);
  const scaled = Object.fromEntries(ds.tickers.map((t) => [t, (weights[t] ?? 0) / total]));
  return historicalVar(sliceLookback({ ...ds, weights: scaled }, years).portfolio, confidence);
}
