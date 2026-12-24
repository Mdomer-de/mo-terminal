"""Application service: wires providers, caching and engine calls for the API."""

from __future__ import annotations

import hashlib
import json
import os
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from datetime import UTC, date, datetime
from functools import lru_cache

import numpy as np
import pandas as pd

from api import schemas
from engine import __version__
from engine.data import (
    FallbackProvider,
    Portfolio,
    SnapshotProvider,
    YFinanceProvider,
    build_market_data,
)
from engine.data.calendar import EXCHANGES, session_status
from engine.data.dataset import MarketDataset, build_dataset, window_start
from engine.data.factors import CachedFactors, FactorProvider, FrenchFactors, NoFactors
from engine.data.market import MarketData
from engine.data.providers import CachingProvider, PriceProvider
from engine.data.rates import (
    ESTR_NAME,
    ESTR_SERIES,
    BackgroundRates,
    EcbRates,
    RateProvider,
    RiskFree,
    SavedRates,
    risk_free_on,
)
from engine.data.securities import classify_all
from engine.factors import DRIVERS, DriverModel, measure_drivers
from engine.milestones import INCEPTION, LAUNCH
from engine.portfolio import whatif
from engine.portfolio.whatif import Outcome
from engine.risk import RiskSettings, build_risk_report
from engine.risk import market_sensitivity as ms
from engine.risk import performance as perf
from engine.risk import var as var_mod
from engine.risk.report import CONFIDENCES
from engine.risk.volatility import annualized_volatility
from engine.scenarios import (
    FACTORS,
    Basis,
    Replays,
    Sensitivities,
    crisis_moves,
    measure_sensitivities,
    replay_crises,
    saved_history,
)

DATA_MODE_ENV = "MO_DATA_MODE"  # "live" (default: live with snapshot fallback) or "snapshot"
CACHE_TTL_SECONDS = 900.0  # matches the price cache: live data is at most 15 minutes old
CACHE_ENTRIES = 64
STRESS_TTL_SECONDS = 6 * 3600.0  # past crises do not change; only the betas move, slowly
STRESS_ENTRIES = 16
LATE_START_DAYS = 7  # report a simulation that starts more than a week after the requested date


class TtlCache[K, V]:
    """Small thread-safe in-memory LRU cache whose entries expire after ``ttl`` seconds.

    The computation runs outside the lock, so a slow job never blocks other requests; two
    simultaneous misses on the same key may both compute, and the later result is kept.
    """

    def __init__(self, ttl: float = CACHE_TTL_SECONDS, size: int = CACHE_ENTRIES) -> None:
        self._ttl, self._size = ttl, size
        self._items: OrderedDict[K, tuple[float, V]] = OrderedDict()
        self._lock = threading.Lock()

    def get_or_compute(
        self, key: K, compute: Callable[[], V], keep: Callable[[V], bool] = lambda _: True
    ) -> V:
        """The cached value, or a fresh one, which is stored only if ``keep`` accepts it."""
        with self._lock:
            hit = self._items.get(key)
            if hit is not None and time.monotonic() - hit[0] < self._ttl:
                self._items.move_to_end(key)
                return hit[1]
        value = compute()
        if not keep(value):
            return value
        with self._lock:
            self._items[key] = (time.monotonic(), value)
            self._items.move_to_end(key)
            while len(self._items) > self._size:
                self._items.popitem(last=False)
        return value


def request_hash(payload: dict[str, object]) -> str:
    """Stable SHA-256 of a request, used as the cache key for heavy jobs."""
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _iso(ts: pd.Timestamp) -> str:
    return ts.date().isoformat()


def _risk_free_out(rf: RiskFree | None) -> schemas.RiskFreeOut | None:
    if rf is None:
        return None
    return schemas.RiskFreeOut(
        name=ESTR_NAME,
        series=ESTR_SERIES,
        source=rf.source,
        last_date=_iso(rf.last_date),
        rates=[round(float(v), 7) for v in rf.rates],  # published to 0.001%, i.e. 1e-5
    )


