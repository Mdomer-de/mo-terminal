"""Pydantic request/response schemas: the typed contract between engine and web."""

from __future__ import annotations

from datetime import date
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from engine.data.portfolio import MAX_HOLDINGS
from engine.portfolio.whatif import MAX_YEARS

MAX_CSV_BYTES = 100 * 1024

BetaMethod = Literal["daily", "weekly", "dimson"]
LookbackYears = Literal[1, 3, 5]


class Schema(BaseModel):
    model_config = ConfigDict(from_attributes=True, ser_json_inf_nan="null")


# --- Requests ----------------------------------------------------------------------------


class HoldingIn(Schema):
    ticker: str = Field(min_length=1, max_length=20, examples=["SAP.DE"])
    weight: float = Field(ge=0, examples=[0.12])


class DatasetRequest(Schema):
    """A portfolio (processed in memory only: never stored or logged) and its benchmark."""

    holdings: list[HoldingIn] = Field(min_length=1, max_length=MAX_HOLDINGS)
    benchmark: str = Field(default="IWDA.AS", max_length=20)


class MonteCarloRequest(DatasetRequest):
    lookback_years: LookbackYears = 3


class WhatIfRequest(DatasetRequest):
    """A lump sum and/or monthly savings plan into the portfolio over a past period."""

    start: date = Field(examples=["2019-01-01"])
    end: date | None = Field(default=None, description="defaults to the latest close")
    lump_sum_eur: float = Field(default=10_000.0, ge=0, le=1e9)
    monthly_eur: float = Field(default=0.0, ge=0, le=1e7)

    @model_validator(mode="after")
    def valid_plan(self) -> Self:
        today = date.today()
        end = self.end or today
        if self.lump_sum_eur == 0 and self.monthly_eur == 0:
            raise ValueError("Enter a lump sum, a monthly amount, or both.")
        if end > today:
            raise ValueError("The end date cannot be in the future.")
        if self.start >= end:
            raise ValueError("The start date must be before the end date.")
        if (end - self.start).days > MAX_YEARS * 366:
            raise ValueError(f"The period can be at most {MAX_YEARS} years.")
        return self


class RiskRequest(Schema):
    holdings: list[HoldingIn] = Field(min_length=1, max_length=MAX_HOLDINGS)
    lookback_years: LookbackYears = 3
    benchmark: str = Field(default="IWDA.AS", max_length=20)
    notional_eur: float = Field(default=1_000_000.0, gt=0, le=1e12)
    risk_free_annual: float | None = Field(
        default=None, ge=-0.05, le=0.2, description="null: average €STR over the lookback"
    )
    beta_method: BetaMethod = "weekly"


class CsvRequest(Schema):
    """A `ticker,weight` CSV, parsed in memory and discarded: never stored or logged."""

    csv: str

    @field_validator("csv")
    @classmethod
    def within_size_limit(cls, value: str) -> str:
        size = len(value.encode("utf-8"))
        if size > MAX_CSV_BYTES:
            raise ValueError(f"CSV is {size / 1024:.0f} KB; the maximum is 100 KB.")
        return value


# --- Responses ---------------------------------------------------------------------------


class HoldingOut(Schema):
    ticker: str
    weight: float


class PortfolioOut(Schema):
    holdings: list[HoldingOut]


class DataIssueOut(Schema):
    ticker: str
    severity: Literal["info", "warning", "error"]
    message: str


class SettingsOut(Schema):
    notional_eur: float
    risk_free_annual: float
    ewma_lambda: float
    mc_simulations: int
    mc_dof: float
    rolling_vol_window: int
    rolling_beta_window: int
    rolling_var_window: int
    beta_method: BetaMethod


class KpisOut(Schema):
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


class VarRowOut(Schema):
    method: str
    confidence: float
    var_1d: float
    cvar_1d: float | None
    var_10d: float
    var_1d_eur: float
    cvar_1d_eur: float | None


