// One-line definitions shown in tooltips. The single source for every explanation in the UI,
// filled in with the current method and lookback so a tooltip always describes the number
// on screen.

import { EXAMPLE_START } from "./site/example";
import type { BetaMethod, RiskFreeSource } from "./types";

export interface GlossaryContext {
  lookbackYears: number;
  betaMethod: BetaMethod;
  benchmark: string;
  /** The risk-free rate behind the Sharpe and Sortino on screen (from their report). */
  riskFree?: { annual: number; source: RiskFreeSource; start: string; end: string };
}

function describeRiskFree(rf: GlossaryContext["riskFree"]): string {
  if (!rf) return "";
  const rate = `${(rf.annual * 100).toFixed(2)}% a year`;
  if (rf.source === "manual") return ` Risk-free rate: ${rate}, set by hand.`;
  if (rf.source === "missing") return " Risk-free rate: 0%, because €STR is not available.";
  return ` Risk-free rate: ${rate}, the average €STR (euro overnight rate, ECB) from ${rf.start} to ${rf.end}.`;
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
  | "worstMonth"
  | "replayBasis"
  | "weightChoice"
  | "riskShare"
  | "tailShare"
  | "componentVar"
  | "marginalVar"
  | "varIfSold"
  | "worstPoint"
  | "driverShare"
  | "ownRisk"
  | "driverReturn"
  | "unexplained"
  | "driverLink"
  | "driversExplain"
  | "homeRegion"
  | "worstDayVsVar"
  | "estimatedShare"
  | "shareOfLoss"
  | "shockBasis"
  | "shockVsVar"
  | "borrowedShare"
  | "links"
  | "explained"
  | "modelCheck"
  | "newsBasis"
  | "newsLowest"
  | "backAbove"
  | "gainGone";

export function define(term: Term, c: GlossaryContext): string {
  const window = `${c.lookbackYears}-year lookback`;
  switch (term) {
    case "return":
      return `Compound yearly return over the ${window}, in EUR, by calendar time (actual days / 365).`;
    case "volatility":
      return `Annualised standard deviation of daily returns (× √ of the trading days a year in this window, about 260 with German and US shares), ${window}.`;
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
      return `Return above the risk-free rate per unit of volatility. Sortino counts downside volatility only.${describeRiskFree(c.riskFree)}`;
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
      return `Bought once at target weights on ${EXAMPLE_START}, or on the first later day with prices for every holding, then held: no rebalancing, so weights drift. Dividends are reinvested (adjusted prices).`;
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
    case "replayBasis":
      return "Bought on the day the US share market peaked, held without rebalancing until its low, in EUR. Dividends are reinvested. Past crises, not a forecast.";
    case "riskShare":
      return `How much of the portfolio's ups and downs (variance) this holding causes, ${window}. It counts how much the holding moves and how closely it follows the rest. Negative = it lowers the risk.`;
    case "tailShare":
      return "This holding's part of the average loss on the worst days (historical CVaR). It needs no bell curve, but rests on few days.";
    case "componentVar":
      return "Component VaR: the holding's share of the risk, in EUR. All parts add up to the parametric VaR.";
    case "marginalVar":
      return "How the parametric VaR changes when 1% of the portfolio's value is added to this holding as new money.";
    case "varIfSold":
      return "How the parametric VaR changes when the holding is turned into cash. The changes do not add up to the total: each sale also changes how the others cancel out.";
    case "driverShare":
      return "How much of the ups and downs (variance) this force causes: the holdings' links to it, times how the force moved together with the portfolio. All shares add up to 100%. Negative = it worked against the rest.";
    case "ownRisk":
      return "Ups and downs that no common force explains: news about the company itself. More holdings make it smaller.";
    case "driverReturn":
      return "The link to the force, times the force's own average return. An average of weekly returns, so it is a little higher than the annualised return in the RISK panel.";
    case "unexplained":
      return "What is left of the return after all forces (alpha), with its 95% range. It includes luck, hindsight and everything the model leaves out.";
    case "driverLink":
      return "How much the holding moves, in %, when the force returns 1% (interest rates: rise by 1 percentage point) and the other forces stand still.";
    case "driversExplain":
      return "R²: share of the holding's weekly ups and downs that all eight forces explain together.";
    case "homeRegion":
      return "The part of the world whose shares define the forces for this holding. For a security the terminal does not know, the region that fits best.";
    case "weightChoice":
      return "TARGET: the weights the risk pages use. TODAY: the weights the holdings have drifted to on the Portfolio page.";
    case "worstPoint":
      return "Lowest value during the crisis compared with the first day. It can fall on another day than the US market's low.";
    case "worstDayVsVar":
      return `Worst single day of the crisis divided by today's 1-day historical VaR 99% (${window}). 4× = that day lost four times what VaR calls a bad day.`;
    case "estimatedShare":
      return "Share of the portfolio without prices in this crisis. Those holdings are estimated from their home share index, scaled by their beta.";
    case "shareOfLoss":
      return "This holding's part of the total loss; all parts add up to 100%. Negative = it gained and cushioned the loss.";
    case "shockBasis":
      return "A sudden move, all at once: only the markets you set move. Each holding reacts through the links measured in its weekly returns over the last three years.";
    case "shockVsVar":
      return `The loss divided by today's 1-day historical VaR 99% (${window}). 5× = five times what VaR calls a bad day.`;
    case "borrowedShare":
      return "Share of the portfolio with less than a year of prices. Those holdings react like their home share index.";
    case "links":
      return "How much the holding moves, in %, when the market moves by 1% (interest rates: by 1 percentage point). A dash means there is no statistically clear link, so the market has no effect.";
    case "explained":
      return "R²: share of the holding's weekly moves that its links explain. The rest is the company's own news, which a market shock cannot show.";
    case "modelCheck":
      return "The model gets the real market moves of each past crisis. Its result stands next to what the same holdings really did. The gap shows how far a custom shock can be off.";
    case "newsBasis":
      return "Bought at the last close before the news and held without rebalancing, in EUR. Dividends are reinvested. The chart starts five trading days earlier.";
    case "newsLowest":
      return "Lowest daily close during the story compared with the last close before it.";
    case "backAbove":
      return "First daily close after the story that is higher than the last close before it.";
    case "gainGone":
      return "First daily close after the story that is no higher than the last close before it.";
    case "pairCorrelation":
      return `Correlation of the two holdings' daily EUR returns over the ${window}.`;
    case "pairBeta":
      return "Slope of the fitted line: the first holding's average daily move per 1% move of the second.";
    case "rSquared":
      return "Share of the first holding's daily variance explained by the second (correlation²).";
  }
}
