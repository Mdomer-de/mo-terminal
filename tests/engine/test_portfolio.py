"""Portfolio monitoring: positions, XIRR and the what-if simulator against hand-checked values."""

from __future__ import annotations

from datetime import date

import pandas as pd
import pytest
from scipy.optimize import brentq

from engine.errors import DataUnavailableError, PortfolioError
from engine.portfolio import build_positions, simulate, xirr
from engine.portfolio.whatif import contribution_schedule
from engine.portfolio.xirr import _bisect, _newton, _times

# --- XIRR --------------------------------------------------------------------------------

# Published spreadsheet XIRR example (Microsoft's XIRR function reference): 0.373362535.
# Spreadsheets stop iterating at a 1e-8 tolerance; the exact root (checked with scipy's
# brentq to 1e-15) is 0.3733625335188, so the published figure is matched to 1e-8.
SPREADSHEET_FLOWS = [
    (date(2008, 1, 1), -10_000.0),
    (date(2008, 3, 1), 2_750.0),
    (date(2008, 10, 30), 4_250.0),
    (date(2009, 2, 15), 3_250.0),
    (date(2009, 4, 1), 2_750.0),
]


def test_xirr_matches_the_published_spreadsheet_example() -> None:
    assert xirr(SPREADSHEET_FLOWS) == pytest.approx(0.373362535, abs=1e-8)


def test_xirr_of_one_payment_is_the_compound_rate() -> None:
    # 2020 is a leap year: 366 days, so the rate is 10% compounded over 366/365 years.
    flows = [(date(2020, 1, 1), -1000.0), (date(2021, 1, 1), 1100.0)]
    assert xirr(flows) == pytest.approx(1.1 ** (365 / 366) - 1, rel=1e-12)


def test_xirr_handles_large_losses() -> None:
    flows = [(date(2020, 1, 1), -100.0), (date(2021, 1, 1), 1.0)]
    assert xirr(flows) == pytest.approx(0.01 ** (365 / 366) - 1, rel=1e-9)


def test_xirr_is_the_exact_root() -> None:
    assert xirr(SPREADSHEET_FLOWS) == pytest.approx(0.3733625335188313, abs=1e-12)


def test_bisection_agrees_with_newton() -> None:
    assert _bisect(_times(SPREADSHEET_FLOWS)) == pytest.approx(xirr(SPREADSHEET_FLOWS), abs=1e-10)


def test_bisection_takes_over_when_newton_overshoots() -> None:
    # Half the money lost in 30 days: from a 10% guess Newton steps below -100%.
    flows = [(date(2024, 1, 1), -100.0), (date(2024, 1, 31), 50.0)]
    assert _newton(_times(flows), 0.1) is None
    assert xirr(flows) == pytest.approx(0.5 ** (365 / 30) - 1, rel=1e-9)


def test_flows_without_a_rate_are_reported() -> None:
    # 100 - 200x + 150x^2 > 0 for every discount factor x: no rate solves it.
    flows = [(date(2020, 1, 1), 100.0), (date(2021, 1, 1), -200.0), (date(2022, 1, 1), 150.0)]
    with pytest.raises(PortfolioError, match="no internal rate"):
        xirr(flows)


def test_xirr_needs_money_in_and_out() -> None:
    with pytest.raises(PortfolioError):
        xirr([(date(2020, 1, 1), 100.0), (date(2021, 1, 1), 100.0)])


# --- Positions ---------------------------------------------------------------------------

DAYS = pd.DatetimeIndex(["2024-01-01", "2024-07-01", "2025-01-01"])
PRICES = pd.DataFrame({"A": [10.0, 11.0, 12.0], "B": [20.0, 20.0, 18.0]}, index=DAYS)


def test_positions_buy_once_at_target_weights_and_drift() -> None:
    p = build_positions(PRICES, pd.Series({"A": 1.0, "B": 1.0}), {"A": "USD"}, 1000.0)
    a, b = p.positions
    # 500 EUR each: 50 shares of A at 10, 25 shares of B at 20.
    assert (a.shares, b.shares) == (pytest.approx(50.0), pytest.approx(25.0))
    assert (a.value_eur, b.value_eur) == (pytest.approx(600.0), pytest.approx(450.0))
    assert (a.pnl_pct, b.pnl_pct) == (pytest.approx(0.2), pytest.approx(-0.1))
    assert a.weight == pytest.approx(600 / 1050)
    assert a.target_weight == pytest.approx(0.5)
    assert (a.day_change_eur, b.day_change_eur) == (pytest.approx(50.0), pytest.approx(-50.0))
    assert (a.currency, b.currency) == ("USD", "EUR")
    assert p.value_eur == pytest.approx(1050.0)
    assert p.pnl_eur == pytest.approx(50.0)
    assert p.day_change_eur == pytest.approx(0.0)
    assert p.cagr == pytest.approx(1.05 ** (365 / 366) - 1)
    assert (p.best.ticker, p.worst.ticker) == ("A", "B")
    assert list(p.history) == pytest.approx([1000.0, 1050.0, 1050.0])
    assert (p.inception, p.as_of) == (date(2024, 1, 1), date(2025, 1, 1))


