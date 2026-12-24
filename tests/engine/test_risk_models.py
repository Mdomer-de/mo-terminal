"""Risk models checked against hand-calculated or published reference values."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd
import pytest

from engine.annual import annualise, days_covered, returns_per_year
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
    assert annualized_volatility(r, 260) == pytest.approx(0.01 * math.sqrt(4 / 3) * math.sqrt(260))


def test_annualized_volatility_needs_two_points() -> None:
    assert math.isnan(annualized_volatility(series([0.01]), 260))


def test_ewma_variance_recursion_hand_checked() -> None:
    # lambda 0.9: s0 = 1e-4; s1 = .9e-4 + .1*4e-4 = 1.3e-4; s2 = 1.17e-4 + .1e-4 = 1.27e-4
    out = ewma_variance(series([0.01, 0.02, -0.01]), lam=0.9)
    assert out.to_list() == pytest.approx([1e-4, 1.3e-4, 1.27e-4])
    assert ewma_volatility(series([0.01, 0.02, -0.01]), 260, lam=0.9).iloc[-1] == pytest.approx(
        math.sqrt(1.27e-4 * 260)
    )


def test_ewma_rejects_bad_lambda() -> None:
    with pytest.raises(ValueError):
        ewma_variance(series([0.01]), lam=1.0)


# --- Beta / correlation ----------------------------------------------------------------


def test_beta_of_scaled_series_is_scale() -> None:
    b = series([0.01, -0.02, 0.015, 0.003, -0.007])
    assert ms.beta(2 * b + 0.001, b) == pytest.approx(2.0)
    assert ms.correlation(-b, b) == pytest.approx(-1.0)
    assert ms.tracking_error(b, b, 260) == pytest.approx(0.0)


def test_beta_with_flat_benchmark_is_nan() -> None:
    assert math.isnan(ms.beta(series([0.01, 0.02, 0.0]), series([0.0, 0.0, 0.0])))


# --- Non-synchronous trading: weekly and Dimson estimators -------------------------------


def asynchronous_market(true_beta: float, n: int = 60_000) -> tuple[pd.Series, pd.Series]:
    """US asset vs. a European-close benchmark. Each day's market shock has a part ``v`` that
    happens while both markets trade and a part ``u`` after the benchmark has closed, which the
    benchmark only shows the next day: a_t = beta (v_t + u_t), b_t = v_t + u_{t-1}.
    Var(u) = Var(v), so half of the variance falls in the closing-time gap."""
    rng = np.random.default_rng(7)
    v, u = rng.normal(0, 0.01, n), rng.normal(0, 0.01, n)
    a = true_beta * (v + u)
    b = v + np.concatenate([[0.0], u[:-1]])
    index = pd.bdate_range("2000-01-03", periods=n)  # starts on a Monday
    return pd.Series(a, index=index), pd.Series(b, index=index)


def test_daily_beta_is_biased_and_weekly_dimson_correct_it() -> None:
    # Analytic values for Var(u) = Var(v):
    #   daily  = beta * Var(v) / (Var(v) + Var(u))             = 1.2 * 1/2   = 0.60
    #   weekly = beta * (5 Var(v) + 4 Var(u)) / (10 Var(v))    = 1.2 * 9/10  = 1.08
    #            (4 of 5 after-close shocks land in the same Mon-Fri week)
    #   dimson = beta (the lead coefficient recovers the after-close part) = 1.20
    a, b = asynchronous_market(1.2)
    assert ms.beta(a, b, "daily") == pytest.approx(0.60, abs=0.02)
    assert ms.beta(a, b, "weekly") == pytest.approx(1.08, abs=0.03)
    assert ms.beta(a, b, "dimson") == pytest.approx(1.20, abs=0.02)
    # Correlation: daily = Var(v) / sqrt(2 Var * 2 Var) = 0.5; Dimson adds the lead: 1.0
    assert ms.correlation(a, b, "daily") == pytest.approx(0.50, abs=0.02)
    assert ms.correlation(a, b, "dimson") == pytest.approx(1.00, abs=0.02)
    assert ms.correlation(a, b, "weekly") > 0.85
    # Tracking error shrinks once the timing noise is removed
    assert ms.tracking_error(a, b, 260, "dimson") < ms.tracking_error(a, b, 260, "daily")


def test_dimson_beta_is_sum_of_lead_lag_coefficients_exactly() -> None:
    rng = np.random.default_rng(3)
    b = pd.Series(rng.normal(0, 0.01, 300), index=pd.bdate_range("2024-01-01", periods=300))
    # a_t = 0.5 b_t + 2 b_{t+1} + 0.25 b_{t-1}: an exact fit, so the Dimson beta is 2.75
    a = 0.5 * b + 2 * b.shift(-1) + 0.25 * b.shift(1)
    assert ms.beta(a.dropna(), b, "dimson") == pytest.approx(2.75, rel=1e-9)
    assert ms.beta(3 * b, b, "dimson") == pytest.approx(3.0, rel=1e-9)
    assert math.isnan(ms.beta(series([0.01, 0.02, 0.0]), series([0.01, 0.0, 0.02]), "dimson"))


def test_weekly_compounding_hand_checked() -> None:
    # Mon-Fri at +1% then Mon-Tue at -1%: 1.01^5 - 1 and 0.99^2 - 1
    weekly = ms.to_weekly(series([0.01] * 5 + [-0.01] * 2).to_frame("x"))["x"]
    assert weekly.to_list() == pytest.approx([0.0510100501, -0.0199])
    assert [d.day_name() for d in weekly.index] == ["Friday", "Friday"]


def one_move_per_week(moves: list[float]) -> pd.Series:
    """Daily returns that are zero except on Wednesdays, so each weekly return equals that
    day's return and scaling is exact (compounding is otherwise not linear)."""
    return series([x for m in moves for x in (0.0, 0.0, m, 0.0, 0.0)])


