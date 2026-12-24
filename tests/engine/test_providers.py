"""Live provider retry logic and caching, with the network call stubbed out."""

from __future__ import annotations

import logging
from datetime import date
from typing import Any

import numpy as np
import pandas as pd
import pytest

from engine.data.providers import CachingProvider, PriceFetch, SnapshotProvider, YFinanceProvider

START, END = date(2024, 1, 1), date(2024, 3, 1)


def yf_frame(tickers: list[str]) -> pd.DataFrame:
    idx = pd.date_range("2024-01-02", periods=5, freq="B", tz="America/New_York")
    cols = pd.MultiIndex.from_product([["Close", "Open"], tickers], names=["Price", "Ticker"])
    return pd.DataFrame(np.arange(1, 1 + 5 * len(cols)).reshape(5, -1), index=idx, columns=cols)


@pytest.fixture
def provider(monkeypatch: pytest.MonkeyPatch) -> tuple[YFinanceProvider, list[list[str]]]:
    p = YFinanceProvider()
    calls: list[list[str]] = []

    def fake_download(tickers: list[str], **_: Any) -> pd.DataFrame:
        calls.append(list(tickers))
        if len(tickers) > 1:  # bulk call: one ticker fails (as with yfinance cache locks)
            return yf_frame([t for t in tickers if t == "AAPL"])
        if tickers == ["BOOM"]:
            raise ConnectionError("network down")
        return pd.DataFrame() if tickers == ["UNKNOWN"] else yf_frame(tickers)

    monkeypatch.setattr(p._yf, "download", fake_download)
    return p, calls


def test_yfinance_retries_missing_tickers_individually(
    provider: tuple[YFinanceProvider, list[list[str]]],
) -> None:
    p, calls = provider
    out = p.fetch(["AAPL", "FLAKY", "UNKNOWN", "BOOM"], START, END)
    assert set(out.prices.columns) == {"AAPL", "FLAKY"}
    assert out.prices.index.tz is None
    assert out.sources == {"AAPL": "live", "FLAKY": "live"}
    assert "delisted" in out.errors["UNKNOWN"]
    assert "ConnectionError" in out.errors["BOOM"]
    assert calls[1:] == [["FLAKY"], ["UNKNOWN"], ["BOOM"]]


def test_yfinance_total_failure_degrades_to_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    p = YFinanceProvider()

    def broken(*_: Any, **__: Any) -> pd.DataFrame:
        raise TimeoutError

    monkeypatch.setattr(p._yf, "download", broken)
    out = p.fetch(["AAPL"], START, END)
    assert out.prices.empty and "AAPL" in out.errors


def test_caching_provider_memoises() -> None:
    class Counting:
        n = 0

        def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
            self.n += 1
            return PriceFetch(pd.DataFrame({"A": [1.0]}))

    inner = Counting()
    cached = CachingProvider(inner, ttl_seconds=60)
    cached.fetch(["B", "A"], START, END)
    cached.fetch(["A", "B"], START, END)
    assert inner.n == 1 and cached.last_fetch_at is not None
    CachingProvider(inner, ttl_seconds=0).fetch(["A"], START, END)
    assert inner.n == 2


def test_snapshot_missing_file_degrades(tmp_path: Any) -> None:
    out = SnapshotProvider(tmp_path / "none.csv").fetch(["AAPL"], START, END)
    assert out.prices.empty and out.errors == {"AAPL": "not in offline snapshot"}


def test_price_library_does_not_log_tickers(caplog: pytest.LogCaptureFixture) -> None:
    """yfinance logs every ticker it cannot find; portfolios must stay out of the server log."""
    YFinanceProvider()
    logging.getLogger("yfinance").error("['PRIVATE.DE']: possibly delisted")
    assert "PRIVATE.DE" not in caplog.text
