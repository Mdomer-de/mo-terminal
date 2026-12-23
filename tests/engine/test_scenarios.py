"""Crisis replays: real prices where they exist, labelled estimates where they do not."""

from __future__ import annotations

from datetime import UTC, date, datetime

import numpy as np
import pandas as pd
import pytest

from engine.data.providers import PriceFetch
from engine.errors import DataUnavailableError
from engine.scenarios import CRISES, outcome, replay_crises, saved_history
from engine.scenarios.replay import HISTORY_START, PADDING
from engine.scenarios.stand_ins import estimated_growth, stand_in_for

COVID = next(c for c in CRISES if c.id == "covid-2020")
GFC = next(c for c in CRISES if c.id == "gfc-2008")
TODAY = date(2026, 12, 23)
NOW = datetime(2026, 12, 23, 20, tzinfo=UTC)
WORLD = "^990100-USD-STRD"


class FakeProvider:
    """Serves the given series; tickers listed in ``failed`` behave like a failed download."""

    def __init__(self, series: dict[str, pd.Series], failed: tuple[str, ...] = ()) -> None:
        self.frame = pd.DataFrame(series)
        self.failed = failed

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        got = [t for t in tickers if t in self.frame.columns and t not in self.failed]
        frame = self.frame.loc[pd.Timestamp(start) : pd.Timestamp(end), got].dropna(how="all")
        errors = {t: "download failed (Timeout)" for t in tickers if t not in got}
        return PriceFetch(frame, dict.fromkeys(got, "live"), errors)


def _days(start: str = "2007-09-20", end: str = "2026-12-23") -> pd.DatetimeIndex:
    return pd.bdate_range(start, end)


def _fall(crisis_start: date, crisis_end: date, total: float) -> pd.Series:
    """100 until the crisis starts, then a straight line to 100 * (1 + total), then flat."""
    days = _days()
    s = pd.Series(np.nan, index=days)
    s.loc[: pd.Timestamp(crisis_start)] = 100.0
    s.loc[pd.Timestamp(crisis_end) :] = 100.0 * (1 + total)
    return s.interpolate("index")


def _noisy(seed: int, beta: float = 1.0, base: pd.Series | None = None) -> pd.Series:
    """A random index, or a share whose log returns are exactly ``beta`` times those of one."""
    days = _days()
    if base is None:
        r = np.random.default_rng(seed).normal(0, 0.01, len(days))
        return pd.Series(100 * np.exp(np.cumsum(r)), index=days)
    return pd.Series(50 * (base / base.iloc[0]) ** beta, index=days)


def _replay(provider: FakeProvider, tickers: list[str], benchmark: str = "BENCH.DE"):
    return replay_crises(tickers, provider, TODAY, benchmark, NOW)


# --- definitions ------------------------------------------------------------------------------


def test_crisis_dates_are_the_us_peak_and_low() -> None:
    """Mo's brief names the crises; the dates are the US index's closing high and low."""
    fetch = saved_history().fetch(["^GSPC"], HISTORY_START, TODAY)
    us = fetch.prices["^GSPC"].dropna()
    published = {"gfc-2008": -0.5678, "covid-2020": -0.3392, "rates-2022": -0.2543}
    assert [c.id for c in CRISES] == list(published)
    for crisis in CRISES:
        around = us.loc[pd.Timestamp(crisis.start - PADDING) : pd.Timestamp(crisis.end + PADDING)]
        window = around.loc[pd.Timestamp(crisis.start) :]
        assert window.idxmax().date() == crisis.start
        assert window.idxmin().date() == crisis.end
        fall = window.loc[pd.Timestamp(crisis.end)] / window.iloc[0] - 1
        assert fall == pytest.approx(published[crisis.id], abs=1e-4)


@pytest.mark.parametrize(
    ("ticker", "index", "tracks"),
    [
        ("AAPL", "^GSPC", False),
        ("SAP.DE", "^GDAXI", False),
        ("MC.PA", "^STOXX50E", False),
        ("VOLV-B.ST", "^STOXX50E", False),
        ("BP.L", "^FTSE", False),
        ("EXS1.DE", "^GDAXI", True),
        ("IWDA.AS", WORLD, True),
    ],
)
def test_stand_in_is_the_home_market(ticker: str, index: str, tracks: bool) -> None:
    s = stand_in_for(ticker)
    assert s is not None
    assert (s.index, s.tracks) == (index, tracks)


