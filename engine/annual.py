"""Turning a period into yearly figures, with real calendar time and real trading days.

The portfolio has a return on every day on which at least one of its markets traded. With German
and US shares that is about 260 days a year, not the 252 of a single exchange, and it differs
between portfolios. So the number is counted, never assumed.
"""

from __future__ import annotations

import pandas as pd

DAYS_PER_YEAR = 365.0


def annualise(growth: float, days: int) -> float:
    """Annual rate from a total growth factor over ``days`` calendar days (actual / 365)."""
    if days <= 0:
        return 0.0
    return float(growth ** (DAYS_PER_YEAR / days) - 1.0)


def days_covered(first_price: pd.Timestamp, returns: pd.Series | pd.DataFrame) -> int:
    """Calendar days from the price the first return is measured from to the last return."""
    return int((pd.Timestamp(returns.index[-1]) - first_price).days)


def returns_per_year(first_price: pd.Timestamp, returns: pd.Series | pd.DataFrame) -> float:
    """How many daily returns a year of this window really has."""
    return len(returns) * DAYS_PER_YEAR / days_covered(first_price, returns)