def dataset_out(ds: MarketDataset, rates: RateProvider) -> schemas.DatasetOut:
    """Serialise a dataset for the browser. Prices keep full float precision so browser
    returns are bit-identical to the engine's."""
    m = ds.market
    panel = pd.concat([m.prices, m.benchmark_prices], axis=1)
    panel = panel.loc[:, ~panel.columns.duplicated()]
    tickers = [str(t) for t in m.prices.columns]
    return schemas.DatasetOut(
        as_of=datetime.now(UTC).isoformat(timespec="seconds"),
        end=_iso(pd.Timestamp(panel.index[-1])),
        risk_end=_iso(pd.Timestamp(m.returns.index[-1])),
        benchmark=m.benchmark,
        base_currency="EUR",
        data_source=m.data_source,
        tickers=tickers,
        weights={t: float(m.weights[t]) for t in tickers},
        currencies=dict(m.currencies),
        sources={t: str(s) for t, s in m.sources.items()},
        dates=[_iso(pd.Timestamp(d)) for d in panel.index],
        prices={str(c): [float(v) for v in panel[c].to_numpy(dtype=float)] for c in panel},
        last_moves={t: schemas.LastMoveOut.model_validate(v) for t, v in m.last_moves.items()},
        issues=[schemas.DataIssueOut.model_validate(i) for i in m.issues],
        windows=[
            schemas.LookbackWindowOut(
                years=w.years,
                start=_iso(w.start),
                issues=[schemas.DataIssueOut.model_validate(i) for i in w.issues],
            )
            for w in ds.windows.values()
        ],
        holding_period=schemas.HoldingPeriodOut(
            start=_iso(ds.holding_start),
            intended_start=INCEPTION.isoformat(),
            limited_by=list(ds.holding_limited_by),
            launch=LAUNCH.isoformat(),
        ),
        securities={
            t: schemas.SecurityInfoOut.model_validate(info)
            for t, info in classify_all(tickers).items()
        },
        risk_free=_risk_free_out(risk_free_on(pd.DatetimeIndex(panel.index), rates)),
    )


def _outcome_out(o: Outcome) -> schemas.OutcomeOut:
    return schemas.OutcomeOut(
        final_value_eur=o.final_value_eur,
        profit_eur=o.profit_eur,
        money_weighted_return=o.money_weighted_return,
        time_weighted_return=o.time_weighted_return,
        max_drawdown=o.max_drawdown,
        worst_month=o.worst_month,
        worst_month_label=o.worst_month_label,
        values=[round(float(v), 2) for v in o.history],
    )


def whatif_out(md: MarketData, request: schemas.WhatIfRequest) -> schemas.WhatIfOut:
    """Run the savings-plan simulation on cleaned EUR prices and serialise it."""
    r = whatif.simulate(
        md.prices, md.benchmark_prices, md.weights, request.lump_sum_eur, request.monthly_eur
    )
    issues = [schemas.DataIssueOut.model_validate(i) for i in md.issues]
    if (r.start - request.start).days > LATE_START_DAYS:
        issues.append(
            schemas.DataIssueOut(
                ticker="PORTFOLIO",
                severity="warning",
                message=f"prices for every holding start {r.start}; the plan starts there",
            )
        )
    return schemas.WhatIfOut(
        start=r.start.isoformat(),
        end=r.end.isoformat(),
        benchmark=md.benchmark,
        lump_sum_eur=r.lump_sum_eur,
        monthly_eur=r.monthly_eur,
        instalments=r.instalments,
        contributed_eur=r.contributed_eur,
        dates=[_iso(pd.Timestamp(d)) for d in r.contributed.index],
        contributed=[round(float(v), 2) for v in r.contributed],
        portfolio=_outcome_out(r.portfolio),
        benchmark_outcome=_outcome_out(r.benchmark),
        contributions=[
            schemas.ContributionOut(
                ticker=c.ticker,
                invested_eur=c.invested_eur,
                value_eur=c.value_eur,
                profit_eur=c.profit_eur,
            )
            for c in r.contributions
        ],
        issues=issues,
    )


