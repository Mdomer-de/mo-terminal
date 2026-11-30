"""Risk models checked against hand-calculated or published reference values."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd
import pytest

from engine.risk import correlation as corr
from engine.risk import drawdown as dd
from engine.risk import market_sensitivity as ms
from engine.risk import performance as perf
from engine.risk import rolling, var
from engine.risk.volatility import annualized_volatility, ewma_variance, ewma_volatility


def series(values: list[float]) -> pd.Series:
    return pd.Series(values, index=pd.bdate_range("2024-01-01", periods=len(values)), dtype=float)


# --- Volatility --------------------------------------------------------------------------


def test_annualized_volatility_hand_checked() -> None:
    # returns +1%, -1% alternating: sample sd = 0.01 * sqrt(n/(n-1)); n=4 -> 0.011547
    r = series([0.01, -0.01, 0.01, -0.01])
    assert annualized_volatility(r) == pytest.approx(0.01 * math.sqrt(4 / 3) * math.sqrt(252))


def test_annualized_volatility_needs_two_points() -> None:
    assert math.isnan(annualized_volatility(series([0.01])))


def test_ewma_variance_recursion_hand_checked() -> None:
    # lambda 0.9: s0 = 1e-4; s1 = .9e-4 + .1*4e-4 = 1.3e-4; s2 = 1.17e-4 + .1e-4 = 1.27e-4
    out = ewma_variance(series([0.01, 0.02, -0.01]), lam=0.9)
    assert out.to_list() == pytest.approx([1e-4, 1.3e-4, 1.27e-4])
    assert ewma_volatility(series([0.01, 0.02, -0.01]), lam=0.9).iloc[-1] == pytest.approx(
        math.sqrt(1.27e-4 * 252)
    )


def test_ewma_rejects_bad_lambda() -> None:
    with pytest.raises(ValueError):
        ewma_variance(series([0.01]), lam=1.0)


# --- Beta / correlation ----------------------------------------------------------------


def test_beta_of_scaled_series_is_scale() -> None:
    b = series([0.01, -0.02, 0.015, 0.003, -0.007])
    assert ms.beta(2 * b + 0.001, b) == pytest.approx(2.0)
    assert ms.correlation(-b, b) == pytest.approx(-1.0)
    assert ms.tracking_error(b, b) == pytest.approx(0.0)


def test_beta_with_flat_benchmark_is_nan() -> None:
    assert math.isnan(ms.beta(series([0.01, 0.02, 0.0]), series([0.0, 0.0, 0.0])))


# --- VaR / CVaR --------------------------------------------------------------------------


def test_parametric_var_matches_normal_quantile() -> None:
    # z_0.95 = 1.6448536, z_0.99 = 2.3263479 (published normal tables)
    assert var.parametric_var(0.0, 0.01, 0.95) == pytest.approx(0.016448536, rel=1e-7)
    assert var.parametric_var(0.0005, 0.01, 0.99) == pytest.approx(0.023263479 - 0.0005)


def test_parametric_cvar_matches_closed_form() -> None:
    # ES_0.95 = sigma * phi(1.6448536)/0.05 = 0.01 * 0.10313564/0.05 = 0.020627128
    assert var.parametric_cvar(0.0, 0.01, 0.95) == pytest.approx(0.020627128, rel=1e-6)


def test_cornish_fisher_reduces_to_normal_without_skew_or_kurtosis() -> None:
    assert var.cornish_fisher_var(0.0, 0.01, 0.0, 0.0, 0.99) == pytest.approx(
        var.parametric_var(0.0, 0.01, 0.99)
    )
    # fat tails raise 99% VaR
    assert var.cornish_fisher_var(0.0, 0.01, 0.0, 3.0, 0.99) > var.parametric_var(0.0, 0.01, 0.99)


def test_historical_var_and_cvar_hand_checked() -> None:
    # returns -1%..-100% plus zeros; 101 points 0..-1.00 step 0.01
    r = np.linspace(-1.0, 0.0, 101)
    # 5% quantile with linear interpolation: position 0.05*100 = 5 -> -0.95
    assert var.historical_var(r, 0.95) == pytest.approx(0.95)
    # tail = values <= -0.95: -1.00..-0.95 (6 values), mean -0.975
    assert var.historical_cvar(r, 0.95) == pytest.approx(0.975)


def test_confidence_validation() -> None:
    with pytest.raises(ValueError):
        var.historical_var(np.array([0.1, 0.2]), 0.3)


def test_monte_carlo_normal_converges_to_parametric() -> None:
    rng = np.random.default_rng(0)
    returns = pd.DataFrame(rng.normal(0, 0.01, size=(2000, 2)), columns=["A", "B"])
    w = pd.Series({"A": 0.5, "B": 0.5})
    mc = var.monte_carlo_simulation(returns, w, n_sims=200_000, distribution="normal", seed=1)
    sigma_p = float(np.sqrt(w.to_numpy() @ var.shrunk_covariance(returns) @ w.to_numpy()))
    mu_p = float(returns.mean().to_numpy() @ w.to_numpy())
    assert mc.var(0.99) == pytest.approx(var.parametric_var(mu_p, sigma_p, 0.99), rel=0.02)


def test_monte_carlo_t_preserves_variance_but_fattens_tail() -> None:
    rng = np.random.default_rng(0)
    returns = pd.DataFrame(rng.normal(0, 0.01, size=(1500, 3)), columns=list("ABC"))
    w = pd.Series({"A": 0.3, "B": 0.3, "C": 0.4})
    normal = var.monte_carlo_simulation(returns, w, 200_000, "normal", seed=3)
    student = var.monte_carlo_simulation(returns, w, 200_000, "t", dof=5, seed=3)
    assert student.simulated.std() == pytest.approx(normal.simulated.std(), rel=0.03)
    assert student.cvar(0.99) > normal.cvar(0.99)


def test_monte_carlo_rejects_low_dof() -> None:
    frame = pd.DataFrame({"A": [0.01, -0.01, 0.02]})
    with pytest.raises(ValueError):
        var.monte_carlo_simulation(frame, pd.Series({"A": 1.0}), distribution="t", dof=2)


def test_square_root_of_time() -> None:
    assert var.scale_to_horizon(0.02, 10) == pytest.approx(0.02 * math.sqrt(10))


def test_kupiec_lr_hand_checked() -> None:
    # n=250, x=5, p=0.01: LR = -2[245 ln .99 + 5 ln .01] + 2[245 ln .98 + 5 ln .02] = 1.9568
    lr, p_value = var.kupiec_pof(5, 250, 0.99)
    assert lr == pytest.approx(1.9568, abs=1e-3)
    assert p_value == pytest.approx(0.1618, abs=1e-3)
    assert var.kupiec_pof(0, 250, 0.99)[0] == pytest.approx(-2 * 250 * math.log(0.99))


def test_basel_traffic_light_thresholds() -> None:
    # Basel (1996): 250 days at 99% -> 0-4 green, 5-9 yellow, 10+ red
    assert var.basel_zone(4, 250, 0.99) == "green"
    assert var.basel_zone(5, 250, 0.99) == "yellow"
    assert var.basel_zone(9, 250, 0.99) == "yellow"
    assert var.basel_zone(10, 250, 0.99) == "red"


def test_backtest_counts_exceptions() -> None:
    rng = np.random.default_rng(7)
    r = pd.Series(rng.normal(0, 0.01, 1250))
    bt = var.backtest_historical_var(r, 0.99, window=250)
    assert bt.observations == 1000
    assert bt.expected == pytest.approx(10.0)
    assert 0 <= bt.exceptions < 30
    with pytest.raises(ValueError):
        var.backtest_historical_var(r.iloc[:100], 0.99, window=250)


# --- Drawdown --------------------------------------------------------------------------


def test_max_drawdown_hand_checked() -> None:
    # wealth: 1.1, 0.88, 0.968, 1.1616 -> peak 1.1 (day 1), trough 0.88 (day 2): -20%
    r = series([0.10, -0.20, 0.10, 0.20])
    stats = dd.max_drawdown(r)
    assert stats.max_drawdown == pytest.approx(-0.20)
    assert stats.peak_date == r.index[0]
    assert stats.trough_date == r.index[1]
    assert stats.recovery_date == r.index[3]
    assert stats.current_drawdown == pytest.approx(0.0)


def test_drawdown_counts_initial_capital_as_peak() -> None:
    r = series([-0.10, -0.10])
    stats = dd.max_drawdown(r)
    assert stats.max_drawdown == pytest.approx(-0.19)
    assert stats.recovery_date is None and stats.duration_days is None


def test_no_drawdown_for_rising_series() -> None:
    assert dd.max_drawdown(series([0.01, 0.02])).max_drawdown == 0.0


# --- Rolling, correlation, performance -------------------------------------------------


def test_rolling_metrics_shapes_and_values() -> None:
    b = series([0.01, -0.02, 0.015, 0.003, -0.007, 0.002])
    assert rolling.rolling_beta(3 * b, b, window=3).dropna().to_list() == pytest.approx([3.0] * 4)
    vol = rolling.rolling_volatility(b, window=3)
    assert vol.iloc[2] == pytest.approx(b.iloc[:3].std() * math.sqrt(252))
    assert rolling.rolling_historical_var(b, 0.95, window=3).notna().sum() == 4


def test_diversification_ratio() -> None:
    rng = np.random.default_rng(1)
    x = rng.normal(0, 0.01, 500)
    identical = pd.DataFrame({"A": x, "B": x})
    assert corr.diversification_ratio(identical, pd.Series({"A": 0.5, "B": 0.5})) == pytest.approx(
        1.0
    )
    independent = pd.DataFrame({"A": x, "B": rng.normal(0, 0.01, 500)})
    assert corr.diversification_ratio(independent, pd.Series({"A": 0.5, "B": 0.5})) > 1.3


def test_average_pairwise_correlation() -> None:
    m = pd.DataFrame([[1, 0.2, 0.4], [0.2, 1, 0.6], [0.4, 0.6, 1]], dtype=float)
    assert corr.average_pairwise_correlation(m) == pytest.approx(0.4)
    assert math.isnan(corr.average_pairwise_correlation(m.iloc[:1, :1]))


def test_performance_hand_checked() -> None:
    r = series([0.10, -0.05])
    assert perf.total_return(r) == pytest.approx(1.1 * 0.95 - 1)
    assert perf.annualized_return(r, periods=2) == pytest.approx(0.045)
    flat = series([0.01, 0.01, 0.01])
    assert math.isnan(perf.sharpe_ratio(flat))
    mixed = series([0.02, -0.01, 0.03, -0.02])
    downside = math.sqrt((0.01**2 + 0.02**2) / 4)
    assert perf.sortino_ratio(mixed) == pytest.approx(0.005 / downside * math.sqrt(252))
