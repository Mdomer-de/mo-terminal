"""How strongly each holding follows the eight market drivers.

One regression per holding on weekly EUR returns above €STR, over the latest three years for which
the factor data exists:

    r_i = a_i + sum_k b_ik * f_k + e_i

The drivers are the share market, five styles (value, size, profitability, investment, momentum),
the US 10-year yield and the dollar. All eight stay in every regression, so the parts can be added
up over holdings; how certain each link is, its t-statistic says.

*Region.* A holding is measured against the factors of its home region. A security the terminal
does not know is measured against all three if it is not listed in the US, and keeps the best fit:
an index fund on US shares can be listed in Frankfurt.

*Currency.* The US market is measured in dollars, so the exchange rate shows up under "the
dollar", as in the stress test (Mo, 2026-12-24). Europe and the world are converted to EUR. The
styles are differences between two groups of shares, in which the currency almost cancels out.

All holdings are measured on the same weeks. Otherwise their parts would not add up.

A fund on US or world shares that is listed in Europe closes 4.5 hours before New York. What
happens on Friday evening then falls into its next week, which hides about a fifth of the common
moves. The result says so.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal, get_args

import numpy as np
import pandas as pd
from scipy import stats

from engine.data.currency import fx_ticker, infer_currency
from engine.data.factors import REGIONS, STYLES, FactorProvider, Region
from engine.data.gaps import US, exchange_of
from engine.data.market import MAX_FILL_DAYS, DataIssue, sanitise, to_eur
from engine.data.providers import PriceProvider
from engine.data.rates import RateProvider
from engine.data.securities import UNCLASSIFIED, classify
from engine.errors import DataUnavailableError
from engine.risk.market_sensitivity import WEEKS_PER_YEAR

Driver = Literal[
    "market", "value", "size", "profitability", "investment", "momentum", "rates", "dollar"
]
DRIVERS: tuple[Driver, ...] = get_args(Driver)

YEARS = 3
WEEKS = YEARS * WEEKS_PER_YEAR
MIN_WEEKS = WEEKS_PER_YEAR
YIELD = "^TNX"  # US 10-year government bond yield, in percent
EURUSD = "EURUSD=X"
_REGION_OF_COUNTRY: dict[str, Region] = {"United States": "us", "Global": "world"}


@dataclass(frozen=True, slots=True)
class Exposure:
    """One holding's links. ``links`` are returns per 1 of the driver; for interest rates, per
    percentage point."""

    ticker: str
    region: Region
    links: Mapping[Driver, float]
    t_stats: Mapping[Driver, float]
    r_squared: float  # share of its ups and downs the drivers explain
    returns: Mapping[Driver, float]  # each driver's part of the return, a year
    unexplained: float  # what is left of the return, a year


@dataclass(frozen=True, slots=True)
class DriverModel:
    """Everything needed to split any mix of the holdings; see ``split_by_driver``."""

    exposures: tuple[Exposure, ...]
    start: date  # the first week begins after this Friday
    end: date  # Friday of the last week
    weeks: int
    cash: float  # average €STR, a year
    driver_cov: Mapping[Region, np.ndarray]  # drivers x holdings, weekly
    return_cov: np.ndarray  # holdings x holdings, weekly
    unexplained_cov: np.ndarray  # uncertainty of the unexplained returns, a year
    t_critical: float  # half-width of a 95% range, in standard errors
    issues: tuple[DataIssue, ...]
    complete: bool  # False when a download failed, so the result should not be kept

    @property
    def tickers(self) -> tuple[str, ...]:
        return tuple(e.ticker for e in self.exposures)


@dataclass(frozen=True, slots=True)
class _Fit:
    alpha: float
    slopes: np.ndarray
    t: np.ndarray
    r_squared: float
    residual: np.ndarray
    alpha_weights: np.ndarray  # alpha = alpha_weights @ y


def _regress(y: np.ndarray, x: np.ndarray) -> _Fit:
    """Ordinary least squares with an intercept."""
    a = np.column_stack([np.ones(len(y)), x])
    inverse = np.linalg.pinv(a.T @ a)
    solve = inverse @ a.T
    coef = solve @ y
    residual = y - a @ coef
    variance = float(residual @ residual) / (len(y) - a.shape[1])
    error = np.sqrt(np.maximum(variance * np.diag(inverse), 1e-30))
    spread = float(((y - y.mean()) ** 2).sum())
    r_squared = 1.0 - float(residual @ residual) / spread if spread > 0 else 0.0
    return _Fit(float(coef[0]), coef[1:], coef[1:] / error[1:], r_squared, residual, solve[0])


def home_region(ticker: str) -> Region | None:
    """The region whose factors fit, or None if that has to be measured."""
    country = classify(ticker).country
    if country != UNCLASSIFIED:
        return _REGION_OF_COUNTRY.get(country, "europe")
    return "us" if exchange_of(ticker) == US else None


def _drivers(
    factors: Mapping[Region, pd.DataFrame], levels: pd.DataFrame, estr: pd.Series
) -> dict[Region, pd.DataFrame]:
    """The eight weekly driver series per region, columns in the order of ``DRIVERS``."""
    dollar = levels[EURUSD].shift() / levels[EURUSD] - 1  # fewer dollars per euro = stronger
    out: dict[Region, pd.DataFrame] = {}
    for region, weekly in factors.items():
        market = weekly["market"].reindex(levels.index)
        if region != "us":
            market = (1 + market) * (1 + dollar) - 1
        table = weekly[list(STYLES)].reindex(levels.index)
        table["market"] = market - estr
        table["rates"] = levels[YIELD].diff()
        table["dollar"] = dollar
        out[region] = table[list(DRIVERS)]
    return out


def _weekly_estr(provider: RateProvider, fridays: pd.DatetimeIndex) -> pd.Series:
    rates = provider.history().rates.resample("W-FRI").mean().ffill()
    aligned = rates.reindex(fridays, method="ffill")
    if aligned.isna().any():
        raise DataUnavailableError("No euro interest rate covers these weeks.")
    return aligned / WEEKS_PER_YEAR


def _usable(returns: pd.DataFrame, tickers: Sequence[str], issues: list[DataIssue]) -> pd.DataFrame:
    """Holdings with at least a year of weeks up to the last one, cut to the weeks they share."""
    history: dict[str, int] = {}
    for ticker in tickers:
        if ticker not in returns.columns:
            continue
        missing = np.flatnonzero(returns[ticker].isna().to_numpy())
        weeks = len(returns) - (int(missing[-1]) + 1 if len(missing) else 0)
        if weeks == 0:
            note = f"no prices up to {returns.index[-1].date()}; left out of the drivers"
            issues.append(DataIssue(ticker, "warning", note))
        elif weeks < MIN_WEEKS:
            note = f"only {weeks} weeks of prices, at least {MIN_WEEKS} are needed; left out"
            issues.append(DataIssue(ticker, "warning", f"{note} of the drivers"))
        else:
            history[ticker] = weeks
    if not history:
        raise DataUnavailableError(
            "None of the holdings has a year of prices up to the latest factor data."
        )
    shared = min(history.values())
    if shared < len(returns):
        youngest = next(t for t, weeks in history.items() if weeks == shared)
        note = f"its prices start later, so every holding is measured on {shared} weeks"
        issues.append(DataIssue(youngest, "warning", note))
    return returns[list(history)].iloc[-shared:]


def measure_drivers(
    holdings: Sequence[str],
    prices: PriceProvider,
    factors: FactorProvider,
    rates: RateProvider,
    end: date,
) -> DriverModel:
    """Every holding's links to the drivers, on the latest weeks the factor data covers."""
    source = factors.history()
    until = pd.Timestamp(end)
    weekly = {r: source.weekly(r).loc[:until].iloc[-WEEKS:] for r in REGIONS}
    if any(len(w) < MIN_WEEKS for w in weekly.values()):
        raise DataUnavailableError("The factor data is too short.")
    last = min(pd.Timestamp(w.index[-1]) for w in weekly.values())
    first = last - pd.Timedelta(weeks=WEEKS)  # the Friday the first week starts from

    tickers = list(dict.fromkeys(holdings))
    pairs = [p for t in tickers if (p := fx_ticker(infer_currency(t))) is not None]
    wanted = list(dict.fromkeys([*tickers, *pairs, EURUSD, YIELD]))
    fetch = prices.fetch(wanted, first.date() - timedelta(days=2 * MAX_FILL_DAYS), last.date())
    lost = [t for t in (EURUSD, YIELD) if t not in fetch.prices.columns]
    if lost:
        raise DataUnavailableError(f"No prices for {', '.join(lost)}; try again.")

    issues = [
        DataIssue(t, "error", f"{fetch.errors.get(t, 'no prices')}; left out of the drivers")
        for t in tickers
        if t not in fetch.prices.columns
    ]
    complete = not issues
    clean = sanitise(fetch.prices)
    found = [t for t in tickers if t in clean.columns]
    in_eur = to_eur(clean[found], clean, {t: infer_currency(t) for t in found}, issues)
    in_eur[[EURUSD, YIELD]] = clean[[EURUSD, YIELD]]
    fridays = pd.date_range(first, last, freq="W-FRI")
    levels = in_eur.ffill(limit=MAX_FILL_DAYS).resample("W-FRI").last().reindex(fridays)

    estr = _weekly_estr(rates, fridays)
    drivers = {r: t.iloc[1:] for r, t in _drivers(weekly, levels, estr).items()}
    if any(t.isna().to_numpy().any() for t in drivers.values()):
        raise DataUnavailableError("The factor data has gaps; try again later.")
    changes = levels / levels.shift() - 1
    excess = _usable(changes.sub(estr, axis=0).iloc[1:], found, issues)
    drivers = {r: t.loc[excess.index] for r, t in drivers.items()}
    return _fit(excess, drivers, estr.loc[excess.index], issues, complete)


