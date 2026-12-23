"""Custom shocks: sensitivities recovered from known series, and hand-checked shock results."""

from __future__ import annotations

import math
from datetime import date

import numpy as np
import pandas as pd
import pytest

from engine.data.portfolio import load_demo_portfolio
from engine.errors import DataUnavailableError
from engine.scenarios import (
    Sensitivity,
    Shock,
    apply_shock,
    crisis_moves,
    measure_sensitivities,
    saved_history,
    shock_portfolio,
)
from tests.engine.test_scenarios import FakeProvider

END = date(2026, 11, 30)
DAYS = pd.bdate_range("2023-06-01", END)


def _walk(seed: int, scale: float) -> pd.Series:
    steps = np.random.default_rng(seed).normal(0, scale, len(DAYS))
    return pd.Series(np.cumsum(steps), index=DAYS)


US, EUROPE, RATES, DOLLAR = _walk(1, 0.01), _walk(2, 0.01), _walk(3, 0.05), _walk(4, 0.004)
FACTORS = {
    "^GSPC": 100 * np.exp(US),
    "^STOXX50E": 100 * np.exp(EUROPE),
    "^TNX": 4 + 0.2 * RATES,
    "EURUSD=X": 1.1 * np.exp(-DOLLAR),  # a stronger dollar means fewer dollars per euro
}


def _share(us: float = 0, europe: float = 0, rates: float = 0, dollar: float = 0) -> pd.Series:
    """A share with exactly these links, plus a little noise of its own."""
    noise = _walk(9, 0.001)
    return 50 * np.exp(us * US + europe * EUROPE + rates * 0.2 * RATES + dollar * DOLLAR + noise)


def _measure(failed: tuple[str, ...] = (), **shares: pd.Series):
    series = {**FACTORS, **{t.replace("_", "."): s for t, s in shares.items()}}
    tickers = [t.replace("_", ".") for t in shares]
    return measure_sensitivities(tickers, FakeProvider(series, failed), END)


# --- measuring --------------------------------------------------------------------------------


def test_known_links_are_recovered() -> None:
    out = _measure(X_DE=_share(us=0.6, europe=0.5, rates=-0.05, dollar=0.4))
    s = out.holdings[0]
    assert (s.ticker, s.kind, s.stand_in) == ("X.DE", "measured", None)
    assert (s.us, s.europe, s.rates, s.dollar) == pytest.approx((0.6, 0.5, -0.05, 0.4), abs=0.03)
    assert s.r_squared > 0.95 and s.weeks > 150
    assert out.complete and not out.issues


def test_unclear_links_are_zero() -> None:
    s = _measure(X_DE=_share(europe=1.2)).holdings[0]
    assert s.europe == pytest.approx(1.2, abs=0.03)
    assert (s.us, s.rates, s.dollar) == (0.0, 0.0, 0.0)


def test_dollar_listing_takes_the_dollar_in_full() -> None:
    s = _measure(AAPL=_share(us=1.1)).holdings[0]
    assert s.us == pytest.approx(1.1, abs=0.03)
    assert s.dollar == 1.0


def test_opposite_share_links_keep_only_the_stronger() -> None:
    s = _measure(NVDA=_share(us=2.5, europe=-0.5)).holdings[0]
    assert s.us > 2.0 and s.europe == 0.0


def test_young_share_uses_its_home_index() -> None:
    young = _share(europe=2.0).iloc[-60:]
    out = _measure(NEW_AS=young)
    s = out.holdings[0]
    assert (s.kind, s.stand_in) == ("estimated", "Euro-area share index")
    assert (s.us, s.europe) == pytest.approx((0.0, 1.0), abs=1e-9)
    assert any("less than a year" in i.message for i in out.issues) and out.complete


def test_young_asset_without_a_home_index_is_left_out() -> None:
    out = _measure(X_DE=_share(europe=1.0), **{"NEW-USD": _share(us=1.0).iloc[-60:]})
    assert [s.ticker for s in out.holdings] == ["X.DE"]
    assert any(i.ticker == "NEW-USD" and "left out" in i.message for i in out.issues)
    assert out.complete


def test_failed_download_is_an_error_and_never_estimated() -> None:
    out = _measure(failed=("BAD.DE",), X_DE=_share(europe=1.0), BAD_DE=_share(europe=1.0))
    assert [s.ticker for s in out.holdings] == ["X.DE"]
    assert [(i.ticker, i.severity) for i in out.issues] == [("BAD.DE", "error")]
    assert not out.complete


