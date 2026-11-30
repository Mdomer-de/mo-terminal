"""Application service: wires providers, caching and engine calls for the API."""

from __future__ import annotations

import os
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache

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
from engine.data.providers import CachingProvider, PriceProvider
from engine.risk import RiskSettings, build_risk_report
from engine.risk import market_sensitivity as ms
from engine.risk import performance as perf
from engine.risk.volatility import annualized_volatility

DATA_MODE_ENV = "MO_DATA_MODE"  # "live" (default: live with snapshot fallback) or "snapshot"


class TerminalService:
    def __init__(self, provider: PriceProvider, data_mode: str) -> None:
        self.provider = CachingProvider(provider)
        self.data_mode = data_mode

    @staticmethod
    def _window(years: int) -> tuple[date, date]:
        end = date.today()
        return end - timedelta(days=round(365.25 * years)), end

    def risk(self, request: schemas.RiskRequest) -> schemas.RiskReportOut:
        portfolio = Portfolio.from_weights({h.ticker: h.weight for h in request.holdings})
        start, end = self._window(request.lookback_years)
        md = build_market_data(portfolio, self.provider, start, end, request.benchmark.upper())
        settings = RiskSettings(
            notional_eur=request.notional_eur,
            risk_free_annual=request.risk_free_annual,
            beta_method=request.beta_method,
        )
        return schemas.RiskReportOut.model_validate(build_risk_report(md, settings))

    def security(
        self,
        ticker: str,
        lookback_years: int,
        benchmark: str,
        beta_method: schemas.BetaMethod = "weekly",
    ) -> schemas.SecurityOut:
        portfolio = Portfolio.from_weights({ticker: 1.0})
        start, end = self._window(lookback_years)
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
            day_change=float(r.iloc[-1]),
            high_52w=float(last_year.max()),
            low_52w=float(last_year.min()),
            period_return=perf.total_return(r),
            annualized_volatility=annualized_volatility(r),
            beta=ms.beta(r, md.benchmark_returns, beta_method),
            dates=[d.date().isoformat() for d in eur.index],
            close=[round(float(v), 4) for v in local],
            close_eur=[round(float(v), 4) for v in eur],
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
    snapshot = SnapshotProvider()
    provider: PriceProvider = (
        snapshot if mode == "snapshot" else FallbackProvider(YFinanceProvider(), snapshot)
    )
    return TerminalService(provider, mode)
