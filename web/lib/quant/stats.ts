// Statistical primitives, ported from numpy / scipy / pandas so browser results match the
// Python engine (engine/risk) to within 1e-6. Every function mirrors one reference routine;
// the cross-check tests in web/lib/quant/__tests__ compare them on the same data.

export type Vec = readonly number[];

export function sum(xs: Vec): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}

export function mean(xs: Vec): number {
  return xs.length === 0 ? NaN : sum(xs) / xs.length;
}

/** Variance with `ddof` (numpy/pandas two-pass: mean first, then squared deviations). */
export function variance(xs: Vec, ddof = 1): number {
  const n = xs.length;
  if (n - ddof <= 0) return NaN;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) * (x - m);
  return s / (n - ddof);
}

export function std(xs: Vec, ddof = 1): number {
  return Math.sqrt(variance(xs, ddof));
}

/** Sample covariance (np.cov(a, b, ddof=1)[0, 1]). */
export function cov(a: Vec, b: Vec): number {
  const n = a.length;
  if (n < 2) return NaN;
  const ma = mean(a);
  const mb = mean(b);
  let s = 0;
  for (let i = 0; i < n; i++) s += (a[i] - ma) * (b[i] - mb);
  return s / (n - 1);
}

/** Pearson correlation (pandas DataFrame.corr). */
export function pearson(a: Vec, b: Vec): number {
  const n = a.length;
  if (n < 2) return NaN;
  const ma = mean(a);
  const mb = mean(b);
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    sab += da * db;
    saa += da * da;
    sbb += db * db;
  }
  const denom = Math.sqrt(saa * sbb);
  return denom === 0 ? NaN : Math.max(-1, Math.min(1, sab / denom));
}

/** Quantile with linear interpolation (numpy default, pandas rolling default). */
export function quantile(xs: Vec, q: number): number {
  return sortedQuantile(xs.filter(Number.isFinite).sort((x, y) => x - y), q);
}

/** Linear-interpolation quantile of an already ascending-sorted array. */
export function sortedQuantile(s: Vec, q: number): number {
  if (s.length === 0) return NaN;
  const h = (s.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.min(lo + 1, s.length - 1);
  const t = h - lo;
  // numpy's _lerp: symmetric form for t >= 0.5 keeps results monotone and exact at t = 1
  return t >= 0.5 ? s[hi] - (s[hi] - s[lo]) * (1 - t) : s[lo] + (s[hi] - s[lo]) * t;
}

/** Biased sample skewness (scipy.stats.skew, bias=True). */
export function skewness(xs: Vec): number {
  const m = mean(xs);
  let m2 = 0;
  let m3 = 0;
  for (const x of xs) {
    const d = x - m;
    m2 += d * d;
    m3 += d * d * d;
  }
  m2 /= xs.length;
  m3 /= xs.length;
  return m2 === 0 ? NaN : m3 / m2 ** 1.5;
}

/** Biased excess kurtosis (scipy.stats.kurtosis, fisher=True, bias=True). */
export function excessKurtosis(xs: Vec): number {
  const m = mean(xs);
  let m2 = 0;
  let m4 = 0;
  for (const x of xs) {
    const d2 = (x - m) * (x - m);
    m2 += d2;
    m4 += d2 * d2;
  }
  m2 /= xs.length;
  m4 /= xs.length;
  return m2 === 0 ? NaN : m4 / (m2 * m2) - 3;
}

/** Index of the first element >= x in an ascending array (binary search). */
export function lowerBound(s: Vec, x: number): number {
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (s[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Quantiles of every trailing window (ending at t, inclusive) via one sliding sorted window:
 *  O(n * window) instead of re-sorting each window. NaN until the window is full. */
export function rollingQuantiles(xs: Vec, window: number, qs: readonly number[]): number[][] {
  const out = qs.map(() => new Array<number>(xs.length).fill(NaN));
  const sorted: number[] = [];
  xs.forEach((x, t) => {
    sorted.splice(lowerBound(sorted, x), 0, x);
    if (t >= window) sorted.splice(lowerBound(sorted, xs[t - window]), 1);
    if (t + 1 >= window) qs.forEach((q, i) => (out[i][t] = sortedQuantile(sorted, q)));
  });
  return out;
}

// --- Normal distribution -------------------------------------------------------------------

const LOG_SQRT_2PI = 0.9189385332046728;

export function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x - LOG_SQRT_2PI);
}

/** Standard normal CDF; absolute error ~1e-15 (Marsaglia 2004, "Evaluating the Normal
 *  Distribution", J. Stat. Software 11(4)). */
export function normCdf(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x < -8) return 0;
  if (x > 8) return 1;
  let s = x;
  let t = 0;
  let b = x;
  const q = x * x;
  let i = 1;
  while (s !== t) {
    t = s;
    i += 2;
    b *= q / i;
    s = t + b;
  }
  return 0.5 + s * Math.exp(-0.5 * q - LOG_SQRT_2PI);
}

const A = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
const B = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
const C = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
const D = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
const P_LOW = 0.02425;

/** Standard normal quantile: Acklam's rational approximation refined by one Halley step
 *  against the accurate CDF, giving full double precision (matches scipy.stats.norm.ppf). */
export function normPpf(p: number): number {
  if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
  let x: number;
  if (p < P_LOW) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5]) / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1);
  } else if (p <= 1 - P_LOW) {
    const q = p - 0.5;
    const r = q * q;
    x = ((((((A[0] * r + A[1]) * r + A[2]) * r + A[3]) * r + A[4]) * r + A[5]) * q) / (((((B[0] * r + B[1]) * r + B[2]) * r + B[3]) * r + B[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5]) / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1);
  }
  for (let k = 0; k < 2; k++) {
    const e = normCdf(x) - p;
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
    x -= u / (1 + (x * u) / 2);
  }
  return x;
}

/** Upper tail of the chi-square distribution with one degree of freedom (scipy chi2.sf). */
export function chi2Sf1(x: number): number {
  return x <= 0 ? 1 : 2 * normCdf(-Math.sqrt(x));
}

/** Binomial CDF P(X <= k) for X ~ Bin(n, p) (scipy.stats.binom.cdf), by pmf recursion. */
export function binomCdf(k: number, n: number, p: number): number {
  if (k < 0) return 0;
  if (k >= n) return 1;
  let pmf = Math.pow(1 - p, n);
  let total = pmf;
  const ratio = p / (1 - p);
  for (let i = 0; i < k; i++) {
    pmf *= ((n - i) / (i + 1)) * ratio;
    total += pmf;
  }
  return Math.min(total, 1);
}

// --- Linear algebra ------------------------------------------------------------------------

/** Solve a small linear system by Gaussian elimination with partial pivoting.
 *  Returns null when the matrix is (numerically) singular, like a rank-deficient lstsq. */
export function solve(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const m = matrix.map((row, i) => [...row, rhs[i]]);
  const scale = Math.max(...m.map((row, i) => Math.abs(row[i])));
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (!(Math.abs(m[pivot][col]) > 1e-12 * scale)) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = col + 1; r < n; r++) {
      const f = m[r][col] / m[col][col];
      for (let c = col; c <= n; c++) m[r][c] -= f * m[col][c];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r][n];
    for (let c = r + 1; c < n; c++) s -= m[r][c] * x[c];
    x[r] = s / m[r][r];
  }
  return x;
}
