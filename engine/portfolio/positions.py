"""Buy-and-hold positions: what the portfolio holds today if it was bought once at inception.

At inception (INCEPTION, or the first later day with prices for every holding) ``invested_eur``
is split across the holdings at their target weights and converted into fractional shares at that
day's EUR close. No rebalancing follows, so each holding's weight drifts with its price. Prices
are adjusted closes, so dividends count as reinvested; ``shares`` therefore includes the shares
those dividends bought, and grows a little when a new dividend is paid.

This differs on purpose from the risk pages, which model a constant-weight portfolio
(rebalanced daily to target): risk numbers describe the strategy, positions describe what an
investor who bought once would own now.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import pandas as pd

from engine.errors import DataUnavailableError, PortfolioError
from engine.milestones import INCEPTION, LAUNCH
from engine.portfolio.xirr import DAYS_PER_YEAR


@dataclass(frozen=True, slots=True)
class Position:
    ticker: str
    currency: str
    shares: float  # fractional, including reinvested dividends
    cost_eur: float  # amount invested at inception
    price_eur: float  # latest EUR close
    value_eur: float
    weight: float  # drifted: share of today's portfolio value
    target_weight: float
    pnl_eur: float
    pnl_pct: float  # since inception
    day_change_eur: float
    day_change_pct: float


@dataclass(frozen=True, slots=True)
class PortfolioPositions:
    inception: date
    as_of: date
    invested_eur: float
    value_eur: float
    pnl_eur: float
    pnl_pct: float
    day_change_eur: float
    day_change_pct: float
    cagr: float  # annualised since inception, actual days / 365
    positions: tuple[Position, ...]
    history: pd.Series  # portfolio value in EUR on every date

    @property
    def best(self) -> Position:
        return max(self.positions, key=lambda p: p.pnl_pct)

    @property
    def worst(self) -> Position:
        return min(self.positions, key=lambda p: p.pnl_pct)


def annualise(growth: float, days: int) -> float:
    """Annual rate from a total growth factor over ``days`` calendar days (actual / 365)."""
    if days <= 0:
        return 0.0
    return float(growth ** (DAYS_PER_YEAR / days) - 1.0)


def build_positions(
    prices: pd.DataFrame,
    weights: pd.Series,
    currencies: dict[str, str],
    invested_eur: float,
) -> PortfolioPositions:
    """Buy ``invested_eur`` at target ``weights`` on INCEPTION, or on the first later date of
    ``prices`` (EUR closes), and hold it to the last date."""
    if invested_eur <= 0:
        raise PortfolioError("The amount invested at inception must be positive.")
    prices = prices.loc[pd.Timestamp(INCEPTION) :]
    if prices.empty:
        raise DataUnavailableError("No prices to value the portfolio.")
    target = weights.reindex(prices.columns).fillna(0.0)
    target = target / target.sum()

    first, last = prices.iloc[0], prices.iloc[-1]
    previous = prices.iloc[-2] if len(prices) > 1 else first
    shares = invested_eur * target / first
    values = (prices * shares).sum(axis=1).rename("portfolio")

    value = float(values.iloc[-1])
    value_before = float(values.iloc[-2]) if len(values) > 1 else value
    inception = pd.Timestamp(prices.index[0]).date()
    as_of = pd.Timestamp(prices.index[-1]).date()

    rows: list[Position] = []
    for ticker in prices.columns:
        cost = float(invested_eur * target[ticker])
        held = float(shares[ticker])
        now = held * float(last[ticker])
        day = held * (float(last[ticker]) - float(previous[ticker]))
        rows.append(
            Position(
                ticker=str(ticker),
                currency=currencies.get(str(ticker), "EUR"),
                shares=held,
                cost_eur=cost,
                price_eur=float(last[ticker]),
                value_eur=now,
                weight=now / value,
                target_weight=float(target[ticker]),
                pnl_eur=now - cost,
                pnl_pct=now / cost - 1.0 if cost > 0 else 0.0,
                day_change_eur=day,
                day_change_pct=float(last[ticker]) / float(previous[ticker]) - 1.0,
            )
        )

    return PortfolioPositions(
        inception=inception,
        as_of=as_of,
        invested_eur=float(invested_eur),
        value_eur=value,
        pnl_eur=value - invested_eur,
        pnl_pct=value / invested_eur - 1.0,
        day_change_eur=value - value_before,
        day_change_pct=value / value_before - 1.0,
        cagr=annualise(value / invested_eur, (as_of - inception).days),
        positions=tuple(rows),
        history=values,
    )


@dataclass(frozen=True, slots=True)
class SinceLaunch:
    """Buy-and-hold results since LAUNCH: total returns, never annualised."""

    start: date
    as_of: date
    total_return: float
    benchmark_return: float


def since_launch(
    prices: pd.DataFrame, benchmark: pd.Series, weights: pd.Series, launch: date = LAUNCH
) -> SinceLaunch | None:
    """Bought at target ``weights`` at the launch day's close, against the benchmark bought the
    same day. None while there is no later price, or none on the launch day."""
    if pd.Timestamp(launch) not in prices.index or prices.index[-1] <= pd.Timestamp(launch):
        return None
    target = weights.reindex(prices.columns).fillna(0.0)
    growth = prices.iloc[-1] / prices.loc[pd.Timestamp(launch)]
    return SinceLaunch(
        start=launch,
        as_of=pd.Timestamp(prices.index[-1]).date(),
        total_return=float((growth * target).sum() / target.sum() - 1.0),
        benchmark_return=float(benchmark.iloc[-1] / benchmark.loc[pd.Timestamp(launch)] - 1.0),
    )
