// Risk models, ported one-for-one from engine/risk (volatility, var, drawdown,
// market_sensitivity, correlation, rolling). Python is the reference implementation; see
// METHODOLOGY.md for the formulas and lib/quant/__tests__ for the cross-check.

import { binomCdf, chi2Sf1, cov, excessKurtosis, mean, normCdf, normPdf, normPpf, pearson, quantile, rollingQuantiles, skewness, solve, std, variance, type Vec } from "./stats";
import type { BetaMethod } from "../types";
import { annualise, daysBetween } from "./positions";

export const WEEKS_PER_YEAR = 52;
export const DIMSON_LAGS = 1;

// --- Volatility & performance --------------------------------------------------------------
// `perYear` is the number of daily returns a year of the window really has (report.ts
// sliceLookback), as in engine/annual.py: about 260 with German and US shares.

export function annualizedVolatility(r: Vec, perYear: number): number {
  return r.length < 2 ? NaN : std(r) * Math.sqrt(perYear);
}

/** RiskMetrics EWMA variance: s2_t = lam s2_{t-1} + (1 - lam) r_t^2, seeded with r_0^2. */
export function ewmaVolatility(r: Vec, perYear: number, lam = 0.94): number[] {
  const out: number[] = [];
  let v = 0;
  r.forEach((x, t) => {
    v = t === 0 ? x * x : lam * v + (1 - lam) * x * x;
    out.push(Math.sqrt(v * perYear));
  });
  return out;
}

export function totalReturn(r: Vec): number {
  let g = 1;
  for (const x of r) g *= 1 + x;
  return g - 1;
}

/** Compound yearly growth over `days` calendar days. */
export function annualizedReturn(r: Vec, days: number): number {
  return r.length === 0 ? NaN : annualise(1 + totalReturn(r), days);
}

export function sharpeRatio(r: Vec, perYear: number, riskFreeAnnual = 0): number {
  const x = r.map((v) => v - riskFreeAnnual / perYear);
  const sd = std(x);
  return x.length < 2 || sd === 0 ? NaN : (mean(x) / sd) * Math.sqrt(perYear);
}

export function sortinoRatio(r: Vec, perYear: number, riskFreeAnnual = 0): number {
  const x = r.map((v) => v - riskFreeAnnual / perYear);
  const downside = Math.sqrt(mean(x.map((v) => Math.min(v, 0) ** 2)));
  return x.length < 2 || downside === 0 ? NaN : (mean(x) / downside) * Math.sqrt(perYear);
}

// --- Value at Risk -------------------------------------------------------------------------

export const historicalVar = (r: Vec, c: number): number => -quantile(r, 1 - c);

export function historicalCvar(r: Vec, c: number): number {
  const threshold = quantile(r, 1 - c);
  return -mean(r.filter((x) => x <= threshold));
}

export const parametricVar = (mu: number, sigma: number, c: number): number =>
  -(mu + sigma * normPpf(1 - c));

export function parametricCvar(mu: number, sigma: number, c: number): number {
  const z = normPpf(c);
  return (sigma * normPdf(z)) / (1 - c) - mu;
}

export function cornishFisherVar(mu: number, sigma: number, s: number, k: number, c: number): number {
  const z = normPpf(1 - c);
  const zcf = z + ((z ** 2 - 1) * s) / 6 + ((z ** 3 - 3 * z) * k) / 24 - ((2 * z ** 3 - 5 * z) * s ** 2) / 36;
  return -(mu + sigma * zcf);
}

export const scaleToHorizon = (oneDay: number, days: number): number => oneDay * Math.sqrt(days);

export interface Backtest {
  observations: number;
  exceptions: number;
  expected: number;
  p_value: number;
  zone: "green" | "yellow" | "red";
}

export function kupiecPof(exceptions: number, n: number, c: number): { lr: number; p: number } {
  if (n === 0) return { lr: NaN, p: NaN };
  const p = 1 - c;
  const phat = exceptions / n;
  const loglik = (prob: number) =>
    (exceptions < n ? (n - exceptions) * Math.log(1 - prob) : 0) + (exceptions > 0 ? exceptions * Math.log(prob) : 0);
  const lr = Math.max(-2 * (loglik(p) - (phat > 0 && phat < 1 ? loglik(phat) : 0)), 0);
  return { lr, p: chi2Sf1(lr) };
}

