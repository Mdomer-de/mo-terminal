// Assemble a full risk report in the browser from the dataset. Mirrors
// engine/risk/report.py build_risk_report() field for field; switching lookback, beta method,
// notional or risk-free rate recomputes locally with no network round trip.

import type { BetaMethod, Dataset, HoldingRisk, LookbackYears, MonteCarlo, RiskReport, VarRow } from "../types";
import { DAYS_PER_YEAR, daysBetween } from "./positions";
import * as q from "./risk";

export const CONFIDENCES = [0.95, 0.99] as const;
export const LONG_HORIZON_DAYS = 10;
export const MC_SIMULATIONS = 50_000;
export const MC_DOF = 5;
export const ROLLING_VOL_WINDOW = 63;
export const ROLLING_BETA_WINDOW = 126;
export const ROLLING_VAR_WINDOW = 250;
export const EWMA_LAMBDA = 0.94;

export interface ReportSettings {
  lookbackYears: LookbackYears;
  betaMethod: BetaMethod;
  notionalEur: number;
  /** Annual rate as a decimal; null = average €STR over the lookback. */
  riskFreeAnnual: number | null;
}

/** Returns for one lookback: the dataset slice from the window start to the last complete trading
 *  day (same as the engine). A day still in progress counts in today's value, never in a risk. */
export interface LookbackData {
  dates: string[]; // return dates
  tickers: string[];
  weights: number[];
  assets: number[][]; // one return column per holding
  portfolio: number[];
  benchmark: number[];
  /** Calendar days behind the returns. */
  days: number;
  /** Daily returns a year of this window has. */
  perYear: number;
  /** The latest prices, and their change in one day. */
  latest: Record<string, { price: number; change: number }>;
}

/** Where the risk figures stop in `ds.dates`: just after the last complete trading day. */
function riskEnd(ds: Dataset): number {
  const end = ds.risk_end;
  const next = end ? ds.dates.findIndex((d) => d > end) : -1;
  return next < 0 ? ds.dates.length : next;
}

const pctChange = (p: readonly number[]) => p.slice(1).map((v, i) => v / p[i] - 1);

export function sliceLookback(ds: Dataset, years: LookbackYears): LookbackData {
  const window = ds.windows.find((w) => w.years === years);
  if (!window) throw new Error(`No usable ${years}-year price history for this portfolio.`);
  const from = ds.dates.findIndex((d) => d >= window.start);
  const to = riskEnd(ds);
  const returnsOf = (t: string) => pctChange(ds.prices[t].slice(from, to));
  const assets = ds.tickers.map(returnsOf);
  const weights = ds.tickers.map((t) => ds.weights[t]);
  const n = assets.length ? assets[0].length : 0;
  const days = daysBetween(ds.dates[from], ds.dates[to - 1]);
  const portfolio = Array.from({ length: n }, (_, i) => assets.reduce((s, col, j) => s + col[i] * weights[j], 0));
  return {
    dates: ds.dates.slice(from + 1, to),
    tickers: ds.tickers,
    weights,
    assets,
    portfolio,
    benchmark: returnsOf(ds.benchmark),
    days,
    perYear: (n * DAYS_PER_YEAR) / days,
    latest: Object.fromEntries(
      ds.tickers.map((t) => {
        const [before, price] = ds.prices[t].slice(-2);
        return [t, { price, change: price / before - 1 }];
      }),
    ),
  };
}

/** Weight per ticker; they need not add up to 1. */
export type Weights = Record<string, number>;

/** The same slice at other weights than the dataset's own. */
export function sliceAtWeights(ds: Dataset, years: LookbackYears, weights: Weights): LookbackData {
  const total = ds.tickers.reduce((s, t) => s + (weights[t] ?? 0), 0);
  const scaled = Object.fromEntries(ds.tickers.map((t) => [t, (weights[t] ?? 0) / total]));
  return sliceLookback({ ...ds, weights: scaled }, years);
}

/** Average €STR over a lookback's return dates (engine/data/rates.py RiskFree.average), or
 *  null when the dataset carries no rates. */
export function averageEstr(ds: Dataset, years: LookbackYears): number | null {
  const window = ds.windows.find((w) => w.years === years);
  const rates = ds.risk_free?.rates;
  if (!window || !rates || rates.length !== ds.dates.length) return null;
  const from = ds.dates.findIndex((d) => d >= window.start);
  return q.mean(rates.slice(from + 1, riskEnd(ds)));
}

const finite = (x: number): number | null => (Number.isFinite(x) ? x : null);

function varRows(r: number[], s: ReportSettings, mc: MonteCarlo | null, mcPending: boolean): VarRow[] {
  const mu = q.mean(r);
  const sigma = q.std(r);
  const skew = q.skewness(r);
  const kurt = q.excessKurtosis(r);
  const rows: VarRow[] = [];
  for (const c of CONFIDENCES) {
    const mcEst = mc?.estimates.find((e) => e.confidence === c) ?? null;
    const estimates: [string, number | null, number | null, boolean][] = [
      ["Historical", q.historicalVar(r, c), q.historicalCvar(r, c), false],
      ["Parametric (normal)", q.parametricVar(mu, sigma, c), q.parametricCvar(mu, sigma, c), false],
      ["Cornish-Fisher", q.cornishFisherVar(mu, sigma, skew, kurt, c), null, false],
      [`Monte Carlo (t, ${MC_DOF} df)`, mcEst?.var_1d ?? null, mcEst?.cvar_1d ?? null, mcEst === null && mcPending],
    ];
    for (const [method, v, cv, pending] of estimates) {
      rows.push({
        method,
        confidence: c,
        var_1d: v,
        cvar_1d: cv,
        var_10d: v === null ? null : q.scaleToHorizon(v, LONG_HORIZON_DAYS),
        var_1d_eur: v === null ? null : v * s.notionalEur,
        cvar_1d_eur: cv === null ? null : cv * s.notionalEur,
        ...(pending ? { pending: true } : {}),
      });
    }
  }
  return rows;
}

