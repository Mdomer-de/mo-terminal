"""Assemble a complete portfolio risk report from clean market data."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd
from scipy import stats

from engine.data.gaps import LastMove
from engine.data.market import DataIssue, MarketData
from engine.risk import correlation as corr_mod
from engine.risk import drawdown as dd_mod
from engine.risk import market_sensitivity as ms
from engine.risk import performance as perf
from engine.risk import rolling
from engine.risk import var as var_mod
from engine.risk.volatility import annualized_volatility, ewma_volatility

CONFIDENCES = (0.95, 0.99)
LONG_HORIZON_DAYS = 10


@dataclass(frozen=True, slots=True)
class RiskSettings:
    notional_eur: float = 1_000_000.0
    risk_free_annual: float = 0.0
    ewma_lambda: float = 0.94
    mc_simulations: int = 50_000
    mc_dof: float = 5.0
    rolling_vol_window: int = 63
    rolling_beta_window: int = 126
    rolling_var_window: int = 250
    beta_method: ms.BetaMethod = ms.DEFAULT_BETA_METHOD


@dataclass(frozen=True, slots=True)
class Kpis:
    total_return: float
    annualized_return: float
    annualized_volatility: float
    ewma_volatility: float
    beta: float
    beta_by_method: dict[str, float]
    correlation_to_benchmark: float
    tracking_error: float
    sharpe: float
    sortino: float
    max_drawdown: float
    current_drawdown: float
    var_95: float
    cvar_95: float
    var_99: float
    diversification_ratio: float
    average_correlation: float
    skewness: float
    excess_kurtosis: float


@dataclass(frozen=True, slots=True)
class VarRow:
    method: str
    confidence: float
    var_1d: float
    cvar_1d: float | None
    var_10d: float
    var_1d_eur: float
    cvar_1d_eur: float | None


@dataclass(frozen=True, slots=True)
class BacktestRow:
    confidence: float
    observations: int
    exceptions: int
    expected: float
    p_value: float
    zone: str


@dataclass(frozen=True, slots=True)
class HoldingRisk:
    ticker: str
    weight: float
    currency: str
    source: str
    last_price_eur: float
    day_change: float
    period_return: float
    annualized_volatility: float
    beta: float
    var_95: float
    last_move: LastMove  # what day_change covers: usually one trading day


@dataclass(frozen=True, slots=True)
class DrawdownInfo:
    max_drawdown: float
    peak_date: str | None
    trough_date: str | None
    recovery_date: str | None
    duration_days: int | None
    current_drawdown: float


@dataclass(frozen=True, slots=True)
class Histogram:
    edges: list[float]
    counts: list[int]
    normal_density: list[float]  # expected count per bin under a fitted normal


@dataclass(frozen=True, slots=True)
class CorrelationMatrix:
    labels: list[str]
    matrix: list[list[float]]


@dataclass(frozen=True, slots=True)
class TimeSeries:
    dates: list[str]
    series: dict[str, list[float | None]]


@dataclass(frozen=True, slots=True)
class RiskReport:
    as_of: str
    start: str
    end: str
    observations: int
    benchmark: str
    base_currency: str
    data_source: str
    settings: RiskSettings
    kpis: Kpis
    var_table: list[VarRow]
    backtests: list[BacktestRow]
    holdings: list[HoldingRisk]
    drawdown: DrawdownInfo
    histogram: Histogram
    correlation: CorrelationMatrix
    timeseries: TimeSeries
    issues: list[DataIssue]


def _finite(x: float) -> float | None:
    return None if x is None or not math.isfinite(x) else float(x)


def _iso(ts: pd.Timestamp | None) -> str | None:
    return None if ts is None else ts.date().isoformat()


def _series_payload(frame: pd.DataFrame) -> TimeSeries:
    return TimeSeries(
        dates=[d.date().isoformat() for d in frame.index],
        series={
            str(c): [_finite(v) for v in frame[c].to_numpy(dtype=float)] for c in frame.columns
        },
    )


def _var_rows(
    r: pd.Series, md: MarketData, s: RiskSettings
) -> tuple[list[VarRow], var_mod.MonteCarloResult]:
    mu, sigma = float(r.mean()), float(r.std(ddof=1))
    skew, kurt = float(stats.skew(r)), float(stats.kurtosis(r))
    mc = var_mod.monte_carlo_simulation(
        md.returns, md.weights, n_sims=s.mc_simulations, distribution="t", dof=s.mc_dof
    )
    rows: list[VarRow] = []
    for c in CONFIDENCES:
        estimates: list[tuple[str, float, float | None]] = [
            ("Historical", var_mod.historical_var(r, c), var_mod.historical_cvar(r, c)),
            (
                "Parametric (normal)",
                var_mod.parametric_var(mu, sigma, c),
                var_mod.parametric_cvar(mu, sigma, c),
            ),
            ("Cornish-Fisher", var_mod.cornish_fisher_var(mu, sigma, skew, kurt, c), None),
            (f"Monte Carlo (t, {s.mc_dof:g} df)", mc.var(c), mc.cvar(c)),
        ]
        for method, v, cv in estimates:
            rows.append(
                VarRow(
                    method=method,
                    confidence=c,
                    var_1d=v,
                    cvar_1d=cv,
                    var_10d=var_mod.scale_to_horizon(v, LONG_HORIZON_DAYS),
                    var_1d_eur=v * s.notional_eur,
                    cvar_1d_eur=None if cv is None else cv * s.notional_eur,
                )
            )
    return rows, mc


def _histogram(r: pd.Series, bins: int = 60) -> Histogram:
    counts, edges = np.histogram(r.to_numpy(dtype=float), bins=bins)
    mu, sigma = float(r.mean()), float(r.std(ddof=1))
    cdf = stats.norm.cdf(edges, mu, sigma)
    expected = np.diff(cdf) * r.size
    return Histogram(
        edges=[float(e) for e in edges],
        counts=[int(c) for c in counts],
        normal_density=[float(e) for e in expected],
    )


def _holdings(md: MarketData, method: ms.BetaMethod) -> list[HoldingRisk]:
    rows = []
    for t in md.returns.columns:
        r = md.returns[t]
        rows.append(
            HoldingRisk(
                ticker=t,
                weight=float(md.weights[t]),
                currency=md.currencies[t],
                source=md.sources.get(t, "live"),
                last_price_eur=float(md.prices[t].iloc[-1]),
                day_change=float(md.prices[t].iloc[-1] / md.prices[t].iloc[-2] - 1),
                period_return=perf.total_return(r),
                annualized_volatility=annualized_volatility(r, md.returns_per_year),
                beta=ms.beta(r, md.benchmark_returns, method),
                var_95=var_mod.historical_var(r, 0.95),
                last_move=md.last_moves[t],
            )
        )
    return sorted(rows, key=lambda h: h.weight, reverse=True)


def build_risk_report(md: MarketData, settings: RiskSettings | None = None) -> RiskReport:
    s = settings or RiskSettings()
    r = md.portfolio_returns
    b = md.benchmark_returns
    per_year = md.returns_per_year
    var_rows, _ = _var_rows(r, md, s)
    dd = dd_mod.max_drawdown(r)
    ewma = ewma_volatility(r, per_year, s.ewma_lambda)
    m = s.beta_method
    corr = corr_mod.correlation_matrix(md.returns, m)

    backtests = []
    for c in CONFIDENCES:
        if len(r) > s.rolling_var_window + 20:
            bt = var_mod.backtest_historical_var(r, c, s.rolling_var_window)
            backtests.append(
                BacktestRow(c, bt.observations, bt.exceptions, bt.expected, bt.p_value, bt.zone)
            )

    kpis = Kpis(
        total_return=perf.total_return(r),
        annualized_return=perf.annualized_return(r, md.days_covered),
        annualized_volatility=annualized_volatility(r, per_year),
        ewma_volatility=float(ewma.iloc[-1]),
        beta=ms.beta(r, b, m),
        beta_by_method={method: ms.beta(r, b, method) for method in ms.BETA_METHODS},
        correlation_to_benchmark=ms.correlation(r, b, m),
        tracking_error=ms.tracking_error(r, b, per_year, m),
        sharpe=perf.sharpe_ratio(r, per_year, s.risk_free_annual),
        sortino=perf.sortino_ratio(r, per_year, s.risk_free_annual),
        max_drawdown=dd.max_drawdown,
        current_drawdown=dd.current_drawdown,
        var_95=var_mod.historical_var(r, 0.95),
        cvar_95=var_mod.historical_cvar(r, 0.95),
        var_99=var_mod.historical_var(r, 0.99),
        diversification_ratio=corr_mod.diversification_ratio(md.returns, md.weights),
        average_correlation=corr_mod.average_pairwise_correlation(corr),
        skewness=float(stats.skew(r)),
        excess_kurtosis=float(stats.kurtosis(r)),
    )

    wealth = dd_mod.wealth_index(r) * 100
    bench_wealth = dd_mod.wealth_index(b) * 100
    panel = pd.DataFrame(
        {
            "portfolio": wealth,
            "benchmark": bench_wealth,
            "drawdown": dd_mod.drawdown_series(r),
            "benchmark_drawdown": dd_mod.drawdown_series(b),
            "rolling_vol": rolling.rolling_volatility(r, per_year, s.rolling_vol_window),
            "ewma_vol": ewma,
            "rolling_beta": rolling.rolling_beta(r, b, s.rolling_beta_window, m),
            "rolling_var_95": rolling.rolling_historical_var(r, 0.95, s.rolling_var_window),
            "daily_return": r,
        }
    )

    return RiskReport(
        as_of=pd.Timestamp.now(tz="UTC").isoformat(timespec="seconds"),
        start=r.index[0].date().isoformat(),
        end=r.index[-1].date().isoformat(),
        observations=int(r.size),
        benchmark=md.benchmark,
        base_currency="EUR",
        data_source=md.data_source,
        settings=s,
        kpis=kpis,
        var_table=var_rows,
        backtests=backtests,
        holdings=_holdings(md, m),
        drawdown=DrawdownInfo(
            max_drawdown=dd.max_drawdown,
            peak_date=_iso(dd.peak_date),
            trough_date=_iso(dd.trough_date),
            recovery_date=_iso(dd.recovery_date),
            duration_days=dd.duration_days,
            current_drawdown=dd.current_drawdown,
        ),
        histogram=_histogram(r),
        correlation=CorrelationMatrix(
            labels=[str(c) for c in corr.columns],
            matrix=[[float(v) for v in row] for row in corr.to_numpy(dtype=float)],
        ),
        timeseries=_series_payload(panel),
        issues=list(md.issues),
    )
