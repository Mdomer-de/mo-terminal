"""Volatility estimators: sample (equal-weight) and EWMA (RiskMetrics)."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

TRADING_DAYS = 252
RISKMETRICS_LAMBDA = 0.94


def annualized_volatility(returns: pd.Series, periods: int = TRADING_DAYS) -> float:
    """Sample standard deviation of daily returns (ddof=1), scaled by sqrt(periods)."""
    clean = returns.dropna()
    if clean.size < 2:
        return float("nan")
    return float(clean.std(ddof=1)) * math.sqrt(periods)


def ewma_variance(returns: pd.Series, lam: float = RISKMETRICS_LAMBDA) -> pd.Series:
    """RiskMetrics EWMA daily variance.

    sigma2_t = lam * sigma2_{t-1} + (1 - lam) * r_t^2, seeded with sigma2_0 = r_0^2.
    The value at date t uses information up to and including t, i.e. it is the
    forecast for t+1.
    """
    if not 0 < lam < 1:
        raise ValueError("lambda must be in (0, 1)")
    r = returns.dropna().to_numpy(dtype=float)
    out = np.empty_like(r)
    if r.size == 0:
        return pd.Series(dtype=float)
    out[0] = r[0] ** 2
    for t in range(1, r.size):
        out[t] = lam * out[t - 1] + (1 - lam) * r[t] ** 2
    return pd.Series(out, index=returns.dropna().index, name="ewma_variance")


def ewma_volatility(
    returns: pd.Series, lam: float = RISKMETRICS_LAMBDA, periods: int = TRADING_DAYS
) -> pd.Series:
    """Annualised EWMA volatility path."""
    variance = ewma_variance(returns, lam)
    return pd.Series(
        np.sqrt(variance.to_numpy() * periods), index=variance.index, name="ewma_volatility"
    )