def monte_carlo_out(md: MarketData, lookback_years: int) -> schemas.MonteCarloOut:
    """Monte Carlo VaR/CVaR at 95/99% with the report's default settings (seeded)."""
    settings = RiskSettings()
    mc = var_mod.monte_carlo_simulation(
        md.returns,
        md.weights,
        n_sims=settings.mc_simulations,
        distribution="t",
        dof=settings.mc_dof,
    )
    return schemas.MonteCarloOut(
        lookback_years=lookback_years,
        simulations=settings.mc_simulations,
        distribution="t",
        dof=settings.mc_dof,
        estimates=[
            schemas.MonteCarloEstimateOut(confidence=c, var_1d=mc.var(c), cvar_1d=mc.cvar(c))
            for c in CONFIDENCES
        ],
    )


def _stress_path(ticker: str, growth: pd.Series, basis: Basis) -> schemas.StressPathOut:
    return schemas.StressPathOut(
        ticker=ticker,
        kind=basis.kind,
        stand_in=basis.stand_in,
        beta=basis.beta,
        growth=[round(float(v), 6) for v in growth],
    )


def stress_replays_out(result: Replays) -> schemas.StressReplaysOut:
    return schemas.StressReplaysOut(
        benchmark=result.benchmark,
        replays=[
            schemas.StressReplayOut(
                id=r.crisis.id,
                name=r.crisis.name,
                description=r.crisis.description,
                dates=[_iso(d) for d in r.dates],
                holdings=[_stress_path(str(t), r.growth[t], r.bases[str(t)]) for t in r.growth],
                benchmark=(
                    None
                    if r.benchmark is None
                    else _stress_path(result.benchmark, r.benchmark, r.bases[result.benchmark])
                ),
                issues=[schemas.DataIssueOut.model_validate(i) for i in r.issues],
            )
            for r in result.replays
        ],
    )


def stress_sensitivities_out(result: Sensitivities) -> schemas.StressSensitivitiesOut:
    def rounded(source: object, *extra: str) -> dict[str, float]:
        return {f: round(float(getattr(source, f)), 6) for f in (*FACTORS, *extra)}

    return schemas.StressSensitivitiesOut(
        start=result.start.isoformat(),
        end=result.end.isoformat(),
        holdings=[
            schemas.SensitivityOut(
                ticker=s.ticker,
                kind=s.kind,
                stand_in=s.stand_in,
                weeks=s.weeks,
                **rounded(s, "r_squared"),
            )
            for s in result.holdings
        ],
        crises=[
            schemas.CrisisMoveOut(id=c.id, name=c.name, **rounded(move))
            for c, move in crisis_moves()
        ],
        issues=[schemas.DataIssueOut.model_validate(i) for i in result.issues],
    )


def _digits(values: object) -> list[float]:
    """Nine significant digits: far more than the browser needs, half the size."""
    return [float(f"{v:.9g}") for v in np.asarray(values, dtype=float)]


def factor_model_out(model: DriverModel) -> schemas.FactorModelOut:
    return schemas.FactorModelOut(
        drivers=list(DRIVERS),
        start=model.start.isoformat(),
        end=model.end.isoformat(),
        weeks=model.weeks,
        cash=model.cash,
        t_critical=model.t_critical,
        holdings=[
            schemas.FactorExposureOut(
                ticker=e.ticker,
                region=e.region,
                links=_digits([e.links[d] for d in DRIVERS]),
                t_stats=_digits([e.t_stats[d] for d in DRIVERS]),
                returns=_digits([e.returns[d] for d in DRIVERS]),
                r_squared=e.r_squared,
                unexplained=e.unexplained,
            )
            for e in model.exposures
        ],
        driver_cov={r: [_digits(row) for row in cov] for r, cov in model.driver_cov.items()},
        return_cov=[_digits(row) for row in model.return_cov],
        unexplained_cov=[_digits(row) for row in model.unexplained_cov],
        issues=[schemas.DataIssueOut.model_validate(i) for i in model.issues],
    )