class BacktestOut(Schema):
    confidence: float
    observations: int
    exceptions: int
    expected: float
    p_value: float
    zone: Literal["green", "yellow", "red"]


class LastMoveOut(Schema):
    """What a latest price change covers. 1 session is normal, more means that the source had no
    prices in between, 0 that prices are missing since ``price_date``."""

    price_date: date
    sessions: int


class HoldingRiskOut(Schema):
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
    last_move: LastMoveOut


class DrawdownOut(Schema):
    max_drawdown: float
    peak_date: str | None
    trough_date: str | None
    recovery_date: str | None
    duration_days: int | None
    current_drawdown: float


class HistogramOut(Schema):
    edges: list[float]
    counts: list[int]
    normal_density: list[float]


class CorrelationOut(Schema):
    labels: list[str]
    matrix: list[list[float]]


class TimeSeriesOut(Schema):
    dates: list[str]
    series: dict[str, list[float | None]]


class RiskReportOut(Schema):
    as_of: str
    start: str
    end: str
    observations: int
    benchmark: str
    base_currency: str
    data_source: str
    settings: SettingsOut
    kpis: KpisOut
    var_table: list[VarRowOut]
    backtests: list[BacktestOut]
    holdings: list[HoldingRiskOut]
    drawdown: DrawdownOut
    histogram: HistogramOut
    correlation: CorrelationOut
    timeseries: TimeSeriesOut
    issues: list[DataIssueOut]


class SecurityOut(Schema):
    ticker: str
    currency: str
    source: str
    last_price: float
    last_price_eur: float
    day_change: float
    high_52w: float
    low_52w: float
    period_return: float
    annualized_volatility: float
    beta: float
    dates: list[str]
    close: list[float]
    close_eur: list[float]
    last_move: LastMoveOut
    issues: list[DataIssueOut]


class SecurityInfoOut(Schema):
    name: str
    sector: str
    country: str
    asset_class: str


class LookbackWindowOut(Schema):
    years: int
    start: str  # first price date; returns start the next trading day
    issues: list[DataIssueOut]


class RiskFreeOut(Schema):
    """Annual €STR (decimal) on every dataset date; the browser averages it per lookback."""

    name: str
    series: str  # ECB Data Portal series key
    source: Literal["ecb", "saved"]  # saved: the ECB was unreachable, bundled copy used
    last_date: str  # latest published rate used
    rates: list[float]


class HoldingPeriodOut(Schema):
    """The fixed dates behind the buy-and-hold results (engine/milestones.py)."""

    start: str  # intended_start, or the first later day with prices for every holding
    intended_start: str
    limited_by: list[str]  # tickers whose shorter history forces the later start
    launch: str  # the holdings were fixed on this day


class DatasetOut(Schema):
    """Clean EUR closes over the whole history: everything the browser needs to compute
    the light risk metrics for any lookback, method, confidence or horizon."""

    as_of: str
    end: str
    risk_end: str  # last complete trading day: risk figures stop here, today's value does not
    benchmark: str
    base_currency: str
    data_source: str
    tickers: list[str]  # holdings, in portfolio order (benchmark excluded)
    weights: dict[str, float]
    currencies: dict[str, str]
    sources: dict[str, str]
    dates: list[str]
    prices: dict[str, list[float]]  # holdings and benchmark, EUR
    last_moves: dict[str, LastMoveOut]  # holdings and benchmark
    issues: list[DataIssueOut]  # over the whole history
    windows: list[LookbackWindowOut]
    holding_period: HoldingPeriodOut
    securities: dict[str, SecurityInfoOut]  # holdings; unknown tickers are "Unclassified"
    risk_free: RiskFreeOut | None  # null: no €STR history covers the dataset


class OutcomeOut(Schema):
    final_value_eur: float
    profit_eur: float
    money_weighted_return: float  # XIRR, annual
    time_weighted_return: float  # annual
    max_drawdown: float  # on the time-weighted index
    worst_month: float
    worst_month_label: str  # YYYY-MM
    values: list[float]  # account value per date, EUR


