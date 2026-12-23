"""Risk contributions against hand-checked and published values."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from engine.risk import var as var_mod
from engine.risk.contribution import ADD_STEP, HoldingContribution, risk_contributions
from tests.engine.regression import frozen_dataset

# Four days on which the first two columns are unrelated (their products add up to zero).
UP_DOWN = np.array([1.0, -1.0, 1.0, -1.0])
UP_UP = np.array([1.0, 1.0, -1.0, -1.0])
TO_UNIT = np.sqrt(3 / 4)  # scales the patterns to a sample standard deviation of 1


def returns(**columns: np.ndarray) -> pd.DataFrame:
    days = pd.date_range("2026-01-01", periods=len(next(iter(columns.values()))))
    return pd.DataFrame(columns, index=days)


def by_ticker(rows: tuple[HoldingContribution, ...]) -> dict[str, HoldingContribution]:
    return {r.ticker: r for r in rows}


def test_two_equal_unrelated_holdings_share_the_risk_equally() -> None:
    r = returns(A=UP_DOWN / 100, B=UP_UP / 100)
    c = risk_contributions(r, pd.Series({"A": 0.5, "B": 0.5}), 0.95)
    assert [h.risk_share for h in c.holdings] == pytest.approx([0.5, 0.5])


def test_published_two_currency_example() -> None:
    """Jorion, Value at Risk (3rd ed.), ch. 7: $2m in CAD (5% volatility) and $1m in EUR (12%),
    uncorrelated. The CAD position carries 41.0% of the VaR, the EUR position 59.0%."""
    r = returns(CAD=UP_DOWN * TO_UNIT * 0.05, EUR=UP_UP * TO_UNIT * 0.12)
    c = risk_contributions(r, pd.Series({"CAD": 2 / 3, "EUR": 1 / 3}), 0.95)
    assert [h.risk_share for h in c.holdings] == pytest.approx([0.0100 / 0.0244, 0.0144 / 0.0244])
    assert c.var * 3 == pytest.approx(1.644854 * np.sqrt(0.0244), rel=1e-6)  # $0.257m
    assert [round(h.var * 3, 3) for h in c.holdings] == [0.105, 0.152]


def test_cash_adds_no_risk_and_selling_it_changes_nothing() -> None:
    r = returns(A=UP_DOWN / 100, CASH=np.zeros(4))
    cash = by_ticker(risk_contributions(r, pd.Series({"A": 0.6, "CASH": 0.4}), 0.99).holdings)[
        "CASH"
    ]
    assert (cash.risk_share, cash.var, cash.tail_loss) == (0, 0, 0)
    assert (cash.var_if_added, cash.var_if_sold) == pytest.approx((0, 0), abs=1e-15)


def test_a_hedge_has_a_negative_share() -> None:
    """Weighted moves +0.8 and -0.1 net to 0.7: shares 8/7 and -1/7."""
    r = returns(A=UP_DOWN / 100, HEDGE=-0.5 * UP_DOWN / 100)
    c = risk_contributions(r, pd.Series({"A": 0.8, "HEDGE": 0.2}), 0.95)
    assert [h.risk_share for h in c.holdings] == pytest.approx([8 / 7, -1 / 7])
    assert by_ticker(c.holdings)["HEDGE"].var_if_sold > 0  # selling the hedge raises the risk


def test_worst_days_by_hand() -> None:
    """The worst day costs 4%: 3 points from A and 1 from B."""
    r = returns(
        A=np.array([0.01, -0.06, 0.02, 0.00, 0.01]), B=np.array([0.00, -0.02, 0.01, 0.01, 0.0])
    )
    c = risk_contributions(r, pd.Series({"A": 0.5, "B": 0.5}), 0.95)
    assert c.tail_days == 1
    assert c.cvar == pytest.approx(0.04)
    assert [h.tail_loss for h in c.holdings] == pytest.approx([0.03, 0.01])
    assert [h.tail_share for h in c.holdings] == pytest.approx([0.75, 0.25])


@pytest.mark.parametrize("confidence", [0.95, 0.99])
@pytest.mark.parametrize("years", [1, 3, 5])
def test_parts_add_up_to_the_numbers_on_the_var_tab(years: int, confidence: float) -> None:
    md = frozen_dataset().lookback(years)
    p = md.portfolio_returns
    c = risk_contributions(md.returns, md.weights, confidence)
    var = var_mod.parametric_var(float(p.mean()), float(p.std(ddof=1)), confidence)
    assert c.var == pytest.approx(var, rel=1e-12)
    assert sum(h.risk_share for h in c.holdings) == pytest.approx(1, rel=1e-12)
    assert sum(h.var for h in c.holdings) == pytest.approx(var, rel=1e-12)
    assert c.cvar == pytest.approx(var_mod.historical_cvar(p, confidence), rel=1e-12)
    assert sum(h.tail_loss for h in c.holdings) == pytest.approx(c.cvar, rel=1e-12)


def test_adding_and_selling_match_a_full_recalculation() -> None:
    md = frozen_dataset().lookback(3)
    c = risk_contributions(md.returns, md.weights, 0.99)

    def var_at(weights: pd.Series) -> float:
        p = md.returns @ weights
        return var_mod.parametric_var(float(p.mean()), float(p.std(ddof=1)), 0.99)

    for h in c.holdings:
        more, less = md.weights.copy(), md.weights.copy()
        more[h.ticker] += ADD_STEP
        less[h.ticker] = 0.0
        assert h.var_if_added == pytest.approx(var_at(more) - c.var, rel=1e-9)
        assert h.var_if_sold == pytest.approx(var_at(less) - c.var, rel=1e-9)


def test_a_single_holding_carries_all_the_risk() -> None:
    c = risk_contributions(returns(A=UP_DOWN / 100), pd.Series({"A": 1.0}), 0.95)
    (only,) = c.holdings
    assert (only.risk_share, only.tail_share) == pytest.approx((1, 1))
    assert only.var_if_sold == pytest.approx(-c.var)
