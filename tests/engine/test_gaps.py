"""Missing prices versus closed markets, and what a latest price change covers."""

from __future__ import annotations

from datetime import UTC, date, datetime

import exchange_calendars as xcals
import numpy as np
import pandas as pd
import pytest

from engine.data.currency import _SUFFIX_CURRENCY
from engine.data.gaps import CALENDARS, LastMove, exchange_of, find_gaps, last_move
from engine.data.market import MarketData, build_market_data
from engine.data.portfolio import Portfolio
from engine.risk import build_risk_report
from tests.engine.regression import frozen_dataset
from tests.engine.test_data_layer import FakeProvider

X = float("nan")
DAYS = pd.DatetimeIndex(
    ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23"]
)
# The case that prompted v0.2.7: closes as the source had them on 23 December at 10:28 in
# Frankfurt. One ETF lacks three days, and every US listing lacks 22 December.
MORNING = datetime(2026, 12, 23, 9, 28, tzinfo=UTC)
DECEMBER = {
    "SAP.DE": [179.08, 183.34, 187.20, 190.16, 187.48, 189.44],
    "EXS1.DE": [204.50, 207.50, X, X, X, 216.10],
    "SPY": [696.15, 719.14, 727.39, 731.48, X, X],
}


def series(ticker: str, values: list[float]) -> pd.Series:
    return pd.Series(values, index=DAYS, name=ticker)


def check(ticker: str, values: list[float], now: datetime = MORNING) -> tuple[list[str], LastMove]:
    prices = series(ticker, values)
    gaps = find_gaps(prices, now.date(), now)
    assert gaps is not None
    return [d.date().isoformat() for d in gaps], last_move(prices, gaps)


@pytest.mark.parametrize(
    ("ticker", "exchange"),
    [("SAP.DE", ".DE"), ("SPY", "US"), ("BRK-B", "US"), ("IWDA.AS", ".AS")]
    + [(t, None) for t in ("^GDAXI", "EURUSD=X", "GC=F", "BTC-USD")],
)
def test_exchange_of(ticker: str, exchange: str | None) -> None:
    assert exchange_of(ticker) == exchange


def test_every_supported_exchange_has_a_calendar() -> None:
    assert set(CALENDARS) == {"US", *_SUFFIX_CURRENCY}
    assert set(CALENDARS.values()) <= set(xcals.get_calendar_names(include_aliases=True))


def test_one_etf_without_prices_spans_four_sessions() -> None:
    missing = ["2026-12-18", "2026-12-21", "2026-12-22"]
    assert check("EXS1.DE", DECEMBER["EXS1.DE"]) == (missing, LastMove(date(2026, 12, 23), 4))
    assert check("SAP.DE", DECEMBER["SAP.DE"]) == ([], LastMove(date(2026, 12, 23), 1))


def test_a_whole_exchange_without_prices_is_found() -> None:
    """22 December is missing for every US listing; the 23rd has not opened yet, so is not."""
    assert check("SPY", DECEMBER["SPY"]) == (["2026-12-22"], LastMove(date(2026, 12, 21), 0))
    evening = datetime(2026, 12, 23, 21, 15, tzinfo=UTC)
    later = [*DECEMBER["SPY"][:5], 735.0]
    assert check("SPY", later, evening) == (["2026-12-22"], LastMove(date(2026, 12, 23), 2))


@pytest.mark.parametrize(
    ("utc", "missing"), [((14, 30), []), ((15, 29), []), ((15, 30), ["2026-12-23"])]
)
def test_todays_price_is_due_one_hour_after_the_open(
    utc: tuple[int, int], missing: list[str]
) -> None:
    now = datetime(2026, 12, 23, *utc, tzinfo=UTC)  # New York opens at 14:30 UTC in winter
    assert check("SPY", [1, 2, 3, 4, 5, X], now)[0] == missing


