"""What-if simulator: a lump sum and/or a monthly savings plan (Sparplan) into the portfolio.

Cash-flow rules:
- The lump sum is invested at the close of the first trading day of the period.
- The savings plan buys at the close of the first trading day of every month, starting with
  the first day of the period. No costs or taxes are modelled.
- Every contribution buys the holdings at their target weights (fractional shares). Earlier
  purchases are never rebalanced, so weights drift as in a buy-and-hold account.
- The same cash flows, on the same days, buy the benchmark instead: an honest comparison.

Two kinds of return answer two questions:
- Money-weighted (XIRR): what this investor earned a year, given when the money went in.
  With a lump sum only, it equals the CAGR.
- Time-weighted: what the portfolio itself returned, with contributions stripped out.
  Max drawdown and the worst month use this index, so a large deposit can never look like a
  gain, and a fall just before a deposit is not hidden by it.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd

from engine.errors import DataUnavailableError, PortfolioError
from engine.portfolio.positions import annualise
from engine.portfolio.xirr import xirr
from engine.risk.drawdown import max_drawdown

MAX_YEARS = 10
MIN_DAYS = 28  # at least about a month between the first and last price


@dataclass(frozen=True, slots=True)
class Contribution:
    ticker: str
    invested_eur: float
    value_eur: float
    profit_eur: float


@dataclass(frozen=True, slots=True)
class Outcome:
    """Result of one investment path (the portfolio or the benchmark)."""

    final_value_eur: float
    profit_eur: float
    money_weighted_return: float  # XIRR (equals the CAGR with a lump sum only)
    time_weighted_return: float  # annualised, contributions stripped out
    max_drawdown: float  # on the time-weighted index, negative fraction
    worst_month: float  # calendar month on the time-weighted index, negative fraction
    worst_month_label: str  # "YYYY-MM"
    history: pd.Series  # account value in EUR on every date


@dataclass(frozen=True, slots=True)
class WhatIfResult:
    start: date
    end: date
    lump_sum_eur: float
    monthly_eur: float
    instalments: int  # number of savings-plan purchases
    contributed_eur: float
    contributed: pd.Series  # cumulative cash paid in, per date
    portfolio: Outcome
    benchmark: Outcome
    contributions: tuple[Contribution, ...]  # profit by holding (sums to the portfolio profit)


def contribution_schedule(dates: pd.DatetimeIndex, lump_sum: float, monthly: float) -> pd.Series:
    """Cash paid in at each close: lump sum on day one, the plan on each month's first day."""
    flows = pd.Series(0.0, index=dates)
    flows.iloc[0] += lump_sum
    if monthly > 0:
        months = dates.to_period("M")
        first_of_month = ~months.duplicated()
        flows[first_of_month] += monthly
    return flows


def _worst_month(index: pd.Series) -> tuple[float, str]:
    """Worst calendar-month return of a value index (the first month runs from day one)."""
    month_end = index.groupby(pd.DatetimeIndex(index.index).to_period("M")).last()
    start_levels = month_end.shift(1).fillna(float(index.iloc[0]))
    monthly = month_end / start_levels - 1.0
    worst = monthly.idxmin()
    return float(monthly.min()), str(worst)


def _outcome(
    prices: pd.DataFrame, weights: pd.Series, flows: pd.Series
) -> tuple[Outcome, pd.Series]:
    """Run the cash flows through one set of assets; also return the value held per asset."""
    bought = (flows.to_numpy()[:, None] * weights.to_numpy()[None, :]) / prices.to_numpy()
    shares = pd.DataFrame(bought, index=prices.index, columns=prices.columns).cumsum()
    held = shares * prices
    values = held.sum(axis=1)

    # Time-weighted: each day's return excludes the cash added at that day's close.
    daily = ((values - flows) / values.shift(1) - 1.0).iloc[1:]
    days = (pd.Timestamp(values.index[-1]) - pd.Timestamp(values.index[0])).days
    growth = float(np.prod(1.0 + daily.to_numpy(dtype=float)))
    twr = annualise(growth, days)
    dd = max_drawdown(daily)
    index = pd.concat([pd.Series([1.0], index=values.index[:1]), (1.0 + daily).cumprod()])
    worst, label = _worst_month(index)

    paid = flows[flows > 0]
    paid_on = pd.DatetimeIndex(paid.index)
    cash = [(d.date(), -float(cf)) for d, cf in zip(paid_on, paid, strict=True)]
    final = float(values.iloc[-1])
    end = pd.Timestamp(values.index[-1]).date()
    mwr = xirr([*cash, (end, final)]) if final > 0 else -1.0
    outcome = Outcome(
        final_value_eur=final,
        profit_eur=final - float(flows.sum()),
        money_weighted_return=mwr,
        time_weighted_return=twr,
        max_drawdown=dd.max_drawdown,
        worst_month=worst,
        worst_month_label=label,
        history=values,
    )
    return outcome, held.iloc[-1]


def simulate(
    prices: pd.DataFrame,
    benchmark: pd.Series,
    weights: pd.Series,
    lump_sum_eur: float,
    monthly_eur: float,
) -> WhatIfResult:
    """Simulate the plan over the full span of ``prices`` (EUR closes, one column per holding)
    against ``benchmark`` (EUR closes on the same dates)."""
    if lump_sum_eur < 0 or monthly_eur < 0:
        raise PortfolioError("Amounts cannot be negative.")
    if lump_sum_eur == 0 and monthly_eur == 0:
        raise PortfolioError("Enter a lump sum, a monthly amount, or both.")
    if len(prices) < 2:
        raise DataUnavailableError("Not enough price history for this period.")
    dates = pd.DatetimeIndex(prices.index)
    if (dates[-1] - dates[0]).days < MIN_DAYS:
        raise DataUnavailableError("The period is too short: choose at least one month.")

    target = weights.reindex(prices.columns).fillna(0.0)
    target = target / target.sum()
    flows = contribution_schedule(dates, lump_sum_eur, monthly_eur)

    portfolio, held = _outcome(prices, target, flows)
    only = benchmark.reindex(dates).to_frame()
    bench, _ = _outcome(only, pd.Series([1.0], index=only.columns), flows)

    invested = flows.sum() * target
    contributions = tuple(
        Contribution(
            ticker=str(t),
            invested_eur=float(invested[t]),
            value_eur=float(held[t]),
            profit_eur=float(held[t] - invested[t]),
        )
        for t in prices.columns
    )
    instalments = int((~dates.to_period("M").duplicated()).sum()) if monthly_eur > 0 else 0
    return WhatIfResult(
        start=dates[0].date(),
        end=dates[-1].date(),
        lump_sum_eur=float(lump_sum_eur),
        monthly_eur=float(monthly_eur),
        instalments=instalments,
        contributed_eur=float(flows.sum()),
        contributed=flows.cumsum(),
        portfolio=portfolio,
        benchmark=bench,
        contributions=contributions,
    )