export function baselZone(exceptions: number, n: number, c: number): Backtest["zone"] {
  const cumulative = binomCdf(exceptions, n, 1 - c);
  return cumulative < 0.95 ? "green" : cumulative < 0.9999 ? "yellow" : "red";
}

/** Kupiec/Basel backtest of a VaR forecast series: forecasts[t] is the VaR estimated from the
 *  window ending on day t, so it is tested against the loss on day t + 1. */
export function backtestForecasts(r: Vec, forecasts: Vec, c: number, window: number): Backtest {
  let exceptions = 0;
  for (let t = window; t < r.length; t++) if (-r[t] > forecasts[t - 1]) exceptions++;
  const n = r.length - window;
  return {
    observations: n,
    exceptions,
    expected: n * (1 - c),
    p_value: kupiecPof(exceptions, n, c).p,
    zone: baselZone(exceptions, n, c),
  };
}

export const backtestHistoricalVar = (r: Vec, c: number, window: number): Backtest =>
  backtestForecasts(r, rollingHistoricalVar(r, c, window), c, window);

// --- Drawdown ------------------------------------------------------------------------------

export function wealthIndex(r: Vec): number[] {
  let w = 1;
  return r.map((x) => (w *= 1 + (Number.isFinite(x) ? x : 0)));
}

export function drawdownSeries(r: Vec): number[] {
  let peak = 1;
  return wealthIndex(r).map((w) => {
    peak = Math.max(peak, w);
    return w / peak - 1;
  });
}

export interface DrawdownStats {
  max_drawdown: number;
  peak_date: string | null;
  trough_date: string | null;
  recovery_date: string | null;
  duration_days: number | null;
  current_drawdown: number;
}

const DAY_MS = 86_400_000;

export function maxDrawdown(r: Vec, dates: readonly string[]): DrawdownStats {
  const dd = drawdownSeries(r);
  const worst = Math.min(...dd);
  if (dd.length === 0 || worst >= 0) {
    return { max_drawdown: 0, peak_date: null, trough_date: null, recovery_date: null, duration_days: null, current_drawdown: 0 };
  }
  const trough = dd.indexOf(worst);
  const wealth = wealthIndex(r);
  const peakLevel = Math.max(Math.max(...wealth.slice(0, trough + 1)), 1);
  let peak: number | null = null;
  for (let i = 0; i <= trough; i++) if (wealth[i] >= peakLevel) peak = i;
  let recovery: number | null = null;
  for (let i = trough; i < wealth.length; i++) {
    if (wealth[i] >= peakLevel) {
      recovery = i;
      break;
    }
  }
  const start = dates[peak ?? 0];
  return {
    max_drawdown: worst,
    peak_date: peak === null ? null : dates[peak],
    trough_date: dates[trough],
    recovery_date: recovery === null ? null : dates[recovery],
    duration_days: recovery === null ? null : daysBetween(start, dates[recovery]),
    current_drawdown: dd[dd.length - 1],
  };
}

// --- Weekly returns ------------------------------------------------------------------------

/** Friday on or after an ISO date (pandas "W-FRI" bin label). */
export function weekEndingFriday(iso: string): string {
  const t = Date.parse(iso);
  const dow = new Date(t).getUTCDay();
  return new Date(t + ((5 - dow + 7) % 7) * DAY_MS).toISOString().slice(0, 10);
}

const weekLabelCache = new WeakMap<readonly string[], string[]>();

/** Week-ending Friday of every date, cached per dates array (computed once per lookback). */
function weekLabels(dates: readonly string[]): string[] {
  let labels = weekLabelCache.get(dates);
  if (!labels) weekLabelCache.set(dates, (labels = dates.map(weekEndingFriday)));
  return labels;
}

/** Compound daily simple returns into Friday-ending weekly returns (several columns at once). */
export function toWeekly(dates: readonly string[], columns: readonly Vec[]): { labels: string[]; columns: number[][] } {
  const labels: string[] = [];
  const sums = columns.map(() => [] as number[]);
  const byDay = weekLabels(dates);
  dates.forEach((_, i) => {
    const label = byDay[i];
    if (labels[labels.length - 1] !== label) {
      labels.push(label);
      sums.forEach((s) => s.push(0));
    }
    columns.forEach((col, j) => (sums[j][sums[j].length - 1] += Math.log1p(col[i])));
  });
  return { labels, columns: sums.map((s) => s.map((v) => Math.expm1(v))) };
}