class ContributionOut(Schema):
    ticker: str
    invested_eur: float
    value_eur: float
    profit_eur: float


class WhatIfOut(Schema):
    start: str  # first trading day used (may be later than requested: see issues)
    end: str
    benchmark: str
    lump_sum_eur: float
    monthly_eur: float
    instalments: int
    contributed_eur: float
    dates: list[str]
    contributed: list[float]  # cumulative cash paid in, per date
    portfolio: OutcomeOut
    benchmark_outcome: OutcomeOut
    contributions: list[ContributionOut]
    issues: list[DataIssueOut]


class StressPathOut(Schema):
    ticker: str
    kind: Literal["actual", "estimated"]
    stand_in: str | None  # name of the index behind an estimate
    beta: float | None
    growth: list[float]  # value of EUR 1 per date, first = 1


class StressReplayOut(Schema):
    id: str
    name: str
    description: str
    dates: list[str]  # from the US share market's peak to its low
    holdings: list[StressPathOut]  # empty: no holding has prices or a stand-in
    benchmark: StressPathOut | None
    issues: list[DataIssueOut]


class StressReplaysOut(Schema):
    """Each holding's path through past crises. The browser applies the weights."""

    benchmark: str
    replays: list[StressReplayOut]


class SensitivityOut(Schema):
    """How a holding reacts to each market. 0 = no statistically clear link."""

    ticker: str
    kind: Literal["measured", "estimated"]
    stand_in: str | None  # name of the index behind an estimate
    us: float  # % per 1% move of US shares
    europe: float  # % per 1% move of European shares
    rates: float  # log return per +1 percentage point
    dollar: float  # % per 1% move of the dollar against the euro
    r_squared: float
    weeks: int


class CrisisMoveOut(Schema):
    """What the four markets did in a past crisis: fractions, and percentage points for rates."""

    id: str
    name: str
    us: float
    europe: float
    rates: float
    dollar: float


class StressSensitivitiesOut(Schema):
    """Links measured over three years. The browser applies the shock and the weights."""

    start: str
    end: str
    holdings: list[SensitivityOut]
    crises: list[CrisisMoveOut]
    issues: list[DataIssueOut]


class FactorExposureOut(Schema):
    """One holding's links to the market drivers, in the order of ``FactorModelOut.drivers``."""

    ticker: str
    region: Literal["us", "europe", "world"]
    links: list[float]  # return per 1 of the driver; interest rates: per percentage point
    t_stats: list[float]  # below 2 in size: too uncertain to rely on
    returns: list[float]  # each driver's part of the return, a year
    r_squared: float
    unexplained: float  # rest of the return, a year


class FactorModelOut(Schema):
    """Links and covariances measured by the engine. The browser applies the weights.

    Results only: the factor data itself may not be passed on (see engine/data/factors.py).
    """

    drivers: list[str]
    start: str
    end: str  # latest week the factor data covers
    weeks: int
    cash: float  # average €STR, a year
    t_critical: float
    holdings: list[FactorExposureOut]
    driver_cov: dict[str, list[list[float]]]  # region -> drivers x holdings, weekly
    return_cov: list[list[float]]  # holdings x holdings, weekly
    unexplained_cov: list[list[float]]  # uncertainty of the unexplained returns, a year
    issues: list[DataIssueOut]


class MonteCarloEstimateOut(Schema):
    confidence: float
    var_1d: float
    cvar_1d: float


class MonteCarloOut(Schema):
    lookback_years: int
    simulations: int
    distribution: str
    dof: float
    estimates: list[MonteCarloEstimateOut]


class MarketSessionOut(Schema):
    code: str
    is_open: bool
    local_time: str


class StatusOut(Schema):
    version: str
    data_mode: str
    last_update: str | None
    markets: list[MarketSessionOut]


class ErrorOut(Schema):
    detail: str
