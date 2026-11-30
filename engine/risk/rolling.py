"""Rolling-window risk metrics."""

from __future__ import annotations

import math

import pandas as pd

from engine.risk.volatility import TRADING_DAYS


def rolling_volatility(
    returns: pd.Series, window: int = 63, periods: int = TRADING_DAYS
) -> pd.Series:
    return (returns.rolling(window).std(ddof=1) * math.sqrt(periods)).rename("rolling_vol")


def rolling_beta(asset: pd.Series, benchmark: pd.Series, window: int = 126) -> pd.Series:
    pair = pd.concat([asset, benchmark], axis=1, join="inner").dropna()
    a, b = pair.iloc[:, 0], pair.iloc[:, 1]
    return (a.rolling(window).cov(b) / b.rolling(window).var()).rename("rolling_beta")


def rolling_historical_var(
    returns: pd.Series, confidence: float = 0.95, window: int = 250
) -> pd.Series:
    """Historical VaR (positive loss) from each trailing window."""
    return (-returns.rolling(window).quantile(1 - confidence)).rename("rolling_var")
