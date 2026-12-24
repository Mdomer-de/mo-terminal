"""Market drivers: links recovered from made-up returns, and hand-checked splits."""

from __future__ import annotations

from datetime import date

import numpy as np
import pandas as pd
import pytest

from engine.data.rates import RateHistory
from engine.data.securities import classify
from engine.errors import DataUnavailableError
from engine.factors import DRIVERS, DriverModel, measure_drivers, split_by_driver
from engine.factors.exposures import WEEKS, home_region
from tests.engine.factor_data import END, FixedFactors, generated_factors
from tests.engine.test_scenarios import FakeProvider

FACTORS = generated_factors()
DAYS = pd.bdate_range("2022-01-03", "2026-12-23")
FRIDAYS = pd.date_range("2022-01-07", "2026-10-30", freq="W-FRI")
ESTR = 0.02
_RNG = np.random.default_rng(5)
DOLLAR = pd.Series(_RNG.normal(0, 0.01, len(FRIDAYS)), index=FRIDAYS)
YIELD = pd.Series(4 + np.cumsum(_RNG.normal(0, 0.08, len(FRIDAYS))) * 0.2, index=FRIDAYS)


class Rates:
    def __init__(self, first: str = "2019-10-01") -> None:
        self.first = first

    def history(self) -> RateHistory:
        return RateHistory(pd.Series(ESTR, index=pd.bdate_range(self.first, "2026-12-23")), "ecb")


def _prices(weekly: pd.Series, scale: float = 100.0) -> pd.Series:
    """Daily closes that only change on Fridays, so that weekly returns are exactly ``weekly``."""
    level = scale * (1 + weekly).cumprod()
    return level.reindex(DAYS, method="ffill").bfill()


EURUSD = _prices(1 / (1 + DOLLAR) - 1, 1.1)
BASE = {"EURUSD=X": EURUSD, "^TNX": YIELD.reindex(DAYS, method="ffill").bfill()}


def _driver(region: str, name: str) -> pd.Series:
    """The series a holding is regressed on, built here from the definition."""
    if name == "dollar":
        return DOLLAR
    if name == "rates":
        return YIELD.diff().fillna(0.0)
    weekly = FACTORS.weekly(region)[name].reindex(FRIDAYS)  # type: ignore[arg-type]
    if name != "market":
        return weekly
    return (weekly if region == "us" else (1 + weekly) * (1 + DOLLAR) - 1) - ESTR / 52


def _returns(region: str, alpha: float = 0.0, noise: float = 0.0, seed: int = 1, **links: float):
    """Weekly EUR returns with exactly these links; ``alpha`` is a year's unexplained return."""
    out = pd.Series(ESTR / 52 + alpha / 52, index=FRIDAYS)
    for name, link in links.items():
        out = out + link * _driver(region, name)
    return out + np.random.default_rng(seed).normal(0, noise, len(FRIDAYS)) if noise else out


def _measure(series: dict[str, pd.Series], failed: tuple[str, ...] = (), **kwargs) -> DriverModel:
    provider = FakeProvider({**BASE, **series}, failed)
    options = {"factors": FixedFactors(FACTORS), "rates": Rates(), "end": date(2026, 12, 23)}
    return measure_drivers(list(series), provider, **{**options, **kwargs})


EU_LINKS = {
    "market": 1.2,
    "value": -0.5,
    "size": 0.3,
    "profitability": 0.2,
    "investment": -0.4,
    "momentum": 0.1,
    "rates": 0.03,
    "dollar": -0.25,
}


# --- links ------------------------------------------------------------------------------------


def test_known_links_are_recovered_exactly() -> None:
    model = _measure({"SAP.DE": _prices(_returns("europe", alpha=0.05, **EU_LINKS))})
    e = model.exposures[0]
    assert (model.weeks, model.start, model.end) == (WEEKS, date(2023, 11, 3), END)
    assert (e.ticker, e.region) == ("SAP.DE", "europe")
    assert dict(e.links) == pytest.approx(EU_LINKS, abs=1e-9)
    assert e.r_squared == pytest.approx(1.0)
    assert e.unexplained == pytest.approx(0.05, abs=1e-9)
    assert model.cash == pytest.approx(ESTR)
    assert model.complete and not model.issues