@pytest.mark.parametrize("ticker", ["BTC-USD", "^NDX", "GC=F", "EURUSD=X"])
def test_no_stand_in_without_a_home_exchange(ticker: str) -> None:
    assert stand_in_for(ticker) is None


# --- the estimate -----------------------------------------------------------------------------


def test_estimated_growth_compounds_beta() -> None:
    index = pd.Series([200.0, 100.0, 150.0])
    assert estimated_growth(index, 1.0).tolist() == pytest.approx([1.0, 0.5, 0.75])
    assert estimated_growth(index, 2.0).tolist() == pytest.approx([1.0, 0.25, 0.5625])
    assert estimated_growth(index, 0.0).tolist() == pytest.approx([1.0, 1.0, 1.0])


def test_no_estimate_can_lose_more_than_everything() -> None:
    """A straight-line beta would turn -57% x 2.3 into -131%."""
    crash = pd.Series([100.0, 43.0])
    assert -1.0 < estimated_growth(crash, 2.3).iloc[-1] - 1 < -0.8


# --- replays ----------------------------------------------------------------------------------


def test_actual_prices_are_replayed_in_eur() -> None:
    """Share -50% in dollars while the dollar rises 25%: 0.5 x 1.25 = -37.5% in euros."""
    provider = FakeProvider(
        {
            "SAP.DE": _fall(COVID.start, COVID.end, -0.30),
            "AAPL": _fall(COVID.start, COVID.end, -0.50),
            "BENCH.DE": _fall(COVID.start, COVID.end, -0.20),
            "EURUSD=X": _fall(COVID.start, COVID.end, -0.20) / 100,  # 1.00 -> 0.80 $ per EUR
        }
    )
    covid = next(r for r in _replay(provider, ["SAP.DE", "AAPL"]).replays if r.crisis is COVID)
    assert covid.growth.index[0].date() == COVID.start
    assert covid.growth.index[-1].date() == COVID.end
    assert covid.growth.iloc[0].tolist() == [1.0, 1.0]
    assert covid.growth["SAP.DE"].iloc[-1] == pytest.approx(0.70)
    assert covid.growth["AAPL"].iloc[-1] == pytest.approx(0.625)
    assert covid.benchmark is not None
    assert covid.benchmark.iloc[-1] == pytest.approx(0.80)
    assert {t: b.kind for t, b in covid.bases.items()} == {
        "SAP.DE": "actual",
        "AAPL": "actual",
        "BENCH.DE": "actual",
    }


def test_young_share_uses_its_home_index_scaled_by_beta() -> None:
    index = _noisy(1)
    young = _noisy(2, beta=1.5, base=index).loc["2015-01-01":]
    provider = FakeProvider({"NEW.DE": young, "^GDAXI": index, "BENCH.DE": index})
    out = _replay(provider, ["NEW.DE"])
    gfc = next(r for r in out.replays if r.crisis is GFC)
    basis = gfc.bases["NEW.DE"]
    assert (basis.kind, basis.stand_in) == ("estimated", "German share index")
    assert basis.beta == pytest.approx(1.5, abs=0.02)
    moved = index.loc[pd.Timestamp(GFC.end)] / index.loc[pd.Timestamp(GFC.start)]
    assert gfc.growth["NEW.DE"].iloc[-1] == pytest.approx(moved**basis.beta)
    assert any(
        i.ticker == "NEW.DE" and "no prices at the start of this crisis" in i.message
        for i in gfc.issues
    )
    covid = next(r for r in out.replays if r.crisis is COVID)
    assert covid.bases["NEW.DE"].kind == "actual"
    assert out.complete


def test_estimate_for_a_us_share_adds_the_dollar_once() -> None:
    """Beta scales the share market only: -50% at beta ~1 and dollar +25% gives 0.5 x 1.25."""
    index = _fall(GFC.start, GFC.end, -0.50) * (_noisy(3) / _noisy(3).loc[:"2009-03-09"].iloc[-1])
    index.loc[: pd.Timestamp(GFC.end)] = _fall(GFC.start, GFC.end, -0.50)
    provider = FakeProvider(
        {
            "NEW": index.loc["2015-01-01":],
            "^GSPC": index,
            "BENCH.DE": _fall(GFC.start, GFC.end, -0.10),
            "EURUSD=X": _fall(GFC.start, GFC.end, -0.20) / 100,
        }
    )
    gfc = next(r for r in _replay(provider, ["NEW"]).replays if r.crisis is GFC)
    assert gfc.bases["NEW"].beta == pytest.approx(1.0)
    assert gfc.growth["NEW"].iloc[-1] == pytest.approx(0.625)


