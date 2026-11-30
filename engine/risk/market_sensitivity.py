"""Sensitivity to the benchmark: beta, correlation, tracking error."""

from __future__ import annotations

import math

import pandas as pd

from engine.risk.volatility import TRADING_DAYS


def _aligned(asset: pd.Series, benchmark: pd.Series) -> pd.DataFrame:
    return pd.concat([asset, benchmark], axis=1, join="inner").dropna()


def beta(asset: pd.Series, benchmark: pd.Series) -> float:
    """OLS beta: Cov(r_a, r_b) / Var(r_b) on overlapping dates."""
    pair = _aligned(asset, benchmark)
    if len(pair) < 2:
        return float("nan")
    a, b = pair.iloc[:, 0], pair.iloc[:, 1]
    variance = float(b.var(ddof=1))
    if variance == 0:
        return float("nan")
    return float(a.cov(b, ddof=1)) / variance


def correlation(asset: pd.Series, benchmark: pd.Series) -> float:
    pair = _aligned(asset, benchmark)
    if len(pair) < 2:
        return float("nan")
    return float(pair.iloc[:, 0].corr(pair.iloc[:, 1]))


def tracking_error(asset: pd.Series, benchmark: pd.Series, periods: int = TRADING_DAYS) -> float:
    """Annualised standard deviation of active (asset - benchmark) returns."""
    pair = _aligned(asset, benchmark)
    if len(pair) < 2:
        return float("nan")
    active = pair.iloc[:, 0] - pair.iloc[:, 1]
    return float(active.std(ddof=1)) * math.sqrt(periods)
