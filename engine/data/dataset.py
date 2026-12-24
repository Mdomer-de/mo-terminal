"""One canonical market dataset per portfolio: clean once over the whole history, then slice.

The web app downloads this dataset once per session and recomputes every light risk metric
in the browser for any lookback (1Y / 3Y / 5Y) without another request. The engine slices the
same way, so browser and engine agree exactly. Slicing the cleaned panel reproduces the v0.1
per-lookback pipeline exactly; only the data-quality notes depend on the window (e.g. how many
holidays were bridged), so they are kept per lookback.

The history starts with the longest lookback or just before INCEPTION, whichever is earlier: the
lookbacks roll forward every day, the buy-and-hold results always start on the same day.
"""

from __future__ import annotations

import dataclasses
from dataclasses import dataclass
from datetime import date, datetime, timedelta

import pandas as pd

from engine.data.market import DEFAULT_BENCHMARK, DataIssue, MarketData, build_market_data
from engine.data.portfolio import Portfolio
from engine.data.providers import PriceFetch, PriceProvider
from engine.errors import DataUnavailableError
from engine.milestones import INCEPTION

LOOKBACK_YEARS: tuple[int, ...] = (1, 3, 5)
MAX_LOOKBACK_YEARS = max(LOOKBACK_YEARS)
# Some exchanges were closed on INCEPTION (London, Toronto, Tokyo, Sydney): with a few earlier
# days loaded, their previous close is carried onto it like on any other holiday.
INCEPTION_PADDING = timedelta(days=7)


def window_start(end: date, years: int) -> date:
    """First calendar day of a ``years`` lookback ending at ``end`` (years x 365.25 days)."""
    return end - timedelta(days=round(365.25 * years))


def history_start(end: date) -> date:
    """First calendar day to load: covers every lookback and INCEPTION."""
    return min(window_start(end, MAX_LOOKBACK_YEARS), INCEPTION - INCEPTION_PADDING)


class _OneFetchProvider:
    """Download the whole history once and serve every shorter window from it."""

    def __init__(self, inner: PriceProvider, start: date, end: date) -> None:
        self._inner, self._start, self._end = inner, start, end
        self._full: PriceFetch | None = None

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        if self._full is None:
            self._full = self._inner.fetch(tickers, self._start, self._end)
        full = self._full
        prices = full.prices.loc[pd.Timestamp(start) : pd.Timestamp(end)].dropna(axis=1, how="all")
        sources = {t: s for t, s in full.sources.items() if t in prices.columns}
        errors = {
            t: full.errors.get(t, "no prices in this window")
            for t in tickers
            if t not in prices.columns
        }
        return PriceFetch(prices, sources, errors)


@dataclass(frozen=True, slots=True)
class LookbackWindow:
    years: int
    start: pd.Timestamp  # first price date of the window (returns start one day later)
    issues: tuple[DataIssue, ...]


@dataclass(frozen=True, slots=True)
class MarketDataset:
    """Clean EUR prices over the whole history, plus where each lookback starts."""

    market: MarketData
    windows: dict[int, LookbackWindow]

    @property
    def holding_start(self) -> pd.Timestamp:
        """Day the buy-and-hold results start: INCEPTION, or the first day after it on which
        every holding and the benchmark have prices."""
        days = pd.DatetimeIndex(self.market.prices.loc[pd.Timestamp(INCEPTION) :].index)
        return pd.Timestamp(days[0])

    @property
    def holding_limited_by(self) -> tuple[str, ...]:
        """Tickers whose shorter price history forces a start after INCEPTION."""
        late = pd.Timestamp(self.market.prices.index[0]) > pd.Timestamp(INCEPTION)
        return self.market.limited_by if late else ()

    def lookback(self, years: int) -> MarketData:
        """The market data for one lookback: a slice of the full panel."""
        window = self.windows.get(years)
        if window is None:
            raise DataUnavailableError(f"No usable {years}-year price history for this portfolio.")
        m = self.market
        risk_end = m.returns.index[-1]
        prices = m.prices.loc[window.start :]
        benchmark_prices = m.benchmark_prices.loc[window.start :]
        return dataclasses.replace(
            m,
            prices=prices,
            local_prices=m.local_prices.loc[window.start :],
            returns=prices.pct_change().iloc[1:].loc[:risk_end],
            benchmark_prices=benchmark_prices,
            benchmark_returns=benchmark_prices.pct_change().iloc[1:].loc[:risk_end],
            issues=window.issues,
        )


def build_dataset(
    portfolio: Portfolio,
    provider: PriceProvider,
    end: date,
    benchmark: str = DEFAULT_BENCHMARK,
    now: datetime | None = None,
) -> MarketDataset:
    """Fetch once, clean the whole history, and record each lookback's start and issues."""
    start = history_start(end)
    once = _OneFetchProvider(provider, start, end)
    full = build_market_data(portfolio, once, start, end, benchmark, now)
    windows: dict[int, LookbackWindow] = {}
    for years in LOOKBACK_YEARS:
        try:
            md = (
                full
                if window_start(end, years) == start
                else build_market_data(
                    portfolio, once, window_start(end, years), end, benchmark, now
                )
            )
        except DataUnavailableError:
            continue
        first = max(pd.Timestamp(md.prices.index[0]), pd.Timestamp(full.prices.index[0]))
        windows[years] = LookbackWindow(years, first, md.issues)
    return MarketDataset(full, windows)
