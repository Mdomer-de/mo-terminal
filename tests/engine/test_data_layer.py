"""Data layer: portfolio parsing, currency/FX conversion and bad-data handling."""

from __future__ import annotations

from datetime import date

import numpy as np
import pandas as pd
import pytest

from engine.data.currency import fx_ticker, infer_currency
from engine.data.market import build_market_data
from engine.data.portfolio import Portfolio, load_demo_portfolio, parse_portfolio_csv
from engine.data.providers import FallbackProvider, PriceFetch, SnapshotProvider
from engine.errors import DataUnavailableError, PortfolioError
from engine.risk import build_risk_report

START, END = date(2023, 1, 2), date(2023, 12, 29)


class FakeProvider:
    """In-memory provider: returns whatever columns it holds."""

    def __init__(self, prices: pd.DataFrame, source: str = "live") -> None:
        self.prices = prices
        self.source = source
        self.calls: list[list[str]] = []

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        self.calls.append(tickers)
        cols = [t for t in tickers if t in self.prices.columns]
        errors = {t: "missing" for t in tickers if t not in self.prices.columns}
        return PriceFetch(self.prices[cols], dict.fromkeys(cols, self.source), errors)  # type: ignore[arg-type]


def make_prices(columns: dict[str, float], days: int = 250, seed: int = 0) -> pd.DataFrame:
    idx = pd.bdate_range("2023-01-02", periods=days)
    rng = np.random.default_rng(seed)
    data = {
        name: start * np.cumprod(1 + rng.normal(0.0003, 0.01, days))
        for name, start in columns.items()
    }
    return pd.DataFrame(data, index=idx)


# --- Portfolio ---------------------------------------------------------------------------


def test_parse_csv_normalises_percent_weights_and_merges_duplicates() -> None:
    p = parse_portfolio_csv("ticker,weight\nsap.de,30%\nAAPL,50\nSAP.DE,20\n")
    assert p.weights == pytest.approx({"SAP.DE": 0.5, "AAPL": 0.5})


@pytest.mark.parametrize(
    "text",
    ["", "ticker,weight\nAAPL", "AAPL,abc", "AAPL,-1", "BAD TICKER!,1", "AAPL,0"],
)
def test_parse_csv_rejects_bad_input(text: str) -> None:
    with pytest.raises(PortfolioError):
        parse_portfolio_csv(text)


def test_from_weights_strict_sum() -> None:
    with pytest.raises(PortfolioError):
        Portfolio.from_weights({"AAPL": 0.4}, normalise=False)


def test_demo_portfolio_is_fully_invested() -> None:
    demo = load_demo_portfolio()
    assert sum(demo.weights.values()) == pytest.approx(1.0)
    assert "SAP.DE" in demo.tickers and "AAPL" in demo.tickers


# --- Currency ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("ticker", "ccy", "pair"),
    [
        ("SAP.DE", "EUR", None),
        ("AAPL", "USD", "EURUSD=X"),
        ("HSBA.L", "GBp", "EURGBP=X"),
        ("NESN.SW", "CHF", "EURCHF=X"),
        ("^GSPC", "USD", "EURUSD=X"),
        ("^GDAXI", "EUR", None),
    ],
)
def test_currency_inference(ticker: str, ccy: str, pair: str | None) -> None:
    assert infer_currency(ticker) == ccy
    assert fx_ticker(ccy) == pair


# --- Market data pipeline ----------------------------------------------------------------


def test_usd_and_gbp_prices_are_converted_to_eur() -> None:
    idx = pd.bdate_range("2023-01-02", periods=120)
    prices = pd.DataFrame(
        {
            "SAP.DE": np.linspace(100, 110, 120),
            "AAPL": np.full(120, 110.0),
            "HSBA.L": np.full(120, 500.0),  # 500 pence = 5 GBP
            "EURUSD=X": np.full(120, 1.10),
            "EURGBP=X": np.full(120, 0.80),
        },
        index=idx,
    )
    p = Portfolio.from_weights({"AAPL": 0.5, "HSBA.L": 0.5})
    md = build_market_data(p, FakeProvider(prices), START, END, benchmark="SAP.DE")
    assert md.prices["AAPL"].iloc[-1] == pytest.approx(100.0)  # 110 USD / 1.10
    assert md.prices["HSBA.L"].iloc[-1] == pytest.approx(6.25)  # 5 GBP / 0.80
    assert md.data_source == "LIVE"


