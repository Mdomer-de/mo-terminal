// One-line definitions shown in tooltips. The single source for every explanation in the UI,
// filled in with the current method and lookback so a tooltip always describes the number
// on screen.

import type { BetaMethod } from "./types";

export interface GlossaryContext {
  lookbackYears: number;
  betaMethod: BetaMethod;
  benchmark: string;
  riskFreeAnnual: number;
}

const BETA_HOW: Record<BetaMethod, string> = {
  daily: "OLS on daily EUR returns",
  weekly: "OLS on Friday-to-Friday EUR returns",
  dimson: "daily returns with one lead and one lag of the benchmark (Dimson 1979)",
};

export type Term =
  | "return"
  | "volatility"
  | "ewma"
  | "beta"
  | "correlation"
  | "var"
  | "cvar"
  | "maxDrawdown"
  | "sharpe"
  | "sortino"
  | "skewness"
  | "kurtosis"
  | "trackingError"
  | "diversificationRatio"
  | "avgCorrelation"
  | "calmar"
  | "kupiec"
  | "basis"
  | "pairCorrelation"
  | "pairBeta"
  | "rSquared"
  | "portfolioBasis"
  | "cagr"
  | "drift"
  | "xirr"
  | "twr"
  | "worstMonth";

export function define(term: Term, c: GlossaryContext): string {
  const window = `${c.lookbackYears}-year lookback`;
  switch (term) {
    case "return":
      return `Annualised geometric return over the ${window}, in EUR.`;
    case "volatility":
      return `Annualised standard deviation of daily returns (×√252), ${window}.`;
    case "ewma":
      return "Exponentially weighted volatility (λ = 0.94): recent days count more, so it reacts faster.";
    case "beta":
      return `Sensitivity to ${c.benchmark}: ${BETA_HOW[c.betaMethod]}. 1.0 = moves one-for-one with it.`;
    case "correlation":
      return `Correlation with ${c.benchmark} (${BETA_HOW[c.betaMethod]}): −1 opposite, 0 unrelated, +1 in step.`;
    case "var":
      return `Value-at-Risk: the daily loss not exceeded on 95% (or 99%) of days, from the ${window} of history.`;
    case "cvar":
      return "Expected shortfall: the average loss on the days worse than VaR (the tail beyond it).";
    case "maxDrawdown":
      return `Largest fall from a previous peak to a later low within the ${window}.`;
    case "sharpe":
      return `Excess return per unit of volatility, risk-free rate ${(c.riskFreeAnnual * 100).toFixed(1)}% a year.`;
    case "sortino":
      return "Like Sharpe, but divides by downside volatility only, so upside swings are not penalised.";
    case "skewness":
      return "Asymmetry of daily returns. Negative = large losses more common than large gains.";
    case "kurtosis":
      return "Excess kurtosis: fatness of the tails versus a normal distribution (0 = normal).";
    case "trackingError":
      return `Annualised volatility of the return difference versus ${c.benchmark}.`;
    case "diversificationRatio":
      return "Weighted average of holding volatilities divided by portfolio volatility. Above 1 = diversification at work.";
    case "avgCorrelation":
      return "Average correlation across all pairs of holdings. Lower = more diversification.";
    case "calmar":
      return "Annualised return divided by the size of the maximum drawdown.";
    case "kupiec":
      return "Kupiec test: are VaR breaches as frequent as the confidence level implies? p < 0.05 = model rejected.";
    case "basis":
      return "Risk pages: constant target weights (rebalanced daily) on a €1M-style notional. The Portfolio page uses buy-and-hold instead.";
    case "portfolioBasis":
      return "Bought once at target weights on the first date of the five-year history, then held: no rebalancing, so weights drift. Dividends are reinvested (adjusted prices).";
    case "cagr":
      return "Compound annual growth rate since inception: the constant yearly return that turns the amount invested into today's value (actual days / 365).";
    case "drift":
      return "Today's weight minus the target weight, in percentage points: how far buy-and-hold has moved the holding from where it started.";
    case "xirr":
      return "Money-weighted return (XIRR): the yearly rate that makes the value of every payment in equal the final value. It rewards good timing of the savings plan.";
    case "twr":
      return "Time-weighted return: the portfolio's own growth with every payment stripped out, so it ignores how much was invested and when.";
    case "worstMonth":
      return "Worst calendar month on the time-weighted index, so a payment in that month cannot hide the loss.";
    case "pairCorrelation":
      return `Correlation of the two holdings' daily EUR returns over the ${window}.`;
    case "pairBeta":
      return "Slope of the fitted line: the first holding's average daily move per 1% move of the second.";
    case "rSquared":
      return "Share of the first holding's daily variance explained by the second (correlation²).";
  }
}