def test_positions_reject_a_non_positive_amount() -> None:
    with pytest.raises(PortfolioError):
        build_positions(PRICES, pd.Series({"A": 1.0}), {}, 0.0)


# --- What-if -----------------------------------------------------------------------------

PLAN_DAYS = pd.DatetimeIndex(["2024-01-02", "2024-01-15", "2024-02-01", "2024-02-15", "2024-03-01"])
ONE = pd.DataFrame({"X": [100.0, 110.0, 100.0, 120.0, 150.0]}, index=PLAN_DAYS)


def test_schedule_buys_on_day_one_and_each_months_first_trading_day() -> None:
    flows = contribution_schedule(PLAN_DAYS, 1000.0, 100.0)
    assert list(flows) == [1100.0, 0.0, 100.0, 0.0, 100.0]


def test_savings_plan_by_hand() -> None:
    r = simulate(ONE, ONE["X"], pd.Series({"X": 1.0}), 0.0, 100.0)
    # Shares: 1 + 1 + 100/150; value 2.667 x 150 = 400 for 300 paid in.
    assert r.contributed_eur == pytest.approx(300.0)
    assert r.instalments == 3
    assert r.portfolio.final_value_eur == pytest.approx(400.0)
    assert r.portfolio.profit_eur == pytest.approx(100.0)
    # Time-weighted growth equals the price growth (150/100), whatever was paid in.
    days = (PLAN_DAYS[-1] - PLAN_DAYS[0]).days
    assert r.portfolio.time_weighted_return == pytest.approx(1.5 ** (365 / days) - 1)
    # Index 1, 1.1, 1.0, 1.2, 1.5: worst fall 1.1 -> 1.0; months +10%, +9.09%, +25%.
    assert r.portfolio.max_drawdown == pytest.approx(1.0 / 1.1 - 1)
    assert r.portfolio.worst_month == pytest.approx(1.2 / 1.1 - 1)
    assert r.portfolio.worst_month_label == "2024-02"
    # Money-weighted: independent root-finder on the same cash flows.
    flows = [(-100.0, 0), (-100.0, 30), (-100.0, 59), (400.0, 59)]
    expected = brentq(lambda x: sum(cf / (1 + x) ** (d / 365) for cf, d in flows), -0.99, 100)
    assert r.portfolio.money_weighted_return == pytest.approx(expected, rel=1e-9)
    assert list(r.contributed) == pytest.approx([100.0, 100.0, 200.0, 200.0, 300.0])


def test_lump_sum_money_weighted_return_equals_cagr() -> None:
    r = simulate(ONE, ONE["X"], pd.Series({"X": 1.0}), 1000.0, 0.0)
    days = (PLAN_DAYS[-1] - PLAN_DAYS[0]).days
    assert r.portfolio.final_value_eur == pytest.approx(1500.0)
    assert r.portfolio.money_weighted_return == pytest.approx(1.5 ** (365 / days) - 1, rel=1e-9)
    assert r.instalments == 0


def test_benchmark_gets_the_same_cash_flows_and_profit_splits_by_holding() -> None:
    two = PRICES.copy()
    two.index = pd.DatetimeIndex(["2024-01-02", "2024-02-01", "2024-03-01"])
    bench = pd.Series([50.0, 55.0, 60.0], index=two.index)
    r = simulate(two, bench, pd.Series({"A": 0.5, "B": 0.5}), 1000.0, 100.0)
    # Benchmark: 1100/50 + 100/55 + 100/60 units, valued at 60.
    units = 1100 / 50 + 100 / 55 + 100 / 60
    assert r.benchmark.final_value_eur == pytest.approx(units * 60)
    assert r.benchmark.profit_eur == pytest.approx(units * 60 - 1300)
    assert sum(c.profit_eur for c in r.contributions) == pytest.approx(r.portfolio.profit_eur)
    assert sum(c.invested_eur for c in r.contributions) == pytest.approx(1300.0)


@pytest.mark.parametrize(("lump", "monthly"), [(0.0, 0.0), (-1.0, 100.0), (100.0, -5.0)])
def test_what_if_rejects_bad_amounts(lump: float, monthly: float) -> None:
    with pytest.raises(PortfolioError):
        simulate(ONE, ONE["X"], pd.Series({"X": 1.0}), lump, monthly)


def test_what_if_needs_about_a_month() -> None:
    short = ONE.iloc[:2]
    with pytest.raises(DataUnavailableError):
        simulate(short, short["X"], pd.Series({"X": 1.0}), 100.0, 0.0)


# --- Classification ----------------------------------------------------------------------


def test_known_and_unknown_securities() -> None:
    from engine.data.securities import UNCLASSIFIED, classify, classify_all

    assert classify("sap.de").sector == "Information Technology"
    unknown = classify("ZZZ.DE")
    assert (unknown.name, unknown.sector, unknown.country, unknown.asset_class) == (
        "ZZZ.DE",
        UNCLASSIFIED,
        UNCLASSIFIED,
        UNCLASSIFIED,
    )
    assert list(classify_all(["AGG", "X"])) == ["AGG", "X"]
