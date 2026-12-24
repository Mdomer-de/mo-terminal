"""The fixed start of the investment story: 3 January 2022, whatever today's date is."""

from __future__ import annotations

from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from api.service import dataset_out
from engine.data.dataset import build_dataset, history_start, window_start
from engine.data.portfolio import Portfolio, load_demo_portfolio
from engine.data.providers import PriceFetch
from engine.data.rates import SavedRates
from engine.milestones import INCEPTION, LAUNCH
from engine.portfolio import PortfolioPositions, build_positions, since_launch
from tests.engine.regression import FROZEN_PRICES

DEMO = load_demo_portfolio()


class LongerHistory:
    """The frozen prices, continued with replayed past days so 'today' can lie in the future."""

    def __init__(self, until: date, late: dict[str, str] | None = None) -> None:
        past = pd.read_csv(FROZEN_PRICES, index_col=0, parse_dates=True)
        for ticker, first in (late or {}).items():
            past.loc[past.index < pd.Timestamp(first), ticker] = np.nan
        filled = past.ffill()
        days = pd.bdate_range(past.index[-1] + pd.Timedelta(days=1), until)
        moves = np.resize(
            np.nan_to_num(filled.pct_change().iloc[500:900].to_numpy()), (len(days), past.shape[1])
        )
        future = np.cumprod(1 + moves, axis=0) * filled.iloc[-1].to_numpy()
        self.prices = pd.concat([past, pd.DataFrame(future, index=days, columns=past.columns)])

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        window = self.prices.loc[pd.Timestamp(start) : pd.Timestamp(end)]
        have = [t for t in tickers if t in window]
        return PriceFetch(window[have], dict.fromkeys(have, "snapshot"), {})


FUTURE = LongerHistory(date(2028, 6, 30))


def held(end: date) -> PortfolioPositions:
    m = build_dataset(DEMO, FUTURE, end).market
    return build_positions(m.prices, m.weights, m.currencies, 1_000_000.0)


def test_the_dates_mo_chose() -> None:
    assert date(2022, 1, 3) == INCEPTION
    assert date(2026, 11, 30) == LAUNCH


def test_moving_today_forward_changes_neither_start_nor_shares_nor_cost() -> None:
    first = held(date(2026, 11, 30))
    assert first.inception == INCEPTION
    for end in (date(2026, 12, 1), date(2026, 12, 23), date(2027, 2, 1), date(2028, 6, 30)):
        later = held(end)
        assert later.inception == INCEPTION
        assert later.as_of > first.as_of
        for a, b in zip(first.positions, later.positions, strict=True):
            assert (a.ticker, a.cost_eur) == (b.ticker, b.cost_eur)
            assert a.shares == pytest.approx(b.shares, rel=1e-12)


@pytest.mark.parametrize("end", [date(2027, 1, 4), date(2027, 1, 20), date(2028, 6, 30)])
def test_the_panel_keeps_the_start_after_the_five_year_window_has_passed_it(end: date) -> None:
    assert window_start(end, 5) > INCEPTION
    ds = build_dataset(DEMO, FUTURE, end)
    assert pd.Timestamp(INCEPTION) in ds.market.prices.index
    assert ds.holding_start == pd.Timestamp(INCEPTION)
    # The five-year lookback itself still rolls.
    assert ds.windows[5].start >= pd.Timestamp(window_start(end, 5))
    assert ds.lookback(5).prices.index[0] == ds.windows[5].start


def test_history_reaches_back_a_week_further_for_exchanges_closed_on_the_start_day() -> None:
    assert history_start(date(2026, 11, 30)) == window_start(date(2026, 11, 30), 5)
    assert history_start(date(2030, 1, 1)) == INCEPTION - timedelta(days=7)
    # London, Toronto, Tokyo and Sydney were closed: their last price before the day counts.
    provider = LongerHistory(date(2027, 6, 1))
    provider.prices.loc[pd.Timestamp(INCEPTION), "SAP.DE"] = np.nan
    ds = build_dataset(DEMO, provider, date(2027, 6, 1))
    assert ds.holding_start == pd.Timestamp(INCEPTION)
    assert ds.holding_limited_by == ()


def test_a_holding_with_a_shorter_history_moves_the_start_and_is_named() -> None:
    provider = LongerHistory(date(2026, 12, 23), late={"META": "2023-05-16"})
    own = Portfolio.from_weights({"SAP.DE": 0.5, "META": 0.5})
    ds = build_dataset(own, provider, date(2026, 12, 23))
    assert ds.holding_start == pd.Timestamp("2023-05-16")
    assert ds.holding_limited_by == ("META",)
    m = ds.market
    assert build_positions(m.prices, m.weights, m.currencies, 1000.0).inception == date(2023, 5, 16)


def test_the_dataset_carries_the_dates_for_the_browser() -> None:
    out = dataset_out(build_dataset(DEMO, FUTURE, date(2027, 1, 20)), SavedRates())
    assert out.holding_period is not None
    assert out.holding_period.model_dump() == {
        "start": "2022-01-03",
        "intended_start": "2022-01-03",
        "limited_by": [],
        "launch": "2026-11-30",
    }
    assert out.dates[0] < "2022-01-03"


# --- Since launch --------------------------------------------------------------------------

DAYS = pd.DatetimeIndex(["2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02"])
PRICES = pd.DataFrame({"A": [5.0, 10.0, 11.0, 12.0], "B": [9.0, 20.0, 20.0, 19.0]}, index=DAYS)
MARKET = pd.Series([1.0, 100.0, 101.0, 109.0], index=DAYS)
WEIGHTS = pd.Series({"A": 1.0, "B": 3.0})


def test_since_launch_by_hand() -> None:
    r = since_launch(PRICES, MARKET, WEIGHTS)
    assert r is not None
    # A quarter grew 20%, three quarters lost 5%: 5% - 3.75%.
    assert r.total_return == pytest.approx(0.0125)
    assert r.benchmark_return == pytest.approx(0.09)  # shown although the market did better
    assert (r.start, r.as_of) == (date(2026, 11, 30), date(2026, 12, 2))


def test_since_launch_needs_a_day_after_the_launch_and_a_price_on_it() -> None:
    assert since_launch(PRICES.iloc[:1], MARKET.iloc[:1], WEIGHTS) is None
    assert since_launch(PRICES.iloc[:2], MARKET.iloc[:2], WEIGHTS) is None
    assert since_launch(PRICES.iloc[2:], MARKET.iloc[2:], WEIGHTS) is None
