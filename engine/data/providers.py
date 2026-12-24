"""Price providers: live (yfinance), bundled snapshot, and a fallback chain.

Every provider returns *adjusted daily closes* in the listing's own currency as a wide
DataFrame (index: tz-naive dates, columns: tickers). Tickers that could not be fetched
are simply absent; callers decide how to degrade.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Literal, Protocol

import pandas as pd

logger = logging.getLogger(__name__)

SourceName = Literal["live", "snapshot"]
SNAPSHOT_DIR = Path(__file__).resolve().parents[2] / "data" / "snapshot"
SNAPSHOT_PATH = SNAPSHOT_DIR / "prices.csv"
CRISES_PATH = SNAPSHOT_DIR / "crises.csv"
CRISES_FX_PATH = SNAPSHOT_DIR / "crises_fx.csv"  # official ECB rates
CACHE_DIR = Path(__file__).resolve().parents[2] / ".cache"


@dataclass(frozen=True, slots=True)
class PriceFetch:
    prices: pd.DataFrame
    sources: dict[str, SourceName] = field(default_factory=dict)
    errors: dict[str, str] = field(default_factory=dict)


class PriceProvider(Protocol):
    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch: ...


def normalise_index(frame: pd.DataFrame) -> pd.DataFrame:
    """Tz-naive, date-normalised, sorted, de-duplicated float frame."""
    index = pd.DatetimeIndex(pd.to_datetime(frame.index))
    if index.tz is not None:
        index = index.tz_localize(None)
    frame = frame.copy()
    frame.index = index.normalize()
    frame = frame[~frame.index.duplicated(keep="last")].sort_index()
    return frame.astype("float64")


class YFinanceProvider:
    """Live adjusted closes from Yahoo Finance via yfinance, with per-ticker retry."""

    def __init__(self) -> None:
        import yfinance as yf

        # It logs the name of every ticker it cannot find. Portfolios are never logged; failures are
        # reported to the caller instead (PriceFetch.errors).
        logging.getLogger("yfinance").disabled = True
        CACHE_DIR.mkdir(exist_ok=True)
        yf.set_tz_cache_location(str(CACHE_DIR / "yfinance"))
        self._yf = yf

    def _download(self, tickers: list[str], start: date, end: date) -> pd.DataFrame:
        raw = self._yf.download(
            tickers,
            start=start.isoformat(),
            end=(pd.Timestamp(end) + pd.Timedelta(days=1)).date().isoformat(),
            auto_adjust=True,
            progress=False,
            threads=False,
            multi_level_index=True,
        )
        if raw is None or raw.empty or "Close" not in raw.columns.get_level_values(0):
            return pd.DataFrame()
        closes = raw["Close"]
        if isinstance(closes, pd.Series):
            closes = closes.to_frame(name=tickers[0])
        return pd.DataFrame(closes).dropna(axis=1, how="all")

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        errors: dict[str, str] = {}
        try:
            prices = self._download(tickers, start, end)
        except Exception as exc:  # network / parser failures must never crash the app
            logger.warning("Bulk download failed: %s", exc)
            prices = pd.DataFrame()
        for ticker in [t for t in tickers if t not in prices.columns]:
            try:  # one retry per ticker; bulk calls fail on transient cache locks
                single = self._download([ticker], start, end)
            except Exception as exc:
                errors[ticker] = f"download failed ({type(exc).__name__})"
                continue
            if single.empty:
                errors[ticker] = "no data returned (unknown or delisted ticker?)"
            else:
                prices = single if prices.empty else prices.join(single, how="outer")
        if prices.empty:
            return PriceFetch(pd.DataFrame(), {}, errors)
        prices = normalise_index(prices)
        return PriceFetch(prices, dict.fromkeys(prices.columns, "live"), errors)


class SnapshotProvider:
    """Bundled offline closes, used when live data is unavailable.

    With several files, the first one that has a date provides that date's prices.
    """

    def __init__(self, *paths: Path) -> None:
        self._paths = paths or (SNAPSHOT_PATH,)
        self._frame: pd.DataFrame | None = None

    def _load(self) -> pd.DataFrame:
        if self._frame is None:
            frame = pd.DataFrame()
            for path in self._paths:
                if path.exists():
                    more = normalise_index(pd.read_csv(path, index_col=0, parse_dates=True))
                    frame = pd.concat([frame, more[~more.index.isin(frame.index)]])
            self._frame = frame.sort_index()
        return self._frame

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        frame = self._load()
        available = [t for t in tickers if t in frame.columns]
        window = frame.loc[pd.Timestamp(start) : pd.Timestamp(end), available].dropna(
            axis=1, how="all"
        )
        errors = {t: "not in offline snapshot" for t in tickers if t not in window.columns}
        return PriceFetch(window, dict.fromkeys(window.columns, "snapshot"), errors)


class CachingProvider:
    """Memoise fetches for `ttl_seconds` so repeated views don't re-download."""

    def __init__(self, inner: PriceProvider, ttl_seconds: float = 900.0) -> None:
        self._inner = inner
        self._ttl = ttl_seconds
        self._store: dict[tuple[tuple[str, ...], date, date], tuple[float, PriceFetch]] = {}
        self.last_fetch_at: float | None = None

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        key = (tuple(sorted(tickers)), start, end)
        now = time.monotonic()
        hit = self._store.get(key)
        if hit is not None and now - hit[0] < self._ttl:
            return hit[1]
        result = self._inner.fetch(tickers, start, end)
        self._store[key] = (now, result)
        self.last_fetch_at = time.time()
        return result


class FallbackProvider:
    """Try the primary provider; fill any missing tickers from the fallback."""

    def __init__(self, primary: PriceProvider, fallback: PriceProvider) -> None:
        self._primary = primary
        self._fallback = fallback

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        first = self._primary.fetch(tickers, start, end)
        missing = [t for t in tickers if t not in first.prices.columns]
        if not missing:
            return first
        second = self._fallback.fetch(missing, start, end)
        prices = first.prices
        if not second.prices.empty:
            prices = second.prices if prices.empty else prices.join(second.prices, how="outer")
        errors = {
            t: f"{first.errors.get(t, 'live data missing')}; {second.errors[t]}"
            for t in missing
            if t in second.errors
        }
        return PriceFetch(prices, {**first.sources, **second.sources}, errors)