def test_us_share_shows_the_exchange_rate_under_the_dollar() -> None:
    """A share that follows the US market one to one in dollars, seen from the euro area."""
    local = FACTORS.weekly("us")["market"].reindex(FRIDAYS)
    model = _measure({"AAPL": _prices(local)})  # quoted in dollars
    e = model.exposures[0]
    assert e.region == "us"
    assert e.links["market"] == pytest.approx(1.0, abs=0.01)
    assert e.links["dollar"] == pytest.approx(1.0, abs=0.01)
    assert e.unexplained == pytest.approx(0.0, abs=0.01)
    others = [e.links[d] for d in DRIVERS if d not in ("market", "dollar")]
    assert others == pytest.approx([0.0] * 6, abs=0.01)


def test_t_statistics_match_statsmodels() -> None:
    import statsmodels.api as sm

    y = _returns("europe", noise=0.02, **EU_LINKS)
    model = _measure({"SAP.DE": _prices(y)})
    e = model.exposures[0]
    x = pd.DataFrame({d: _driver("europe", d) for d in DRIVERS}).iloc[-WEEKS:]
    ref = sm.OLS((y - ESTR / 52).iloc[-WEEKS:], sm.add_constant(x)).fit()
    assert list(e.links.values()) == pytest.approx(ref.params.iloc[1:].tolist(), abs=1e-9)
    assert list(e.t_stats.values()) == pytest.approx(ref.tvalues.iloc[1:].tolist(), rel=1e-7)
    assert e.r_squared == pytest.approx(ref.rsquared)
    split = split_by_driver(model, pd.Series({"SAP.DE": 1.0}))
    low, high = ref.conf_int().loc["const"] * 52
    assert (split.unexplained - split.margin, split.unexplained + split.margin) == pytest.approx(
        (low, high)
    )


# --- regions ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("ticker", "region"),
    [
        ("SAP.DE", "europe"),
        ("HSBA.L", "europe"),
        ("AAPL", "us"),
        ("AGG", "us"),
        ("IWDA.AS", "world"),
        ("ZZZZ", "us"),  # unknown, listed in the US
        ("ZZZZ.DE", None),  # unknown, listed in Europe: measured
        ("BTC-USD", None),
    ],
)
def test_home_region(ticker: str, region: str | None) -> None:
    assert home_region(ticker) == region


def test_unknown_fund_listed_in_germany_keeps_the_region_that_fits_best() -> None:
    assert classify("USFUND.DE").country == "Unclassified"
    fund = _returns("us", noise=0.001, market=1.0, dollar=1.0)
    model = _measure({"USFUND.DE": _prices(fund)})
    assert model.exposures[0].region == "us"
    assert model.exposures[0].r_squared > 0.99
    assert [(i.ticker, i.severity) for i in model.issues] == [("USFUND.DE", "info")]
    assert "closes hours before New York" in model.issues[0].message


# --- splitting --------------------------------------------------------------------------------


def _pair() -> tuple[DriverModel, pd.DataFrame]:
    y = pd.DataFrame(
        {
            "SAP.DE": _returns("europe", alpha=0.08, noise=0.015, seed=1, **EU_LINKS),
            "MSFT": _returns("us", alpha=-0.02, noise=0.01, seed=2, market=0.9, dollar=1.0),
        }
    )
    in_dollars = (1 + y["MSFT"]) / (1 + DOLLAR) - 1
    return _measure({"SAP.DE": _prices(y["SAP.DE"]), "MSFT": _prices(in_dollars)}), y


def test_shares_equal_the_covariance_of_each_part_with_the_portfolio() -> None:
    """The split from the summary tables equals the definition, computed week by week."""
    model, y = _pair()
    w = {"SAP.DE": 0.7, "MSFT": 0.3}
    split = split_by_driver(model, pd.Series(w))
    portfolio = sum(w[t] * y[t] for t in w).iloc[-WEEKS:]
    for d in DRIVERS:
        part = sum(
            w[e.ticker] * e.links[d] * _driver(e.region, d).iloc[-WEEKS:] for e in model.exposures
        )
        assert split.risk[d] == pytest.approx(part.cov(portfolio) / portfolio.var(), abs=1e-9)
        assert split.returns[d] == pytest.approx(part.mean() * 52, abs=1e-9)
    assert sum(split.risk.values()) + split.own_risk == pytest.approx(1.0)
    assert split.total_return == pytest.approx(portfolio.mean() * 52)


