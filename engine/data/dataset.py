"""One canonical market dataset per portfolio: clean once over the longest lookback, then slice.

The web app downloads this dataset once per session and recomputes every light risk metric
in the browser for any lookback (1Y / 3Y / 5Y) without another request. The engine slices the
same way, so browser and engine agree exactly. Slicing a cleaned five-year panel reproduces
the v0.1 per-lookback pipeline exactly; only the data-quality notes depend on the window
(e.g. how many holidays were bridged), so they are kept per lookback.
"""

from __future__ import annotations

import dataclasses
from dataclasses import dataclass
from datetime import date, timedelta

import pandas as pd

from engine.data.market import DEFAULT_BENCHMARK, DataIssue, MarketData, build_market_data
from engine.data.portfolio import Portfolio
from engine.data.providers import PriceFetch, PriceProvider
from engine.errors import DataUnavailableError

LOOKBACK_YEARS: tuple[int, ...] = (1, 3, 5)
MAX_LOOKBACK_YEARS = max(LOOKBACK_YEARS)


def window_start(end: date, years: int) -> date:
    """First calendar day of a ``years`` lookback ending at ``end`` (years x 365.25 days)."""
    return end - timedelta(days=round(365.25 * years))


class _OneFetchProvider:
    """Download the longest window once and serve every shorter window from it."""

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
    """Clean EUR prices over the longest lookback, plus where each shorter lookback starts."""

    market: MarketData
    windows: dict[int, LookbackWindow]

    def lookback(self, years: int) -> MarketData:
        """The market data for one lookback: a slice of the full panel."""
        window = self.windows.get(years)
        if window is None:
            raise DataUnavailableError(f"No usable {years}-year price history for this portfolio.")
        m = self.market
        prices = m.prices.loc[window.start :]
        benchmark_prices = m.benchmark_prices.loc[window.start :]
        return dataclasses.replace(
            m,
            prices=prices,
            local_prices=m.local_prices.loc[window.start :],
            returns=prices.pct_change().iloc[1:],
            benchmark_prices=benchmark_prices,
            benchmark_returns=benchmark_prices.pct_change().iloc[1:],
            issues=window.issues,
        )


def build_dataset(
    portfolio: Portfolio,
    provider: PriceProvider,
    end: date,
    benchmark: str = DEFAULT_BENCHMARK,
) -> MarketDataset:
    """Fetch once, clean the longest lookback, and record each shorter window's start/issues."""
    start = window_start(end, MAX_LOOKBACK_YEARS)
    once = _OneFetchProvider(provider, start, end)
    full = build_market_data(portfolio, once, start, end, benchmark)
    windows: dict[int, LookbackWindow] = {}
    for years in LOOKBACK_YEARS:
        try:
            md = (
                full
                if years == MAX_LOOKBACK_YEARS
                else build_market_data(portfolio, once, window_start(end, years), end, benchmark)
            )
        except DataUnavailableError:
            continue
        first = max(pd.Timestamp(md.prices.index[0]), pd.Timestamp(full.prices.index[0]))
        windows[years] = LookbackWindow(years, first, md.issues)
    return MarketDataset(full, windows)
