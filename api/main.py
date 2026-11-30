"""FastAPI service exposing the M-O quant engine as REST endpoints."""

from __future__ import annotations

import logging
import os
from typing import Annotated

from fastapi import Depends, FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, RedirectResponse

from api import schemas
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
LOCAL_ORIGINS = r"http://(localhost|127\.0\.0\.1)(:\d+)?"
# Deployed web origins, e.g. Vercel production + preview URLs, as a regex (see render.yaml).
extra_origins = os.environ.get("MO_CORS_ORIGIN_REGEX", "").strip()

app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in os.environ.get("MO_CORS_ORIGINS", "").split(",") if o],
    allow_origin_regex=f"{LOCAL_ORIGINS}|{extra_origins}" if extra_origins else LOCAL_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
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


@app.get("/api/security/{ticker}", response_model=schemas.SecurityOut, responses=ERRORS)
def security(
    ticker: str,
    service: Service,
    lookback_years: Annotated[int, Query(ge=1, le=5)] = 3,
    benchmark: Annotated[str, Query(max_length=20)] = "IWDA.AS",
    beta_method: schemas.BetaMethod = "weekly",
) -> schemas.SecurityOut:
    return service.security(normalise_ticker(ticker), lookback_years, benchmark, beta_method)