def test_uncertainty_of_the_unexplained_return_counts_common_noise() -> None:
    """Two copies of one share are no more certain than one."""
    y = _prices(_returns("europe", noise=0.02, **EU_LINKS))
    model = _measure({"SAP.DE": y, "SIE.DE": y})
    one = split_by_driver(model, pd.Series({"SAP.DE": 1.0, "SIE.DE": 0.0}))
    both = split_by_driver(model, pd.Series({"SAP.DE": 0.5, "SIE.DE": 0.5}))
    assert both.margin == pytest.approx(one.margin) and one.margin > 0


def test_weights_are_scaled_and_unknown_holdings_ignored() -> None:
    model, _ = _pair()
    a = split_by_driver(model, pd.Series({"SAP.DE": 0.7, "MSFT": 0.3}))
    b = split_by_driver(model, pd.Series({"SAP.DE": 7.0, "MSFT": 3.0, "OTHER": 5.0}))
    assert b == a
    with pytest.raises(DataUnavailableError, match="None of the holdings"):
        split_by_driver(model, pd.Series({"OTHER": 1.0}))


def test_prices_that_never_move_are_reported() -> None:
    model = _measure({"SAP.DE": pd.Series(10.0, index=DAYS)}, rates=ZeroRates())
    assert model.exposures[0].r_squared == 0.0
    with pytest.raises(DataUnavailableError, match="do not move"):
        split_by_driver(model, pd.Series({"SAP.DE": 1.0}))


class ZeroRates(Rates):
    def history(self) -> RateHistory:
        return RateHistory(super().history().rates * 0.0, "ecb")


# --- missing data -----------------------------------------------------------------------------


def test_young_holding_shortens_the_shared_weeks_and_says_so() -> None:
    old = _prices(_returns("europe", noise=0.01, **EU_LINKS))
    model = _measure({"SAP.DE": old, "SIE.DE": old.loc["2025-01-06":]})
    assert model.weeks == 94  # Friday 10 January 2025 to 30 October 2026
    assert model.tickers == ("SAP.DE", "SIE.DE")
    assert [(i.ticker, i.severity) for i in model.issues] == [("SIE.DE", "warning")]
    assert "every holding is measured on 94 weeks" in model.issues[0].message


def test_holdings_without_a_year_of_prices_or_without_recent_ones_are_left_out() -> None:
    old = _prices(_returns("europe", noise=0.01, **EU_LINKS))
    model = _measure(
        {"SAP.DE": old, "SIE.DE": old.loc["2026-03-02":], "ALV.DE": old.loc[:"2026-08-03"]}
    )
    assert model.tickers == ("SAP.DE",) and model.weeks == WEEKS
    notes = {i.ticker: i.message for i in model.issues}
    assert "only 34 weeks" in notes["SIE.DE"]
    assert "no prices up to 2026-10-30" in notes["ALV.DE"]
    with pytest.raises(DataUnavailableError, match="a year of prices"):
        _measure({"SIE.DE": old.loc["2026-03-02":]})


def test_failed_downloads() -> None:
    share = _prices(_returns("europe", noise=0.01, **EU_LINKS))
    model = _measure({"SAP.DE": share, "SIE.DE": share}, failed=("SIE.DE",))
    assert model.tickers == ("SAP.DE",) and not model.complete
    assert model.issues[0].severity == "error" and "Timeout" in model.issues[0].message
    with pytest.raises(DataUnavailableError, match="EURUSD=X"):
        _measure({"SAP.DE": share}, failed=("EURUSD=X",))


def test_factor_source_problems_are_raised() -> None:
    share = {"SAP.DE": _prices(_returns("europe", market=1.0))}
    with pytest.raises(DataUnavailableError, match="down"):
        _measure(share, factors=FixedFactors(DataUnavailableError("down")))
    with pytest.raises(DataUnavailableError, match="too short"):
        _measure(share, end=date(2022, 6, 30))
    with pytest.raises(DataUnavailableError, match="interest rate"):
        _measure(share, rates=Rates("2025-01-01"))


def test_later_factors_are_not_used() -> None:
    share = {"SAP.DE": _prices(_returns("europe", market=1.0))}
    model = _measure(share, end=date(2026, 6, 30))
    assert model.end == date(2026, 6, 26)
