"""Return and risk-adjusted performance statistics."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from engine.risk.volatility import TRADING_DAYS


def total_return(returns: pd.Series) -> float:
    return float(np.prod(1 + returns.dropna().to_numpy(dtype=float)) - 1)


def annualized_return(returns: pd.Series, periods: int = TRADING_DAYS) -> float:
    """Geometric (compound) annual growth rate."""
    r = returns.dropna()
    if r.empty:
        return float("nan")
    growth = float(np.prod(1 + r.to_numpy(dtype=float)))
    return float(growth ** (periods / r.size) - 1)


def sharpe_ratio(
    returns: pd.Series, risk_free_annual: float = 0.0, periods: int = TRADING_DAYS
) -> float:
    r = returns.dropna() - risk_free_annual / periods
    sd = float(r.std(ddof=1))
    if r.size < 2 or sd == 0:
        return float("nan")
    return float(r.mean()) / sd * math.sqrt(periods)


def sortino_ratio(
    returns: pd.Series, risk_free_annual: float = 0.0, periods: int = TRADING_DAYS
) -> float:
    """Excess return over downside deviation (target = risk-free rate)."""
    r = returns.dropna() - risk_free_annual / periods
    downside = float(np.sqrt(np.mean(np.minimum(r.to_numpy(), 0.0) ** 2)))
    if r.size < 2 or downside == 0:
        return float("nan")
    return float(r.mean()) / downside * math.sqrt(periods)
