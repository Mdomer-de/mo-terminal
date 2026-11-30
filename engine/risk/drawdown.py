"""Drawdown analysis on a compounded wealth path."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd


@dataclass(frozen=True, slots=True)
class DrawdownStats:
    max_drawdown: float  # negative fraction, e.g. -0.34
    peak_date: pd.Timestamp | None
    trough_date: pd.Timestamp | None
    recovery_date: pd.Timestamp | None  # None if not yet recovered
    duration_days: int | None  # peak -> recovery (calendar days); None if open
    current_drawdown: float


def wealth_index(returns: pd.Series) -> pd.Series:
    return (1 + returns.fillna(0)).cumprod()


def drawdown_series(returns: pd.Series) -> pd.Series:
    """Percentage below the running peak of the wealth index (starting at 1)."""
    wealth = wealth_index(returns)
    peak = wealth.cummax().clip(lower=1.0)
    return (wealth / peak - 1).rename("drawdown")


def max_drawdown(returns: pd.Series) -> DrawdownStats:
    dd = drawdown_series(returns)
    if dd.empty or dd.min() >= 0:
        return DrawdownStats(0.0, None, None, None, None, 0.0)
    trough = pd.Timestamp(dd.index[int(np.argmin(dd.to_numpy()))])
    wealth = wealth_index(returns)
    before = wealth.loc[:trough]
    peak_level = max(float(before.max()), 1.0)
    at_peak = before[before >= peak_level]
    peak = at_peak.index[-1] if not at_peak.empty else None
    after = wealth.loc[trough:]
    recovered = after[after >= peak_level]
    recovery = recovered.index[0] if not recovered.empty else None
    start = peak if peak is not None else dd.index[0]
    duration = (recovery - start).days if recovery is not None else None
    return DrawdownStats(
        max_drawdown=float(dd.min()),
        peak_date=peak,
        trough_date=trough,
        recovery_date=recovery,
        duration_days=duration,
        current_drawdown=float(dd.iloc[-1]),
    )