def test_weekly_beta_correlation_tracking_error_exact_cases() -> None:
    b = one_move_per_week([0.01, -0.02, 0.015, 0.003, -0.007, 0.012])
    noise = one_move_per_week([0.002, -0.001, 0.0, 0.001, -0.002, 0.0])
    assert ms.beta(2 * b, b, "weekly") == pytest.approx(2.0, rel=1e-6)
    assert ms.correlation(b + noise, b, "weekly") < 1.0
    assert ms.tracking_error(b, b, 260, "weekly") == pytest.approx(0.0)
    # Weekly active returns annualise with 52 periods, whatever the number of daily returns
    active = ms.to_weekly((2 * b - b).to_frame("x"))["x"]
    assert ms.tracking_error(2 * b, b, 260, "weekly") == pytest.approx(active.std() * math.sqrt(52))
    assert ms.tracking_error(2 * b, b, 260) == pytest.approx(b.std() * math.sqrt(260))


def test_correlation_matrix_methods() -> None:
    a, b = asynchronous_market(1.0, n=5_000)
    frame = pd.DataFrame({"US": a, "EU": b})
    daily = corr.correlation_matrix(frame, "daily")
    dimson = corr.correlation_matrix(frame, "dimson")
    weekly = corr.correlation_matrix(frame, "weekly")
    assert daily.loc["US", "EU"] == pytest.approx(0.5, abs=0.03)
    assert dimson.loc["US", "EU"] == pytest.approx(1.0, abs=0.03)
    assert weekly.loc["US", "EU"] > daily.loc["US", "EU"] + 0.2
    assert np.allclose(np.diag(dimson), 1.0)
    assert dimson.loc["US", "EU"] == dimson.loc["EU", "US"]


def test_rolling_beta_weekly_and_dimson() -> None:
    rng = np.random.default_rng(5)
    moves = one_move_per_week(list(rng.normal(0, 0.01, 40)))
    weekly = rolling.rolling_beta(3 * moves, moves, window=50, method="weekly").dropna()
    assert weekly.to_list() == pytest.approx([3.0] * len(weekly))
    assert weekly.index[0] >= pd.Timestamp("2024-01-01") + pd.Timedelta(weeks=9)  # 10 weeks
    b = pd.Series(rng.normal(0, 0.01, 200), index=pd.bdate_range("2024-01-01", periods=200))
    a = (0.5 * b + 2 * b.shift(-1)).dropna()
    dimson = rolling.rolling_beta(a, b, window=40, method="dimson").dropna()
    assert len(dimson) == len(a) - 39
    assert dimson.to_list() == pytest.approx([2.5] * len(dimson))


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
    sigma_p = float(np.sqrt(w.to_numpy() @ var.asset_covariance(returns) @ w.to_numpy()))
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