// --- Benchmark sensitivity -----------------------------------------------------------------

function pairFor(a: Vec, b: Vec, dates: readonly string[], m: BetaMethod): [Vec, Vec] {
  if (m !== "weekly") return [a, b];
  const w = toWeekly(dates, [a, b]).columns;
  return [w[0], w[1]];
}

function crossCov(a: Vec, b: Vec, lag: number): number {
  if (lag > 0) return cov(a.slice(0, -lag), b.slice(lag));
  if (lag < 0) return cov(a.slice(-lag), b.slice(0, lag));
  return cov(a, b);
}

export function dimsonCovariance(a: Vec, b: Vec, lags = DIMSON_LAGS): number {
  let s = 0;
  for (let k = -lags; k <= lags; k++) s += crossCov(a, b, k);
  return s;
}

/** Sum of slopes regressing a_t on b_{t-1}, b_t, b_{t+1} (Dimson 1979), via normal equations.
 *  `from`/`to` select a window without copying (used by the rolling version). */
export function dimsonBeta(a: Vec, b: Vec, lags = DIMSON_LAGS, from = 0, to = a.length): number {
  const n = to - from - 2 * lags;
  if (n < 2 * lags + 3) return NaN;
  const k = 2 * lags + 2;
  const xtx = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const xty = new Array<number>(k).fill(0);
  const row = new Array<number>(k).fill(1);
  for (let t = from + lags; t < to - lags; t++) {
    for (let j = -lags; j <= lags; j++) row[j + lags + 1] = b[t + j];
    for (let i = 0; i < k; i++) {
      xty[i] += row[i] * a[t];
      for (let j = i; j < k; j++) xtx[i][j] += row[i] * row[j];
    }
  }
  for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) xtx[i][j] = xtx[j][i];
  const coef = solve(xtx, xty);
  return coef === null ? NaN : coef.slice(1).reduce((s, v) => s + v, 0);
}

export function beta(a: Vec, b: Vec, dates: readonly string[], m: BetaMethod): number {
  const [x, y] = pairFor(a, b, dates, m);
  if (x.length < 2) return NaN;
  if (m === "dimson") return dimsonBeta(x, y);
  const v = variance(y);
  return v === 0 ? NaN : cov(x, y) / v;
}

export function correlation(a: Vec, b: Vec, dates: readonly string[], m: BetaMethod): number {
  const [x, y] = pairFor(a, b, dates, m);
  if (x.length < 3) return NaN;
  const sd = std(x) * std(y);
  if (sd === 0) return NaN;
  const c = m === "dimson" ? dimsonCovariance(x, y) : cov(x, y);
  return Math.max(-1, Math.min(1, c / sd));
}

/** Daily returns scale with `perYear`, weekly ones always with 52. */
export function trackingError(a: Vec, b: Vec, dates: readonly string[], m: BetaMethod, perYear: number): number {
  const [x, y] = pairFor(a, b, dates, m);
  if (x.length < 3) return NaN;
  const v =
    m === "dimson"
      ? variance(x) + variance(y) - 2 * dimsonCovariance(x, y)
      : variance(x.map((v2, i) => v2 - y[i]));
  return Math.sqrt(Math.max(v, 0)) * Math.sqrt(m === "weekly" ? WEEKS_PER_YEAR : perYear);
}

// --- Correlation structure -----------------------------------------------------------------

export function correlationMatrix(columns: readonly Vec[], dates: readonly string[], m: BetaMethod): number[][] {
  const k = columns.length;
  if (m === "weekly") {
    const w = toWeekly(dates, columns).columns;
    return w.map((a) => w.map((b) => pearson(a, b)));
  }
  if (m === "daily" || dates.length < 3) return columns.map((a) => columns.map((b) => pearson(a, b)));
  const n = dates.length;
  const x = columns.map((col) => {
    const mu = mean(col);
    return col.map((v) => v - mu);
  });
  const g0 = (i: number, j: number) => x[i].reduce((s, v, t) => s + v * x[j][t], 0) / (n - 1);
  const g1 = (i: number, j: number) => {
    let s = 0;
    for (let t = 1; t < n; t++) s += x[i][t] * x[j][t - 1];
    return s / (n - 1);
  };
  const sd = x.map((_, i) => Math.sqrt(g0(i, i)));
  return Array.from({ length: k }, (_, i) =>
    Array.from({ length: k }, (_, j) => {
      if (i === j) return 1;
      const c = (g0(i, j) + g1(i, j) + g1(j, i)) / (sd[i] * sd[j]);
      return Number.isFinite(c) ? Math.max(-1, Math.min(1, c)) : NaN;
    }),
  );
}