def test_index_fund_follows_its_own_index_in_euros() -> None:
    """The world index is in dollars; the fund is quoted in euros and carries that move."""
    world = _fall(GFC.start, GFC.end, -0.50)
    provider = FakeProvider(
        {
            "SAP.DE": _noisy(4),
            "IWDA.AS": world.loc["2009-09-25":],
            WORLD: world,
            "EURUSD=X": _fall(GFC.start, GFC.end, -0.20) / 100,
        }
    )
    gfc = next(r for r in _replay(provider, ["SAP.DE"], "IWDA.AS").replays if r.crisis is GFC)
    basis = gfc.bases["IWDA.AS"]
    assert (basis.kind, basis.stand_in, basis.beta) == ("estimated", "World share index", 1.0)
    assert gfc.benchmark is not None
    assert gfc.benchmark.iloc[-1] == pytest.approx(0.625)


def test_failed_download_is_never_estimated() -> None:
    index = _noisy(5)
    provider = FakeProvider(
        {"SAP.DE": index, "SIE.DE": index, "^GDAXI": index, "BENCH.DE": index},
        failed=("SIE.DE",),
    )
    out = _replay(provider, ["SAP.DE", "SIE.DE"])
    assert not out.complete
    for r in out.replays:
        assert list(r.growth.columns) == ["SAP.DE"]
        errors = [i for i in r.issues if i.severity == "error"]
        assert [i.ticker for i in errors] == ["SIE.DE"]
        assert "left out" in errors[0].message


def test_holding_without_prices_or_stand_in_is_left_out() -> None:
    index = _noisy(6)
    provider = FakeProvider(
        {
            "SAP.DE": index,
            "BTC-USD": index.loc["2014-09-17":],
            "BENCH.DE": index,
            "EURUSD=X": index / index,
        }
    )
    out = _replay(provider, ["SAP.DE", "BTC-USD"])
    gfc = next(r for r in out.replays if r.crisis is GFC)
    assert "BTC-USD" not in gfc.growth
    assert any(i.ticker == "BTC-USD" and "left out" in i.message for i in gfc.issues)
    assert out.complete  # nothing failed: it simply did not exist


def test_holding_whose_prices_stop_mid_crisis_is_estimated() -> None:
    index = _noisy(7)
    holed = index.copy()
    holed.loc["2020-03-02":"2020-04-30"] = np.nan
    provider = FakeProvider({"SAP.DE": holed, "^GDAXI": index, "BENCH.DE": index})
    covid = next(r for r in _replay(provider, ["SAP.DE"]).replays if r.crisis is COVID)
    assert covid.bases["SAP.DE"].kind == "estimated"
    assert any("incomplete" in i.message for i in covid.issues)


def test_missing_trading_day_is_reported() -> None:
    index = _noisy(8)
    gap = index.copy()
    gap.loc["2020-03-12"] = np.nan
    provider = FakeProvider({"SAP.DE": gap, "BENCH.DE": index})
    covid = next(r for r in _replay(provider, ["SAP.DE"]).replays if r.crisis is COVID)
    assert covid.bases["SAP.DE"].kind == "actual"
    assert any("2020-03-12" in i.message for i in covid.issues)


def test_crisis_with_no_usable_holding_is_empty_not_an_error() -> None:
    index = _noisy(10)
    provider = FakeProvider(
        {"BTC-USD": index.loc["2014-09-17":], "BENCH.DE": index, "EURUSD=X": index / index}
    )
    empty = {r.crisis.id: r.growth.empty for r in _replay(provider, ["BTC-USD"]).replays}
    assert empty == {"gfc-2008": True, "covid-2020": False, "rates-2022": False}


