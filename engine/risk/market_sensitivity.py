"""Sensitivity to the benchmark: beta, correlation, tracking error.

Daily returns of assets that close at different times (New York 22:00 CET vs. Amsterdam
17:30 CET) are not synchronous: news that moves a US stock after Europe closes only reaches a
European-listed benchmark the next day. Daily covariance therefore misses part of the true
co-movement and biases beta and correlation towards zero. Three estimators are offered:

- ``daily``  - plain OLS on daily returns (biased for asynchronous markets).
- ``weekly`` - OLS on compounded Friday-to-Friday returns; the one-day misalignment becomes
  small relative to a five-day return (default).
- ``dimson`` - Dimson (1979) aggregated-coefficients beta with one lag and one lead of the
  benchmark, ``r_a,t = a + b_-1 r_m,t-1 + b_0 r_m,t + b_+1 r_m,t+1 + e``, beta = sum of b.
  Correlation and tracking error use the matching lead/lag-adjusted covariance.
"""

from __future__ import annotations

import math
from typing import Literal, get_args

import numpy as np
import pandas as pd

BetaMethod = Literal["daily", "weekly", "dimson"]
BETA_METHODS: tuple[BetaMethod, ...] = get_args(BetaMethod)
DEFAULT_BETA_METHOD: BetaMethod = "weekly"
WEEKS_PER_YEAR = 52
DIMSON_LAGS = 1


def to_weekly(returns: pd.DataFrame) -> pd.DataFrame:
    """Compound daily simple returns into Friday-ending weekly returns (empty weeks dropped)."""
    index = pd.DatetimeIndex(returns.index)
    logs = pd.DataFrame(
        np.log1p(returns.to_numpy(dtype=float)), index=index, columns=returns.columns
    )
    weekly = logs.resample("W-FRI").sum(min_count=1)
    compounded = np.expm1(weekly.to_numpy(dtype=float))
    return pd.DataFrame(compounded, index=weekly.index, columns=weekly.columns).dropna(how="all")


def _aligned(asset: pd.Series, benchmark: pd.Series) -> pd.DataFrame:
    return pd.concat([asset, benchmark], axis=1, join="inner").dropna()


def _pair(asset: pd.Series, benchmark: pd.Series, method: BetaMethod) -> pd.DataFrame:
    pair = _aligned(asset, benchmark)
    return to_weekly(pair).dropna() if method == "weekly" else pair


def _cross_cov(a: np.ndarray, b: np.ndarray, lag: int) -> float:
    """Sample covariance of a_t with b_{t+lag} over the overlapping observations."""
    if lag > 0:
        a, b = a[:-lag], b[lag:]
    elif lag < 0:
        a, b = a[-lag:], b[:lag]
    if a.size < 2:
        return float("nan")
    return float(np.cov(a, b, ddof=1)[0, 1])


def dimson_covariance(a: np.ndarray, b: np.ndarray, lags: int = DIMSON_LAGS) -> float:
    """Covariance summed over leads and lags: sum_k Cov(a_t, b_{t+k}), k = -lags..lags."""
    return sum(_cross_cov(a, b, k) for k in range(-lags, lags + 1))


def dimson_beta_values(a: np.ndarray, b: np.ndarray, lags: int = DIMSON_LAGS) -> float:
    """Sum of slopes from regressing a_t on b_{t-lags}..b_{t+lags} (Dimson, 1979)."""
    n = a.size - 2 * lags
    if n < 2 * lags + 3:
        return float("nan")
    columns = [b[lags + k : lags + k + n] for k in range(-lags, lags + 1)]
    x = np.column_stack([np.ones(n), *columns])
    y = a[lags : lags + n]
    coef, _, rank, _ = np.linalg.lstsq(x, y, rcond=None)
    if rank < x.shape[1]:
        return float("nan")
    return float(coef[1:].sum())


def beta(asset: pd.Series, benchmark: pd.Series, method: BetaMethod = "daily") -> float:
    """Beta of ``asset`` to ``benchmark`` using the chosen estimator (see module docstring)."""
    pair = _pair(asset, benchmark, method)
    if len(pair) < 2:
        return float("nan")
    a, b = pair.iloc[:, 0].to_numpy(dtype=float), pair.iloc[:, 1].to_numpy(dtype=float)
    if method == "dimson":
        return dimson_beta_values(a, b)
    variance = float(np.var(b, ddof=1))
    if variance == 0:
        return float("nan")
    return float(np.cov(a, b, ddof=1)[0, 1]) / variance


def correlation(asset: pd.Series, benchmark: pd.Series, method: BetaMethod = "daily") -> float:
    pair = _pair(asset, benchmark, method)
    if len(pair) < 3:
        return float("nan")
    a, b = pair.iloc[:, 0].to_numpy(dtype=float), pair.iloc[:, 1].to_numpy(dtype=float)
    sd = float(np.std(a, ddof=1) * np.std(b, ddof=1))
    if sd == 0:
        return float("nan")
    cov = dimson_covariance(a, b) if method == "dimson" else float(np.cov(a, b, ddof=1)[0, 1])
    return float(np.clip(cov / sd, -1.0, 1.0))


def tracking_error(
    asset: pd.Series, benchmark: pd.Series, per_year: float, method: BetaMethod = "daily"
) -> float:
    """Annualised standard deviation of active (asset - benchmark) returns.

    ``per_year`` is the number of daily returns in a year; weekly returns always count 52.
    """
    pair = _pair(asset, benchmark, method)
    if len(pair) < 3:
        return float("nan")
    a, b = pair.iloc[:, 0].to_numpy(dtype=float), pair.iloc[:, 1].to_numpy(dtype=float)
    if method == "dimson":
        variance = float(np.var(a, ddof=1)) + float(np.var(b, ddof=1)) - 2 * dimson_covariance(a, b)
    else:
        variance = float(np.var(a - b, ddof=1))
    return math.sqrt(max(variance, 0.0)) * math.sqrt(
        WEEKS_PER_YEAR if method == "weekly" else per_year
    )
