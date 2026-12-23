// Which holding causes the risk: every holding's part of the VaR and the CVaR. Ported one-for-one
// from engine/risk/contribution.py risk_contributions() (the reference, which explains the method).

import type { Dataset, LookbackYears } from "../types";
import { sliceAtWeights, type Weights } from "./report";
import { historicalCvar, historicalVar, parametricVar } from "./risk";
import { cov, mean, variance } from "./stats";

/** "A little more of it": one percent of the portfolio, paid with new money. */
export const ADD_STEP = 0.01;

export interface HoldingContribution {
  ticker: string;
  weight: number;
  /** Part of the portfolio's variance; negative for a hedge. All rows add up to 1. */
  risk_share: number;
  /** Part of the parametric VaR. */
  var: number;
  /** Change of the VaR with ADD_STEP more of this holding. */
  var_if_added: number;
  /** Change of the VaR with the holding turned into cash. */
  var_if_sold: number;
  /** Average loss on the worst days, as part of the portfolio. */
  tail_loss: number;
  tail_share: number;
}

export interface RiskContributions {
  confidence: number;
  /** Parametric, one day. */
  var: number;
  /** Historical, one day. */
  cvar: number;
  /** Number of days behind the CVaR. */
  tail_days: number;
  holdings: HoldingContribution[];
}

/** The holdings' parts of the one-day risk at the given weights (scaled to 100%). */
export function riskContributions(ds: Dataset, years: LookbackYears, weights: Weights, confidence: number): RiskContributions {
  const { assets, portfolio: p, tickers, weights: w } = sliceAtWeights(ds, years, weights);
  const mu = mean(p);
  const total = variance(p);
  const portfolioVar = parametricVar(mu, Math.sqrt(total), confidence);
  const cutoff = -historicalVar(p, confidence);
  const worst = p.flatMap((r, day) => (r <= cutoff ? [day] : []));
  const cvar = historicalCvar(p, confidence);

  const holdings = tickers.map<HoldingContribution>((ticker, i) => {
    const r = assets[i];
    const withPortfolio = cov(r, p);
    const own = variance(r);
    const varChange = (step: number) => {
      const moved = total + 2 * step * withPortfolio + step * step * own;
      return parametricVar(mu + step * mean(r), Math.sqrt(Math.max(moved, 0)), confidence) - portfolioVar;
    };
    const share = (w[i] * withPortfolio) / total;
    const loss = -mean(worst.map((day) => r[day])) * w[i];
    return {
      ticker,
      weight: w[i],
      risk_share: share,
      var: share * portfolioVar,
      var_if_added: varChange(ADD_STEP),
      var_if_sold: varChange(-w[i]),
      tail_loss: loss,
      tail_share: loss / cvar,
    };
  });
  return { confidence, var: portfolioVar, cvar, tail_days: worst.length, holdings };
}