export function averagePairwiseCorrelation(matrix: number[][]): number {
  const n = matrix.length;
  if (n < 2) return NaN;
  let s = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) s += matrix[i][j];
  return s / (n * (n - 1));
}

/** Weighted average standalone vol / portfolio vol (Choueifaty & Coignard 2008). */
export function diversificationRatio(columns: readonly Vec[], weights: Vec): number {
  const k = columns.length;
  const c = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => cov(columns[i], columns[j])));
  let pv = 0;
  let wsd = 0;
  for (let i = 0; i < k; i++) {
    wsd += weights[i] * Math.sqrt(c[i][i]);
    for (let j = 0; j < k; j++) pv += weights[i] * c[i][j] * weights[j];
  }
  const vol = Math.sqrt(pv);
  return vol === 0 ? NaN : wsd / vol;
}

// --- Rolling metrics -----------------------------------------------------------------------

function rolling(n: number, window: number, f: (from: number, to: number) => number): number[] {
  return Array.from({ length: n }, (_, t) => (t + 1 < window ? NaN : f(t + 1 - window, t + 1)));
}

export const rollingVolatility = (r: Vec, perYear: number, window = 63): number[] =>
  rolling(r.length, window, (a, b) => std(r.slice(a, b)) * Math.sqrt(perYear));

/** Rolling historical VaR for several confidence levels from one sliding sorted window. */
export const rollingHistoricalVars = (r: Vec, confidences: readonly number[], window = 250): number[][] =>
  rollingQuantiles(r, window, confidences.map((c) => 1 - c)).map((qs) => qs.map((v) => -v));

export const rollingHistoricalVar = (r: Vec, c = 0.95, window = 250): number[] =>
  rollingHistoricalVars(r, [c], window)[0];

export function rollingBeta(a: Vec, b: Vec, dates: readonly string[], window: number, m: BetaMethod): number[] {
  if (m === "weekly") {
    const w = toWeekly(dates, [a, b]);
    const weeks = Math.max(Math.floor(window / 5), 8);
    const [wa, wb] = w.columns;
    const weekly = rolling(wa.length, weeks, (x, y) => cov(wa.slice(x, y), wb.slice(x, y)) / variance(wb.slice(x, y)));
    // carry each value forward from the Friday its week ends (no look-ahead)
    let j = -1;
    return dates.map((d) => {
      while (j + 1 < w.labels.length && w.labels[j + 1] <= d) j++;
      return j < 0 ? NaN : weekly[j];
    });
  }
  if (m === "dimson") return rolling(a.length, window, (x, y) => dimsonBeta(a, b, DIMSON_LAGS, x, y));
  return rolling(a.length, window, (x, y) => cov(a.slice(x, y), b.slice(x, y)) / variance(b.slice(x, y)));
}

// --- Distribution --------------------------------------------------------------------------

export interface Histogram {
  edges: number[];
  counts: number[];
  normal_density: number[];
}

/** numpy.histogram with uniform bins, plus the expected count per bin under a fitted normal. */
export function histogram(r: Vec, bins = 60): Histogram {
  const lo = Math.min(...r);
  const hi = Math.max(...r);
  const step = (hi - lo) / bins;
  const edges = Array.from({ length: bins + 1 }, (_, i) => i * step + lo);
  edges[bins] = hi;
  const counts = new Array<number>(bins).fill(0);
  for (const x of r) {
    let i = Math.trunc(((x - lo) / (hi - lo)) * bins);
    if (i === bins) i -= 1;
    if (x < edges[i]) i -= 1;
    else if (x >= edges[i + 1] && i !== bins - 1) i += 1;
    counts[i] += 1;
  }
  const mu = mean(r);
  const sigma = std(r);
  const cdf = edges.map((e) => normCdf((e - mu) / sigma));
  return { edges, counts, normal_density: cdf.slice(1).map((c, i) => (c - cdf[i]) * r.length) };
}

export { skewness, excessKurtosis, mean, std };
