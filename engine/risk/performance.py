"""Return and risk-adjusted performance statistics."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from engine.annual import annualise


def total_return(returns: pd.Series) -> float:
    return float(np.prod(1 + returns.dropna().to_numpy(dtype=float)) - 1)


def annualized_return(returns: pd.Series, days: int) -> float:
    """Geometric (compound) annual growth rate over ``days`` calendar days."""
    if returns.dropna().empty:
        return float("nan")
    return annualise(1 + total_return(returns), days)


def sharpe_ratio(returns: pd.Series, per_year: float, risk_free_annual: float = 0.0) -> float:
    r = returns.dropna() - risk_free_annual / per_year
    sd = float(r.std(ddof=1))
    if r.size < 2 or sd == 0:
        return float("nan")
    return float(r.mean()) / sd * math.sqrt(per_year)


def sortino_ratio(returns: pd.Series, per_year: float, risk_free_annual: float = 0.0) -> float:
    """Excess return over downside deviation (target = risk-free rate)."""
    r = returns.dropna() - risk_free_annual / per_year
    downside = float(np.sqrt(np.mean(np.minimum(r.to_numpy(), 0.0) ** 2)))
    if r.size < 2 or downside == 0:
        return float("nan")
    return float(r.mean()) / downside * math.sqrt(per_year)