def test_peak_on_a_local_holiday_starts_from_the_previous_close() -> None:
    """Tokyo was closed on 3 January 2022: the replay starts from the last close before it."""
    tokyo = _noisy(11)
    tokyo.loc["2021-12-31":"2022-01-03"] = np.nan
    provider = FakeProvider({"7203.T": tokyo, "^N225": tokyo, "EURJPY=X": tokyo / tokyo})
    provider.frame["EURJPY=X"] = 1.0
    rates = next(
        r for r in _replay(provider, ["7203.T"], "^N225").replays if r.crisis.id == "rates-2022"
    )
    assert rates.bases["7203.T"].kind == "actual"
    assert rates.growth.index[0].date() == date(2022, 1, 3)
    expected = tokyo.loc["2022-10-12"] / tokyo.loc["2021-12-30"]
    assert rates.growth["7203.T"].iloc[-1] == pytest.approx(expected)


def test_hole_in_the_exchange_rate_is_filled_with_ecb_rates() -> None:
    """The price source has no EUR/USD for most of August 2008."""
    fx = pd.Series(1.25, index=_days())
    fx.loc["2008-08-11":"2008-08-25"] = np.nan
    provider = FakeProvider({"AAPL": fx / fx, "BENCH.DE": _noisy(12), "EURUSD=X": fx})
    provider.frame["AAPL"] = 100.0
    gfc = next(r for r in _replay(provider, ["AAPL"]).replays if r.crisis is GFC)
    assert gfc.bases["AAPL"].kind == "actual"
    ecb = 1.4704  # published ECB reference rate for 18 August 2008
    assert gfc.growth.loc["2008-08-18", "AAPL"] == pytest.approx(1.25 / ecb)
    assert gfc.growth["AAPL"].iloc[-1] == pytest.approx(1.0)


def test_nothing_usable_raises() -> None:
    with pytest.raises(DataUnavailableError):
        _replay(FakeProvider({"BENCH.DE": _noisy(9)}), ["SAP.DE"])


# --- the portfolio ----------------------------------------------------------------------------


def _toy() -> pd.DataFrame:
    days = pd.DatetimeIndex(["2020-02-19", "2020-02-20", "2020-02-21"])
    return pd.DataFrame({"A": [1.0, 0.5, 0.8], "B": [1.0, 1.0, 1.2]}, index=days)


def test_outcome_by_hand() -> None:
    """60% A, 40% B, held: day 2 = 0.6x0.5 + 0.4 = 0.70; day 3 = 0.48 + 0.48 = 0.96."""
    o = outcome(_toy(), pd.Series({"A": 0.6, "B": 0.4}))
    assert o.path.tolist() == pytest.approx([1.0, 0.70, 0.96])
    assert o.total_return == pytest.approx(-0.04)
    assert o.worst_return == pytest.approx(-0.30)
    assert o.worst_date == date(2020, 2, 20)
    assert o.worst_day_return == pytest.approx(-0.30)
    assert o.worst_day_date == date(2020, 2, 20)
    assert o.contributions == pytest.approx({"A": -0.12, "B": 0.08})
    assert sum(o.contributions.values()) == pytest.approx(o.total_return)


def test_outcome_rescales_the_weights_it_can_use() -> None:
    o = outcome(_toy(), pd.Series({"A": 0.3, "B": 0.2, "MISSING": 0.5}))
    assert o.total_return == pytest.approx(-0.04)


def test_outcome_that_never_falls_has_no_worst_point_below_zero() -> None:
    o = outcome(_toy()[["B"]], pd.Series({"B": 1.0}))
    assert o.worst_return == 0.0
    assert o.worst_date == date(2020, 2, 19)


def test_demo_portfolio_replays() -> None:
    """Locks the published figures; independently recomputed from fresh prices (BUILD_LOG)."""
    from engine.data.portfolio import load_demo_portfolio

    demo = load_demo_portfolio()
    out = replay_crises(demo.tickers, saved_history(), TODAY, "IWDA.AS", NOW)
    assert out.complete
    got = {
        r.crisis.id: outcome(r.growth, pd.Series(demo.weights)).total_return for r in out.replays
    }
    assert got == pytest.approx(
        {"gfc-2008": -0.4434, "covid-2020": -0.3141, "rates-2022": -0.1929}, abs=1e-4
    )
    estimated = {
        r.crisis.id: [t for t, b in r.bases.items() if b.kind == "estimated"] for r in out.replays
    }
    assert estimated == {
        "gfc-2008": ["EXS1.DE", "IWDA.AS"],
        "covid-2020": [],
        "rates-2022": [],
    }
