// Risk and return split into market drivers, for any mix of the measured holdings. Ported
// one-for-one from engine/factors/decomposition.py split_by_driver() (the reference, which
// explains the method).

import type { Driver, FactorModel, Region } from "../types";
import type { Weights } from "./report";

export interface DriverSplit {
  /** Shares of the variance; negative when a driver works against the rest. */
  risk: Record<Driver, number>;
  /** Single companies. Adds up to 1 with `risk`. */
  own_risk: number;
  /** A year, as for all returns here. */
  returns: Record<Driver, number>;
  cash: number;
  unexplained: number;
  /** Half the 95% range of `unexplained`. */
  margin: number;
  total_return: number;
}

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const quadratic = (m: readonly (readonly number[])[], w: readonly number[]) =>
  dot(
    w,
    m.map((row) => dot(row, w)),
  );

/** Null if nothing in `weights` was measured, or nothing moves. */
export function splitByDriver(model: FactorModel, weights: Weights): DriverSplit | null {
  const held = model.holdings.map((h) => weights[h.ticker] ?? 0);
  const all = held.reduce((a, b) => a + b, 0);
  if (!(all > 0)) return null;
  const w = held.map((v) => v / all);
  const variance = quadratic(model.return_cov, w);
  if (!(variance > 0)) return null;

  const withPortfolio = Object.fromEntries(Object.entries(model.driver_cov).map(([region, cov]) => [region, cov.map((row) => dot(row, w))])) as Record<Region, number[]>;
  const over = (part: (holding: number, driver: number) => number) =>
    Object.fromEntries(model.drivers.map((name, k) => [name, w.reduce((sum, weight, i) => (weight ? sum + weight * part(i, k) : sum), 0)])) as Record<Driver, number>;
  const risk = over((i, k) => (model.holdings[i].links[k] * withPortfolio[model.holdings[i].region][k]) / variance);
  const returns = over((i, k) => model.holdings[i].returns[k]);
  const unexplained = dot(
    w,
    model.holdings.map((h) => h.unexplained),
  );
  const sum = (parts: Record<Driver, number>) => Object.values(parts).reduce((a, b) => a + b, 0);
  return {
    risk,
    own_risk: 1 - sum(risk),
    returns,
    cash: model.cash,
    unexplained,
    margin: model.t_critical * Math.sqrt(Math.max(quadratic(model.unexplained_cov, w), 0)),
    total_return: model.cash + sum(returns) + unexplained,
  };
}
