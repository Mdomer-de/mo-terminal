"""FastAPI service exposing the M-O quant engine as REST endpoints."""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import Depends, FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from api import schemas
from api.security import (
    BodySizeLimitMiddleware,
    cors_origin_regex,
    cors_origins,
    exempt,
    limiter,
    rate_limit_exceeded,
)
from api.service import TerminalService, get_service
from engine import __version__
from engine.data import load_demo_portfolio, parse_portfolio_csv
from engine.data.portfolio import normalise_ticker
from engine.errors import DataUnavailableError, PortfolioError

logger = logging.getLogger("mo_terminal.api")

app = FastAPI(
    title="M-O Terminal API",
    version=__version__,
    description="Portfolio risk analytics. Educational tool. Not investment advice.",
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded)

# Starlette runs the last-added middleware first. Order, outermost first: CORS (so even 413/429
# responses are readable by the web app) -> body-size limit -> rate limit -> gzip -> routes.
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(BodySizeLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_origin_regex=cors_origin_regex(),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

Service = Annotated[TerminalService, Depends(get_service)]
ERRORS: dict[int | str, dict[str, object]] = {
    422: {"model": schemas.ErrorOut},
    503: {"model": schemas.ErrorOut},
}


@app.exception_handler(PortfolioError)
async def portfolio_error(_: Request, exc: PortfolioError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": str(exc)})


@app.exception_handler(DataUnavailableError)
async def data_error(_: Request, exc: DataUnavailableError) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(Exception)
async def unexpected_error(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error", exc_info=exc)
    return JSONResponse(status_code=500, content={"detail": "Unexpected server error."})


@app.get("/", include_in_schema=False)
def root() -> RedirectResponse:
    return RedirectResponse("/docs")


@app.get("/api/health")
@exempt  # platform health checks and the keep-warm ping are never throttled
def health() -> dict[str, str]:
    return {"status": "ok", "version": __version__}


@app.get("/api/status", response_model=schemas.StatusOut)
def status(service: Service) -> schemas.StatusOut:
    return service.status()


@app.get("/api/portfolio/demo", response_model=schemas.PortfolioOut)
def demo_portfolio() -> schemas.PortfolioOut:
    return schemas.PortfolioOut.model_validate(load_demo_portfolio())


@app.post("/api/portfolio/parse", response_model=schemas.PortfolioOut, responses=ERRORS)
def parse_portfolio(body: schemas.CsvRequest) -> schemas.PortfolioOut:
    return schemas.PortfolioOut.model_validate(parse_portfolio_csv(body.csv))


@app.post("/api/risk", response_model=schemas.RiskReportOut, responses=ERRORS)
def risk(body: schemas.RiskRequest, service: Service) -> schemas.RiskReportOut:
    return service.risk(body)


@app.post("/api/dataset", response_model=schemas.DatasetOut, responses=ERRORS)
def dataset(body: schemas.DatasetRequest, service: Service) -> schemas.DatasetOut:
    """Clean EUR prices for a portfolio over the whole history; the browser computes the rest."""
    return service.dataset(body)


@app.post("/api/mc", response_model=schemas.MonteCarloOut, responses=ERRORS)
def monte_carlo(body: schemas.MonteCarloRequest, service: Service) -> schemas.MonteCarloOut:
    """Monte Carlo VaR/CVaR (50,000 Student-t scenarios), cached by input hash."""
    return service.monte_carlo(body)


@app.post("/api/whatif", response_model=schemas.WhatIfOut, responses=ERRORS)
def what_if(body: schemas.WhatIfRequest, service: Service) -> schemas.WhatIfOut:
    """Lump sum and/or monthly savings plan into the portfolio vs the benchmark (up to 10 years),
    cached by input hash."""
    return service.whatif(body)


@app.post("/api/stress/replays", response_model=schemas.StressReplaysOut, responses=ERRORS)
def stress_replays(body: schemas.DatasetRequest, service: Service) -> schemas.StressReplaysOut:
    """Every holding's path through past crises, real or estimated, cached by input hash."""
    return service.stress_replays(body)


@app.post(
    "/api/stress/sensitivities", response_model=schemas.StressSensitivitiesOut, responses=ERRORS
)
def stress_sensitivities(
    body: schemas.DatasetRequest, service: Service
) -> schemas.StressSensitivitiesOut:
    """How each holding reacts to shares, rates and the dollar, for custom shocks. Cached."""
    return service.stress_sensitivities(body)


@app.post("/api/factors", response_model=schemas.FactorModelOut, responses=ERRORS)
def factors(body: schemas.DatasetRequest, service: Service) -> schemas.FactorModelOut:
    """How strongly each holding follows the market drivers, and what is needed to split the
    risk and return of any mix of them. Cached."""
    return service.factor_model(body)


@app.get("/api/security/{ticker}", response_model=schemas.SecurityOut, responses=ERRORS)
def security(
    ticker: str,
    service: Service,
    lookback_years: Annotated[int, Query(ge=1, le=5)] = 3,
    benchmark: Annotated[str, Query(max_length=20)] = "IWDA.AS",
    beta_method: schemas.BetaMethod = "weekly",
) -> schemas.SecurityOut:
    return service.security(normalise_ticker(ticker), lookback_years, benchmark, beta_method)