def test_holidays_are_not_gaps_and_do_not_count_as_sessions() -> None:
    idx = pd.DatetimeIndex(["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-28"])
    now = datetime(2026, 12, 28, 20, 0, tzinfo=UTC)
    dax = pd.Series([1, 2, X, X, 3], index=idx, name="SAP.DE")  # Xetra closed 24 and 25 December
    gaps = find_gaps(dax, now.date(), now)
    assert gaps is not None and gaps.empty and last_move(dax, gaps).sessions == 1
    spy = pd.Series([1, 2, X, X, 3], index=idx, name="SPY")  # New York traded on the 24th
    gaps = find_gaps(spy, now.date(), now)
    assert gaps is not None and list(gaps) == [pd.Timestamp("2026-12-24")]
    assert last_move(spy, gaps).sessions == 2


def test_a_new_listing_has_no_gaps_before_its_first_price() -> None:
    assert check("NEW.DE", [X, X, X, 1, 2, 3]) == ([], LastMove(date(2026, 12, 23), 1))


def test_without_a_calendar_nothing_is_claimed() -> None:
    prices = series("^GDAXI", [1, 2, X, 4, 5, 6])
    assert find_gaps(prices, MORNING.date(), MORNING) is None
    assert last_move(prices, None) == LastMove(date(2026, 12, 23), 1)


# --- Through the pipeline -----------------------------------------------------------------


def build(columns: dict[str, list[float]], *holdings: str) -> MarketData:
    """A year of synthetic closes that ends with the given December closes."""
    rng = np.random.default_rng(1)
    lead = pd.bdate_range(end="2026-12-15", periods=200)
    paths = np.cumprod(1 + rng.normal(0, 0.01, (len(lead), len(columns))), axis=0)
    first = np.array([v[0] for v in columns.values()])  # join the December closes smoothly
    start = pd.DataFrame(paths / paths[-1] * first, index=lead, columns=list(columns))
    prices = pd.concat([start, pd.DataFrame(columns, index=DAYS)])
    portfolio = Portfolio.from_weights(dict.fromkeys(holdings, 1.0))
    provider = FakeProvider(prices)
    return build_market_data(
        portfolio, provider, date(2026, 1, 1), MORNING.date(), "SAP.DE", now=MORNING
    )


def test_gaps_reach_the_report_and_change_no_return() -> None:
    fx = {"EURUSD=X": [1.0760, 1.0672, 1.0731, 1.0681, 1.0707, 1.0692]}
    md = build({**DECEMBER, **fx}, "EXS1.DE", "SPY")
    assert {t: m.sessions for t, m in md.last_moves.items()} == {
        "EXS1.DE": 4,
        "SPY": 0,
        "SAP.DE": 1,
    }
    warnings = {i.ticker: i.message for i in md.issues if i.severity == "warning"}
    assert set(warnings) == {"EXS1.DE", "SPY"}
    assert "3 trading days (2026-12-18, 2026-12-21, 2026-12-22)" in warnings["EXS1.DE"]
    assert "1 trading day (2026-12-22)" in warnings["SPY"]
    held = build_risk_report(md).holdings
    assert {h.ticker: h.last_move.sessions for h in held} == {"EXS1.DE": 4, "SPY": 0}
    # Bridging itself is unchanged: zero returns, then the whole move.
    np.testing.assert_allclose(md.returns["EXS1.DE"].iloc[-4:], [0, 0, 0, 216.1 / 207.5 - 1])


def test_frozen_demo_data_separates_gaps_from_holidays() -> None:
    """Five years of real prices: two missing ETF prices, and no holiday mistaken for one."""
    issues = frozen_dataset().windows[5].issues
    warnings = {i.ticker: i.message for i in issues if i.severity == "warning"}
    assert set(warnings) == {"EXS1.DE", "IWDA.AS"}
    assert "1 trading day (2025-10-24)" in warnings["EXS1.DE"]
    assert "1 trading day (2026-03-06)" in warnings["IWDA.AS"]
    sap = [i.message for i in issues if i.ticker == "SAP.DE"]
    assert sap == ["26 days bridged while its market was closed"]
    assert {m.sessions for m in frozen_dataset().market.last_moves.values()} == {1}
