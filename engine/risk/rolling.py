"""Rolling-window risk metrics."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from engine.risk.market_sensitivity import BetaMethod, dimson_beta_values, to_weekly
from engine.risk.volatility import TRADING_DAYS


def rolling_volatility(
    returns: pd.Series, window: int = 63, periods: int = TRADING_DAYS
) -> pd.Series:
    return (returns.rolling(window).std(ddof=1) * math.sqrt(periods)).rename("rolling_vol")


def rolling_beta(
    asset: pd.Series, benchmark: pd.Series, window: int = 126, method: BetaMethod = "daily"
) -> pd.Series:
    """Trailing beta over ``window`` trading days, on the daily index.

    ``weekly`` rolls over ``window / 5`` weekly returns; each value is carried forward from the
    Friday its week ends (no look-ahead). ``dimson`` runs the lead/lag regression inside each
    window (the lead and lag use up one day at each end, so no data beyond the window).
    """
    pair = pd.concat([asset, benchmark], axis=1, join="inner").dropna()
    a, b = pair.iloc[:, 0], pair.iloc[:, 1]
    if method == "weekly":
        weekly = to_weekly(pair).dropna()
        wa, wb = weekly.iloc[:, 0], weekly.iloc[:, 1]
        weeks = max(window // 5, 8)
        betas = wa.rolling(weeks).cov(wb) / wb.rolling(weeks).var()
        return betas.reindex(pair.index, method="ffill").rename("rolling_beta")
    if method == "dimson":
        av, bv = a.to_numpy(dtype=float), b.to_numpy(dtype=float)
        values = np.full(av.size, np.nan)
        for end in range(window, av.size + 1):
            values[end - 1] = dimson_beta_values(av[end - window : end], bv[end - window : end])
        return pd.Series(values, index=pair.index, name="rolling_beta")
    return (a.rolling(window).cov(b) / b.rolling(window).var()).rename("rolling_beta")


def rolling_historical_var(
    returns: pd.Series, confidence: float = 0.95, window: int = 250
) -> pd.Series:
    """Historical VaR (positive loss) from each trailing window."""
    return (-returns.rolling(window).quantile(1 - confidence)).rename("rolling_var")