def _fit(
    excess: pd.DataFrame,
    drivers: Mapping[Region, pd.DataFrame],
    estr: pd.Series,
    issues: list[DataIssue],
    complete: bool,
) -> DriverModel:
    x = {r: t.to_numpy(dtype=float) for r, t in drivers.items()}
    y = excess.to_numpy(dtype=float)
    weeks = len(excess)
    exposures: list[Exposure] = []
    fits: list[_Fit] = []
    for i, ticker in enumerate(excess.columns):
        home = home_region(str(ticker))
        tried = {r: _regress(y[:, i], x[r]) for r in ([home] if home else REGIONS)}
        region = max(tried, key=lambda r: tried[r].r_squared)
        fit = tried[region]
        if region != "europe" and exchange_of(str(ticker)) not in (US, None):
            note = (
                "its exchange closes hours before New York, so the forces explain less than usual"
            )
            issues.append(DataIssue(str(ticker), "info", note))
        yearly = fit.slopes * x[region].mean(axis=0) * WEEKS_PER_YEAR
        fits.append(fit)
        exposures.append(
            Exposure(
                ticker=str(ticker),
                region=region,
                links=dict(zip(DRIVERS, map(float, fit.slopes), strict=True)),
                t_stats=dict(zip(DRIVERS, map(float, fit.t), strict=True)),
                r_squared=fit.r_squared,
                returns=dict(zip(DRIVERS, map(float, yearly), strict=True)),
                unexplained=fit.alpha * WEEKS_PER_YEAR,
            )
        )
    centred = y - y.mean(axis=0)
    degrees = weeks - len(DRIVERS) - 1
    residuals = np.column_stack([f.residual for f in fits])
    alpha_weights = np.column_stack([f.alpha_weights for f in fits])
    residual_cov = residuals.T @ residuals / degrees
    used = {e.region for e in exposures}
    return DriverModel(
        exposures=tuple(exposures),
        start=(pd.Timestamp(excess.index[0]) - pd.Timedelta(weeks=1)).date(),
        end=pd.Timestamp(excess.index[-1]).date(),
        weeks=weeks,
        cash=float(estr.mean()) * WEEKS_PER_YEAR,
        driver_cov={
            r: (x[r] - x[r].mean(axis=0)).T @ centred / (weeks - 1) for r in REGIONS if r in used
        },
        return_cov=centred.T @ centred / (weeks - 1),
        # Two alphas are uncertain together as far as their unexplained returns move together.
        unexplained_cov=residual_cov * (alpha_weights.T @ alpha_weights) * WEEKS_PER_YEAR**2,
        t_critical=float(stats.t.ppf(0.975, degrees)),
        issues=tuple(issues),
        complete=complete,
    )