def test_a_missing_market_series_or_no_holdings_raises() -> None:
    with pytest.raises(DataUnavailableError, match=r"\^TNX"):
        _measure(failed=("^TNX",), X_DE=_share(europe=1.0))
    with pytest.raises(DataUnavailableError, match="None of the holdings"):
        _measure(failed=("X.DE",), X_DE=_share(europe=1.0))


def test_demo_portfolio_links_make_sense() -> None:
    demo = load_demo_portfolio()
    out = measure_sensitivities(demo.tickers, saved_history(), END)
    by = {s.ticker: s for s in out.holdings}
    assert list(by) == demo.tickers and out.complete
    assert by["SPY"].us == pytest.approx(1.0, abs=0.01)
    assert by["EXS1.DE"].europe == pytest.approx(0.94, abs=0.05) and by["EXS1.DE"].us == 0
    assert by["AGG"].rates == pytest.approx(-0.057, abs=0.005)  # about its published duration
    assert all(s.us >= 0 and s.europe >= 0 for s in out.holdings)
    assert all(s.dollar == 1.0 for t, s in by.items() if "." not in t)


def test_crisis_moves_are_the_published_ones() -> None:
    moves = {c.id: m for c, m in crisis_moves()}
    assert moves["gfc-2008"].us == pytest.approx(-0.5678, abs=1e-4)
    assert moves["covid-2020"].us == pytest.approx(-0.3392, abs=1e-4)
    assert moves["rates-2022"].rates == pytest.approx(2.27, abs=0.02)  # 1.63% to 3.90%
    assert moves["rates-2022"].dollar == pytest.approx(0.17, abs=0.01)


# --- shocking ---------------------------------------------------------------------------------


def _s(ticker: str = "X", **links: float) -> Sensitivity:
    full = {"us": 0.0, "europe": 0.0, "rates": 0.0, "dollar": 0.0, **links}
    return Sensitivity(ticker, "measured", None, **full, r_squared=0.5, weeks=156)


def test_beta_one_moves_with_the_market() -> None:
    assert sum(apply_shock(_s(us=1), Shock(us=-0.5)).values()) == pytest.approx(-0.5)
    assert sum(apply_shock(_s(dollar=1), Shock(dollar=-0.1)).values()) == pytest.approx(-0.1)


def test_hand_checked_combination() -> None:
    """0.8^1.5 x 0.7^0.5 x e^(-0.06 x 2) x 0.9 - 1"""
    parts = apply_shock(_s(us=1.5, europe=0.5, rates=-0.06, dollar=1), Shock(-0.2, -0.3, 2.0, -0.1))
    expected = 0.8**1.5 * 0.7**0.5 * math.exp(-0.12) * 0.9 - 1
    assert sum(parts.values()) == pytest.approx(expected)
    assert all(v < 0 for v in parts.values())


def test_no_loss_beyond_everything_and_no_shock_no_change() -> None:
    assert sum(apply_shock(_s(us=4), Shock(us=-0.9)).values()) > -1
    assert set(apply_shock(_s(us=1, europe=1, rates=1, dollar=1), Shock()).values()) == {0.0}


def test_offsetting_shocks_split_cleanly() -> None:
    parts = apply_shock(_s(us=1, dollar=1), Shock(us=-0.2, dollar=0.25))  # 0.8 x 1.25 = 1
    assert sum(parts.values()) == pytest.approx(0.0, abs=1e-12)
    assert parts["dollar"] == pytest.approx(math.log(1.25))


def test_portfolio_parts_add_up() -> None:
    holdings = [_s("A", us=1), _s("B", europe=1, dollar=1)]
    o = shock_portfolio(holdings, Shock(-0.2, -0.4, 0, -0.1), pd.Series({"A": 3.0, "B": 1.0}))
    assert o.returns == pytest.approx({"A": -0.2, "B": 0.6 * 0.9 - 1})
    assert o.total_return == pytest.approx(0.75 * -0.2 + 0.25 * (0.6 * 0.9 - 1))
    assert sum(o.by_factor.values()) == pytest.approx(o.total_return)
    assert o.by_factor["us"] == pytest.approx(-0.15)


@pytest.mark.parametrize("bad", [{"us": -1.0}, {"europe": -1.5}, {"dollar": -1.0}])
def test_impossible_shocks_are_refused(bad: dict[str, float]) -> None:
    with pytest.raises(ValueError, match="more than 100%"):
        Shock(**bad)