def test_monte_carlo_keeps_the_measured_risk_unless_there_are_too_few_days() -> None:
    """Shrinking pulls correlations towards zero and hides part of the risk. It is only used when
    there are fewer than ten daily returns per holding."""
    rng = np.random.default_rng(5)
    market = rng.normal(0, 0.01, size=(250, 1))
    returns = pd.DataFrame(market + rng.normal(0, 0.01, size=(250, 12)))
    w = np.full(12, 1 / 12)
    measured = float((returns.to_numpy() @ w).std(ddof=1))

    def modelled(frame: pd.DataFrame) -> float:
        return float(np.sqrt(w @ var.asset_covariance(frame) @ w))

    assert modelled(returns) == pytest.approx(measured, rel=1e-12)
    assert modelled(returns.iloc[:120]) == pytest.approx(
        float((returns.iloc[:120].to_numpy() @ w).std(ddof=1)), rel=1e-12
    )
    few = returns.iloc[:119]
    assert modelled(few) < 0.99 * float((few.to_numpy() @ w).std(ddof=1))
    assert np.linalg.cond(var.asset_covariance(few)) < np.linalg.cond(few.cov().to_numpy())
    assert var.asset_covariance(returns[[0]]).shape == (1, 1)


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
    vol = rolling.rolling_volatility(b, 260, window=3)
    assert vol.iloc[2] == pytest.approx(b.iloc[:3].std() * math.sqrt(260))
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
    assert perf.annualized_return(r, days=365) == pytest.approx(0.045)
    assert perf.annualized_return(r, days=730) == pytest.approx(math.sqrt(1.045) - 1)
    flat = series([0.01, 0.01, 0.01])
    assert math.isnan(perf.sharpe_ratio(flat, 260))
    mixed = series([0.02, -0.01, 0.03, -0.02])
    downside = math.sqrt((0.01**2 + 0.02**2) / 4)
    assert perf.sortino_ratio(mixed, 260) == pytest.approx(0.005 / downside * math.sqrt(260))
    # 2.6% a year in cash is 0.01% on each of 260 days
    assert perf.sharpe_ratio(mixed, 260, 0.026) == pytest.approx(
        0.0049 / mixed.std() * math.sqrt(260)
    )


def test_a_year_is_counted_not_assumed() -> None:
    days = pd.DatetimeIndex(["2026-01-02", "2026-01-05", "2026-01-07", "2026-01-12"])
    returns = pd.Series([0.01, 0.0, -0.01], index=days[1:])
    assert days_covered(days[0], returns) == 10
    assert returns_per_year(days[0], returns) == pytest.approx(3 * 365 / 10)
    assert annualise(1.21, 730) == pytest.approx(0.1)
    assert annualise(1.21, 0) == 0.0


@pytest.mark.parametrize("rows", [250, 778, 1300])
def test_covariance_matches_exact_arithmetic(rows: int) -> None:
    """Guards against a faulty linear-algebra build: numpy 2.6.0rc1 computed X.T @ X wrongly
    above ~600 rows, which moved the 3Y Monte Carlo VaR by 10%."""
    x = np.random.default_rng(3).standard_normal((rows, 12)) * 0.01
    columns = [[float(v) for v in col] for col in x.T]
    means = [math.fsum(c) / rows for c in columns]
    exact = [
        [
            math.fsum((a - mi) * (b - mj) for a, b in zip(ci, cj, strict=True)) / (rows - 1)
            for cj, mj in zip(columns, means, strict=True)
        ]
        for ci, mi in zip(columns, means, strict=True)
    ]
    np.testing.assert_allclose(pd.DataFrame(x).cov().to_numpy(), exact, rtol=1e-9, atol=1e-15)
