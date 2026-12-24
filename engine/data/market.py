"""Assemble clean, EUR-denominated price and return panels for a portfolio.

Pipeline: fetch (live -> snapshot fallback) -> sanitise -> calendar-align -> FX-convert
-> quality checks -> common window -> simple daily returns.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal

import numpy as np
import pandas as pd

from engine.annual import days_covered, returns_per_year
from engine.data.currency import fx_ticker, infer_currency, major_currency
from engine.data.gaps import (
    LastMove,
    describe_gaps,
    find_gaps,
    last_day_is_complete,
    last_move,
)
from engine.data.portfolio import Portfolio
from engine.data.providers import PriceProvider, SourceName
from engine.errors import DataUnavailableError

Severity = Literal["info", "warning", "error"]

MAX_FILL_DAYS = 5  # bridge holidays / exchange closures, never longer gaps
STALE_AFTER_DAYS = 10  # last price older than this vs. the panel end -> excluded
MIN_OBSERVATIONS = 60  # fewer usable prices than this -> excluded
JUMP_THRESHOLD = 0.5  # flag |daily return| above 50% as a possible bad tick
DEFAULT_BENCHMARK = "IWDA.AS"


@dataclass(frozen=True, slots=True)
class DataIssue:
    ticker: str
    severity: Severity
    message: str


@dataclass(frozen=True, slots=True)
class MarketData:
    """Clean inputs for the risk engine. All prices are in EUR.

    Prices run to the latest day, for today's value. Returns stop at the last complete trading day:
    a day still in progress must not count in any risk figure.
    """

    prices: pd.DataFrame  # holdings, EUR closes
    local_prices: pd.DataFrame  # holdings, closes in their quote currency
    returns: pd.DataFrame  # holdings, simple daily returns up to the last complete day
    benchmark_prices: pd.Series
    benchmark_returns: pd.Series
    weights: pd.Series  # renormalised over usable holdings
    currencies: dict[str, str]
    sources: dict[str, SourceName]
    last_moves: dict[str, LastMove]  # what the latest price change covers, per column
    issues: tuple[DataIssue, ...]
    benchmark: str
    limited_by: tuple[str, ...]  # columns whose first price sets where the panel starts

    @property
    def portfolio_returns(self) -> pd.Series:
        """Daily returns of a constant-weight (daily rebalanced) portfolio."""
        values = self.returns.to_numpy() @ self.weights.reindex(self.returns.columns).to_numpy()
        return pd.Series(values, index=self.returns.index, name="portfolio")

    @property
    def days_covered(self) -> int:
        """Calendar days behind the returns."""
        return days_covered(pd.Timestamp(self.prices.index[0]), self.returns)

    @property
    def returns_per_year(self) -> float:
        """Daily returns in a year of this window: about 260 with German and US shares."""
        return returns_per_year(pd.Timestamp(self.prices.index[0]), self.returns)

    @property
    def data_source(self) -> str:
        kinds = set(self.sources.values())
        if kinds == {"live"}:
            return "LIVE"
        if kinds == {"snapshot"}:
            return "SNAPSHOT"
        return "MIXED"


def sanitise(prices: pd.DataFrame) -> pd.DataFrame:
    """Real weekday prices only: anything not positive and finite becomes missing."""
    prices = prices.where((prices > 0) & (prices < np.inf))  # also drops NaN
    return prices[pd.DatetimeIndex(prices.index).day_of_week < 5]


def _check_gaps(
    prices: pd.DataFrame, issues: list[DataIssue], end: date, now: datetime | None
) -> dict[str, LastMove]:
    """Report missing prices apart from holidays; return what each latest change covers."""
    moves: dict[str, LastMove] = {}
    for ticker in prices.columns:
        col = prices[ticker]
        first = col.first_valid_index()
        if first is None:
            continue
        gaps = find_gaps(col, end, now)
        moves[ticker] = last_move(col, gaps)
        empty = col.loc[first:].index[col.loc[first:].isna()]
        if gaps is None:
            if len(empty):
                note = (
                    f"{len(empty)} days without a price bridged (closed market or gap, not checked)"
                )
                issues.append(DataIssue(ticker, "info", note))
            continue
        if len(gaps):
            issues.append(DataIssue(ticker, "warning", describe_gaps(gaps)))
        closed = len(empty.difference(gaps))
        if closed:
            issues.append(
                DataIssue(ticker, "info", f"{closed} days bridged while its market was closed")
            )
    return moves


def to_eur(
    prices: pd.DataFrame, fx: pd.DataFrame, currencies: dict[str, str], issues: list[DataIssue]
) -> pd.DataFrame:
    """Closes in EUR; a ticker without exchange rates is left out and reported."""
    converted: dict[str, pd.Series] = {}
    for ticker in prices.columns:
        currency = currencies[ticker]
        _, divisor = major_currency(currency)
        pair = fx_ticker(currency)
        series = prices[ticker] / divisor
        if pair is None:
            converted[ticker] = series
            continue
        if pair not in fx.columns:
            issues.append(DataIssue(ticker, "error", f"no {pair} FX rates; holding excluded"))
            continue
        rate = fx[pair].reindex(series.index).ffill(limit=MAX_FILL_DAYS)
        converted[ticker] = series / rate
    return pd.DataFrame(converted, index=prices.index)


def _quality_filter(prices: pd.DataFrame, issues: list[DataIssue], benchmark: str) -> pd.DataFrame:
    end = prices.index.max()
    keep: list[str] = []
    for ticker in prices.columns:
        col = prices[ticker].dropna()
        if col.empty or (end - col.index.max()).days > STALE_AFTER_DAYS:
            issues.append(DataIssue(ticker, "error", "stale or delisted (no recent prices)"))
            continue
        if col.size < MIN_OBSERVATIONS + 1:
            issues.append(
                DataIssue(ticker, "error", f"only {col.size} prices; need {MIN_OBSERVATIONS}+")
            )
            continue
        jumps = int((col.pct_change().abs() > JUMP_THRESHOLD).sum())
        if jumps:
            issues.append(DataIssue(ticker, "warning", f"{jumps} daily move(s) above 50%"))
        keep.append(ticker)
    if benchmark not in keep:
        raise DataUnavailableError(f"Benchmark {benchmark} has no usable price history.")
    return prices[keep]


def build_market_data(
    portfolio: Portfolio,
    provider: PriceProvider,
    start: date,
    end: date,
    benchmark: str = DEFAULT_BENCHMARK,
    now: datetime | None = None,
) -> MarketData:
    """Fetch, clean and FX-convert prices for a portfolio and its benchmark.

    ``now`` (default: the clock) decides whether a price for the latest day is due yet.
    """
    issues: list[DataIssue] = []
    assets = list(dict.fromkeys([*portfolio.tickers, benchmark]))
    currencies = {t: infer_currency(t) for t in assets}
    pairs = sorted({p for c in currencies.values() if (p := fx_ticker(c)) is not None})

    fetch = provider.fetch([*assets, *pairs], start, end)
    issues.extend(DataIssue(t, "error", msg) for t, msg in fetch.errors.items())
    raw = fetch.prices
    if raw.empty or benchmark not in raw.columns:
        raise DataUnavailableError(
            f"No price data for benchmark {benchmark}; check the connection and try again."
        )

    fx = raw[[p for p in pairs if p in raw.columns]]
    quotes = sanitise(raw[[t for t in assets if t in raw.columns]])
    moves = _check_gaps(quotes, issues, end, now)
    local = quotes.ffill(limit=MAX_FILL_DAYS)
    eur = _quality_filter(to_eur(local, fx, currencies, issues), issues, benchmark)

    holdings = [t for t in portfolio.tickers if t in eur.columns]
    if not holdings:
        raise DataUnavailableError("None of the holdings have usable price data.")

    columns = list(dict.fromkeys([*holdings, benchmark]))
    panel = eur[columns]
    starts = {t: pd.Timestamp(panel[t].dropna().index[0]) for t in columns}
    first_common = max(starts.values())
    panel = panel.loc[first_common:].dropna(how="any")
    if len(panel) < MIN_OBSERVATIONS + 1:
        raise DataUnavailableError("Common price history is too short for risk analysis.")
    limited_by = tuple(t for t, s in starts.items() if s == first_common)
    if first_common > pd.Timestamp(start) + pd.Timedelta(days=14):
        late = ",".join(limited_by)
        issues.append(
            DataIssue(late, "info", f"window starts {first_common.date()} (shortest history)")
        )

    returns = panel.pct_change().iloc[1:]
    if not last_day_is_complete(quotes.loc[: panel.index[-1], columns], now):
        note = "a market is still open or a price is missing. It counts in the current value only"
        issues.append(
            DataIssue("PORTFOLIO", "info", f"{panel.index[-1].date()} is left out: {note}")
        )
        returns = returns.iloc[:-1]
    raw_weights = pd.Series(portfolio.weights).reindex(holdings)
    excluded = 1.0 - float(raw_weights.sum())
    if excluded > 1e-9:
        issues.append(
            DataIssue("PORTFOLIO", "warning", f"{excluded:.1%} of weight excluded; rest rescaled")
        )

    return MarketData(
        prices=panel[holdings],
        local_prices=local.reindex(panel.index)[holdings],
        returns=returns[holdings],
        benchmark_prices=panel[benchmark].rename(benchmark),
        benchmark_returns=returns[benchmark].rename(benchmark),
        weights=raw_weights / raw_weights.sum(),
        currencies={t: currencies[t] for t in holdings},
        sources={t: fetch.sources[t] for t in columns if t in fetch.sources},
        last_moves={t: moves[t] for t in columns},
        issues=tuple(issues),
        benchmark=benchmark,
        limited_by=limited_by,
    )