class TerminalService:
    def __init__(
        self,
        provider: PriceProvider,
        data_mode: str,
        rates: RateProvider | None = None,
        history: PriceProvider | None = None,
        factors: FactorProvider | None = None,
    ) -> None:
        """``history`` serves prices back to 2007 for the crisis replays."""
        self.provider = CachingProvider(provider)
        self.rates = rates or SavedRates()
        self.data_mode = data_mode
        self._datasets: TtlCache[str, MarketDataset] = TtlCache()
        self._monte_carlo: TtlCache[str, schemas.MonteCarloOut] = TtlCache()
        self._whatif: TtlCache[str, schemas.WhatIfOut] = TtlCache()
        # Not cached by the provider: a failed download must be tried again on the next request.
        self._history = history or saved_history()
        self._stress: TtlCache[str, Replays] = TtlCache(STRESS_TTL_SECONDS, STRESS_ENTRIES)
        self._links: TtlCache[str, Sensitivities] = TtlCache(STRESS_TTL_SECONDS, STRESS_ENTRIES)
        self._factors = factors or NoFactors()
        self._drivers: TtlCache[str, DriverModel] = TtlCache(STRESS_TTL_SECONDS, STRESS_ENTRIES)

    def _dataset(self, holdings: list[schemas.HoldingIn], benchmark: str) -> MarketDataset:
        """The canonical dataset for a portfolio, cached and shared by all endpoints."""
        portfolio = Portfolio.from_weights({h.ticker: h.weight for h in holdings})
        end = date.today()
        key = request_hash(
            {
                "holdings": [[h.ticker, h.weight] for h in portfolio.holdings],
                "benchmark": benchmark.upper(),
                "end": end.isoformat(),
            }
        )
        return self._datasets.get_or_compute(
            key, lambda: build_dataset(portfolio, self.provider, end, benchmark.upper())
        )

    def _average_estr(self, md: MarketData) -> float:
        """Average €STR over a lookback; 0% if no rate history is available (as in v0.1)."""
        rf = risk_free_on(pd.DatetimeIndex(md.prices.index), self.rates)
        return 0.0 if rf is None else rf.average(md.prices.index[0], md.returns.index[-1])

    def risk(self, request: schemas.RiskRequest) -> schemas.RiskReportOut:
        md = self._dataset(request.holdings, request.benchmark).lookback(request.lookback_years)
        manual = request.risk_free_annual
        settings = RiskSettings(
            notional_eur=request.notional_eur,
            risk_free_annual=self._average_estr(md) if manual is None else manual,
            beta_method=request.beta_method,
        )
        return schemas.RiskReportOut.model_validate(build_risk_report(md, settings))

    def dataset(self, request: schemas.DatasetRequest) -> schemas.DatasetOut:
        return dataset_out(self._dataset(request.holdings, request.benchmark), self.rates)

    def monte_carlo(self, request: schemas.MonteCarloRequest) -> schemas.MonteCarloOut:
        """Monte Carlo VaR/CVaR (the heavy job), cached by a hash of its inputs."""
        key = request_hash({**request.model_dump(), "end": date.today().isoformat()})

        def compute() -> schemas.MonteCarloOut:
            ds = self._dataset(request.holdings, request.benchmark)
            return monte_carlo_out(ds.lookback(request.lookback_years), request.lookback_years)

        return self._monte_carlo.get_or_compute(key, compute)

    def whatif(self, request: schemas.WhatIfRequest) -> schemas.WhatIfOut:
        """What-if savings plan over up to ten years, cached by a hash of its inputs."""
        end = request.end or date.today()
        payload = request.model_dump(mode="json")
        key = request_hash({**payload, "end": end.isoformat(), "today": date.today().isoformat()})

        def compute() -> schemas.WhatIfOut:
            portfolio = Portfolio.from_weights({h.ticker: h.weight for h in request.holdings})
            md = build_market_data(
                portfolio, self.provider, request.start, end, request.benchmark.upper()
            )
            return whatif_out(md, request)

        return self._whatif.get_or_compute(key, compute)

    def stress_replays(self, request: schemas.DatasetRequest) -> schemas.StressReplaysOut:
        """Past crises per holding. Weights do not matter here: the browser applies them."""
        portfolio = Portfolio.from_weights({h.ticker: h.weight for h in request.holdings})
        benchmark = request.benchmark.upper()
        end = date.today()
        key = request_hash(
            {"tickers": portfolio.tickers, "benchmark": benchmark, "end": end.isoformat()}
        )
        result = self._stress.get_or_compute(
            key,
            lambda: replay_crises(portfolio.tickers, self._history, end, benchmark),
            keep=lambda r: r.complete,
        )
        return stress_replays_out(result)

    def stress_sensitivities(
        self, request: schemas.DatasetRequest
    ) -> schemas.StressSensitivitiesOut:
        """Each holding's links to the four markets. Weights and benchmark do not matter here."""
        portfolio = Portfolio.from_weights({h.ticker: h.weight for h in request.holdings})
        end = date.today()
        result = self._links.get_or_compute(
            request_hash({"tickers": portfolio.tickers, "end": end.isoformat()}),
            lambda: measure_sensitivities(portfolio.tickers, self._history, end),
            keep=lambda r: r.complete,
        )
        return stress_sensitivities_out(result)

    def factor_model(self, request: schemas.DatasetRequest) -> schemas.FactorModelOut:
        """Each holding's links to the market drivers. Weights and benchmark do not matter here."""
        portfolio = Portfolio.from_weights({h.ticker: h.weight for h in request.holdings})
        end = date.today()
        result = self._drivers.get_or_compute(
            request_hash({"tickers": portfolio.tickers, "end": end.isoformat()}),
            lambda: measure_drivers(
                portfolio.tickers, self._history, self._factors, self.rates, end
            ),
            keep=lambda r: r.complete,
        )
        return factor_model_out(result)

    def security(
        self,
        ticker: str,
        lookback_years: int,
        benchmark: str,
        beta_method: schemas.BetaMethod = "weekly",
    ) -> schemas.SecurityOut:
        portfolio = Portfolio.from_weights({ticker: 1.0})
        end = date.today()
        start = window_start(end, lookback_years)
        md = build_market_data(portfolio, self.provider, start, end, benchmark.upper())
        t = portfolio.tickers[0]
        eur, local, r = md.prices[t], md.local_prices[t], md.returns[t]
        last_year = local.loc[local.index[-1] - pd.Timedelta(days=365) :]
        return schemas.SecurityOut(
            ticker=t,
            currency=md.currencies[t],
            source=md.sources.get(t, "live"),
            last_price=float(local.iloc[-1]),
            last_price_eur=float(eur.iloc[-1]),
            day_change=float(eur.iloc[-1] / eur.iloc[-2] - 1),
            high_52w=float(last_year.max()),
            low_52w=float(last_year.min()),
            period_return=perf.total_return(r),
            annualized_volatility=annualized_volatility(r, md.returns_per_year),
            beta=ms.beta(r, md.benchmark_returns, beta_method),
            dates=[d.date().isoformat() for d in eur.index],
            close=[round(float(v), 4) for v in local],
            close_eur=[round(float(v), 4) for v in eur],
            last_move=schemas.LastMoveOut.model_validate(md.last_moves[t]),
            issues=[schemas.DataIssueOut.model_validate(i) for i in md.issues],
        )

    def status(self) -> schemas.StatusOut:
        now = datetime.now(UTC)
        stamp = self.provider.last_fetch_at
        return schemas.StatusOut(
            version=__version__,
            data_mode=self.data_mode.upper(),
            last_update=(
                None
                if stamp is None
                else datetime.fromtimestamp(stamp, UTC).isoformat(timespec="seconds")
            ),
            markets=[
                schemas.MarketSessionOut.model_validate(session_status(now, ex)) for ex in EXCHANGES
            ],
        )


@lru_cache(maxsize=1)
def get_service() -> TerminalService:
    mode = os.environ.get(DATA_MODE_ENV, "live").lower()
    if mode == "snapshot":
        return TerminalService(SnapshotProvider(), mode, SavedRates())
    rates = BackgroundRates(EcbRates(), SavedRates())
    rates.refresh_if_due()  # start now, so rates are usually in by the time prices are
    factors = CachedFactors(FrenchFactors())
    factors.warm_up()
    live = YFinanceProvider()
    return TerminalService(
        FallbackProvider(live, SnapshotProvider()),
        mode,
        rates,
        history=FallbackProvider(live, saved_history()),
        factors=factors,
    )