function holdingRows(ds: Dataset, d: LookbackData, m: BetaMethod): HoldingRisk[] {
  const rows = d.tickers.map((t, i) => {
    const r = d.assets[i];
    return {
      ticker: t,
      weight: d.weights[i],
      currency: ds.currencies[t],
      source: ds.sources[t] ?? "live",
      last_price_eur: d.latest[t].price,
      day_change: d.latest[t].change,
      period_return: q.totalReturn(r),
      annualized_volatility: q.annualizedVolatility(r, d.perYear),
      beta: finite(q.beta(r, d.benchmark, d.dates, m)),
      var_95: q.historicalVar(r, 0.95),
      last_move: ds.last_moves?.[t],
    };
  });
  return rows.sort((a, b) => b.weight - a.weight); // stable: ties keep portfolio order
}

/** Full risk report. `mc` fills the Monte Carlo rows (computed on the server); while it is
 *  on its way (`mcPending`) those rows are flagged pending, otherwise left empty. */
export function buildRiskReport(
  ds: Dataset,
  s: ReportSettings,
  mc: MonteCarlo | null = null,
  mcPending = mc === null,
): RiskReport {
  const d = sliceLookback(ds, s.lookbackYears);
  const r = d.portfolio;
  const b = d.benchmark;
  const m = s.betaMethod;
  const estr = averageEstr(ds, s.lookbackYears);
  const rf = s.riskFreeAnnual ?? estr ?? 0;
  const dd = q.maxDrawdown(r, d.dates);
  const ewma = q.ewmaVolatility(r, d.perYear, EWMA_LAMBDA);
  const corr = q.correlationMatrix(d.assets, d.dates, m);

  const rollingVars = q.rollingHistoricalVars(r, CONFIDENCES, ROLLING_VAR_WINDOW);
  const backtests =
    r.length > ROLLING_VAR_WINDOW + 20
      ? CONFIDENCES.map((c, i) => ({ confidence: c, ...q.backtestForecasts(r, rollingVars[i], c, ROLLING_VAR_WINDOW) }))
      : [];

  const series = (xs: number[]) => xs.map(finite);
  const window = ds.windows.find((w) => w.years === s.lookbackYears);

  return {
    as_of: ds.as_of,
    start: d.dates[0],
    end: d.dates[d.dates.length - 1],
    observations: r.length,
    benchmark: ds.benchmark,
    base_currency: ds.base_currency,
    data_source: ds.data_source,
    settings: {
      notional_eur: s.notionalEur,
      risk_free_annual: rf,
      risk_free_source: s.riskFreeAnnual != null ? "manual" : estr != null ? "estr" : "missing",
      ewma_lambda: EWMA_LAMBDA,
      mc_simulations: MC_SIMULATIONS,
      mc_dof: MC_DOF,
      rolling_vol_window: ROLLING_VOL_WINDOW,
      rolling_beta_window: ROLLING_BETA_WINDOW,
      rolling_var_window: ROLLING_VAR_WINDOW,
      beta_method: m,
    },
    kpis: {
      total_return: q.totalReturn(r),
      annualized_return: q.annualizedReturn(r, d.days),
      annualized_volatility: q.annualizedVolatility(r, d.perYear),
      ewma_volatility: ewma[ewma.length - 1],
      beta: finite(q.beta(r, b, d.dates, m)),
      beta_by_method: {
        daily: finite(q.beta(r, b, d.dates, "daily")),
        weekly: finite(q.beta(r, b, d.dates, "weekly")),
        dimson: finite(q.beta(r, b, d.dates, "dimson")),
      },
      correlation_to_benchmark: finite(q.correlation(r, b, d.dates, m)),
      tracking_error: finite(q.trackingError(r, b, d.dates, m, d.perYear)),
      sharpe: finite(q.sharpeRatio(r, d.perYear, rf)),
      sortino: finite(q.sortinoRatio(r, d.perYear, rf)),
      max_drawdown: dd.max_drawdown,
      current_drawdown: dd.current_drawdown,
      var_95: q.historicalVar(r, 0.95),
      cvar_95: q.historicalCvar(r, 0.95),
      var_99: q.historicalVar(r, 0.99),
      diversification_ratio: finite(q.diversificationRatio(d.assets, d.weights)),
      average_correlation: finite(q.averagePairwiseCorrelation(corr)),
      skewness: q.skewness(r),
      excess_kurtosis: q.excessKurtosis(r),
    },
    var_table: varRows(r, s, mc, mcPending),
    backtests,
    holdings: holdingRows(ds, d, m),
    drawdown: dd,
    histogram: q.histogram(r),
    correlation: { labels: d.tickers, matrix: corr },
    timeseries: {
      dates: d.dates,
      series: {
        portfolio: series(q.wealthIndex(r).map((w) => w * 100)),
        benchmark: series(q.wealthIndex(b).map((w) => w * 100)),
        drawdown: series(q.drawdownSeries(r)),
        benchmark_drawdown: series(q.drawdownSeries(b)),
        rolling_vol: series(q.rollingVolatility(r, d.perYear, ROLLING_VOL_WINDOW)),
        ewma_vol: series(ewma),
        rolling_beta: series(q.rollingBeta(r, b, d.dates, ROLLING_BETA_WINDOW, m)),
        rolling_var_95: series(rollingVars[0]),
        daily_return: series(r),
      },
    },
    issues: window?.issues ?? [],
  };
}