def test_missing_ticker_is_excluded_and_weights_rescaled() -> None:
    prices = make_prices({"SAP.DE": 100, "SIE.DE": 50, "IWDA.AS": 80})
    p = Portfolio.from_weights({"SAP.DE": 0.5, "SIE.DE": 0.25, "GONE.DE": 0.25})
    md = build_market_data(p, FakeProvider(prices), START, END)
    assert list(md.weights.index) == ["SAP.DE", "SIE.DE"]
    assert md.weights.sum() == pytest.approx(1.0)
    assert md.weights["SAP.DE"] == pytest.approx(2 / 3)
    messages = {(i.ticker, i.severity) for i in md.issues}
    assert ("GONE.DE", "error") in messages and ("PORTFOLIO", "warning") in messages


def test_stale_ticker_is_excluded() -> None:
    prices = make_prices({"SAP.DE": 100, "DEAD.DE": 10, "IWDA.AS": 80})
    prices.loc[prices.index[150] :, "DEAD.DE"] = np.nan
    md = build_market_data(
        Portfolio.from_weights({"SAP.DE": 1, "DEAD.DE": 1}), FakeProvider(prices), START, END
    )
    assert "DEAD.DE" not in md.returns.columns
    assert any("stale" in i.message for i in md.issues if i.ticker == "DEAD.DE")


def test_holiday_gaps_are_bridged_and_bad_ticks_removed() -> None:
    prices = make_prices({"SAP.DE": 100, "IWDA.AS": 80})
    prices.iloc[10, 0] = np.nan  # holiday
    prices.iloc[20, 0] = -5.0  # corrupt tick
    md = build_market_data(Portfolio.from_weights({"SAP.DE": 1}), FakeProvider(prices), START, END)
    assert md.returns.notna().all().all()
    assert md.returns["SAP.DE"].iloc[9] == 0.0  # bridged day carries a zero return
    assert len(md.returns) == 249


def test_missing_fx_excludes_holding() -> None:
    prices = make_prices({"SAP.DE": 100, "AAPL": 150, "IWDA.AS": 80})
    md = build_market_data(
        Portfolio.from_weights({"SAP.DE": 1, "AAPL": 1}), FakeProvider(prices), START, END
    )
    assert "AAPL" not in md.returns.columns
    assert any("FX" in i.message for i in md.issues)


def test_missing_benchmark_raises_clear_error() -> None:
    prices = make_prices({"SAP.DE": 100})
    with pytest.raises(DataUnavailableError, match="benchmark"):
        build_market_data(Portfolio.from_weights({"SAP.DE": 1}), FakeProvider(prices), START, END)


def test_too_short_history_raises() -> None:
    prices = make_prices({"SAP.DE": 100, "IWDA.AS": 80}, days=30)
    with pytest.raises(DataUnavailableError):
        build_market_data(Portfolio.from_weights({"SAP.DE": 1}), FakeProvider(prices), START, END)


def test_fallback_fills_missing_tickers_from_snapshot() -> None:
    full = make_prices({"SAP.DE": 100, "SIE.DE": 50, "IWDA.AS": 80})
    live = FakeProvider(full[["SAP.DE", "IWDA.AS"]], "live")
    snap = FakeProvider(full[["SIE.DE"]], "snapshot")
    provider = FallbackProvider(live, snap)
    md = build_market_data(Portfolio.from_weights({"SAP.DE": 1, "SIE.DE": 1}), provider, START, END)
    assert md.sources == {"SAP.DE": "live", "SIE.DE": "snapshot", "IWDA.AS": "live"}
    assert md.data_source == "MIXED"
    assert snap.calls == [["SIE.DE"]]


def test_bundled_snapshot_supports_demo_portfolio() -> None:
    snap = SnapshotProvider()
    md = build_market_data(load_demo_portfolio(), snap, date(2023, 1, 1), date(2026, 12, 31))
    assert md.data_source == "SNAPSHOT"
    assert len(md.returns.columns) == len(load_demo_portfolio().tickers)


def test_full_report_on_synthetic_data_is_consistent() -> None:
    prices = make_prices({"SAP.DE": 100, "SIE.DE": 50, "ALV.DE": 200, "IWDA.AS": 80}, days=600)
    md = build_market_data(
        Portfolio.from_weights({"SAP.DE": 0.4, "SIE.DE": 0.3, "ALV.DE": 0.3}),
        FakeProvider(prices),
        date(2023, 1, 1),
        date(2025, 6, 1),
    )
    report = build_risk_report(md)
    k = report.kpis
    assert k.var_99 >= k.var_95 > 0
    assert k.cvar_95 >= k.var_95
    assert k.max_drawdown <= 0
    assert len(report.var_table) == 8
    assert len(report.backtests) == 2
    assert report.correlation.labels == ["SAP.DE", "SIE.DE", "ALV.DE"]
    assert sum(report.histogram.counts) == report.observations
    assert len(report.timeseries.dates) == report.observations
    assert report.holdings[0].ticker == "SAP.DE"
