"""How strongly each holding reacts to US shares, European shares, interest rates and the dollar.

One regression per holding on weekly log returns over the latest three years, in its own currency.
A link counts only if it is statistically clear: the weakest one is dropped and the rest measured
again until all have ``|t| >= 2``. US and European shares move together, so a share can get a
false negative link to one of them; when the two disagree in sign only the stronger stays.

A US-listed holding takes the dollar move in full, through the conversion to EUR. For the others the
dollar is measured: a world fund listed in Amsterdam still holds US shares.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from functools import lru_cache

import numpy as np
import pandas as pd

from engine.data.currency import infer_currency
from engine.data.market import MAX_FILL_DAYS, DataIssue, sanitise
from engine.data.providers import PriceProvider
from engine.errors import DataUnavailableError
from engine.risk.market_sensitivity import WEEKS_PER_YEAR
from engine.scenarios.crises import CRISES, Crisis
from engine.scenarios.replay import BETA_YEARS, HISTORY_START, complete_days, saved_history
from engine.scenarios.shock import FACTORS, Factor, Sensitivity, Shock
from engine.scenarios.stand_ins import stand_in_for

FACTOR_TICKERS: dict[Factor, str] = {
    "us": "^GSPC",
    "europe": "^STOXX50E",
    "rates": "^TNX",  # US 10-year government bond yield, in percent
    "dollar": "EURUSD=X",
}
MIN_T = 2.0
MIN_WEEKS = WEEKS_PER_YEAR


@dataclass(frozen=True, slots=True)
class Sensitivities:
    holdings: tuple[Sensitivity, ...]
    start: date
    end: date
    issues: tuple[DataIssue, ...]
    complete: bool  # False when a download failed, so the result should not be kept


def _ols(y: np.ndarray, x: np.ndarray) -> tuple[np.ndarray, np.ndarray, float]:
    """Slopes, their t-statistics and R², with an intercept."""
    a = np.column_stack([np.ones(len(y)), x])
    inverse = np.linalg.pinv(a.T @ a)
    coef = inverse @ a.T @ y
    residual = y - a @ coef
    spread = float(((y - y.mean()) ** 2).sum())
    variance = float(residual @ residual) / (len(y) - a.shape[1])
    error = np.sqrt(np.maximum(variance * np.diag(inverse), 1e-30))
    r_squared = 1.0 - float(residual @ residual) / spread if spread > 0 else 0.0
    return coef[1:], coef[1:] / error[1:], r_squared


def _clear_links(y: pd.Series, x: pd.DataFrame) -> tuple[dict[str, float], float]:
    """Slopes of the statistically clear factors, and the R² they reach together."""
    keep = list(x.columns)
    while keep:
        slopes, t, r_squared = _ols(y.to_numpy(dtype=float), x[keep].to_numpy(dtype=float))
        strength = dict(zip(keep, t, strict=True))
        weakest = min(keep, key=lambda f: abs(strength[f]))
        if abs(strength[weakest]) >= MIN_T:
            if strength.get("us", 0.0) * strength.get("europe", 0.0) >= 0:
                return dict(zip(keep, map(float, slopes), strict=True)), r_squared
            weakest = min(("us", "europe"), key=lambda f: abs(strength[f]))
        keep.remove(weakest)
    return {}, 0.0


def _weekly(quotes: pd.DataFrame) -> pd.DataFrame:
    """Friday-ending weekly changes: log returns; for a yield, percentage points."""
    levels = quotes.ffill(limit=MAX_FILL_DAYS).resample("W-FRI").last()
    logs = pd.DataFrame(
        np.log(levels.to_numpy(dtype=float)), index=levels.index, columns=levels.columns
    )
    changes = logs.diff()
    rates = FACTOR_TICKERS["rates"]
    changes[rates] = levels[rates].diff()
    changes[FACTOR_TICKERS["dollar"]] *= -1  # fewer dollars per euro = a stronger dollar
    return changes


def _measure(ticker: str, weekly: pd.DataFrame, own_currency: str) -> Sensitivity | None:
    """None if there is less than a year of weekly prices."""
    in_dollars = own_currency == "USD"
    used = [f for f in FACTORS if not (in_dollars and f == "dollar")]
    data = pd.DataFrame({f: weekly[FACTOR_TICKERS[f]] for f in used})
    data.insert(0, "holding", weekly[ticker])
    data = data.dropna()
    if len(data) < MIN_WEEKS:
        return None
    links, r_squared = _clear_links(data["holding"], data[used])
    return Sensitivity(
        ticker=ticker,
        kind="measured",
        stand_in=None,
        us=links.get("us", 0.0),
        europe=links.get("europe", 0.0),
        rates=links.get("rates", 0.0),
        dollar=1.0 if in_dollars else links.get("dollar", 0.0),
        r_squared=r_squared,
        weeks=len(data),
    )


def measure_sensitivities(
    holdings: Sequence[str], provider: PriceProvider, end: date, now: datetime | None = None
) -> Sensitivities:
    """Every holding's links over the three years to ``end``, or an estimate for a young one."""
    start = end - timedelta(days=round(365.25 * BETA_YEARS))
    tickers = list(dict.fromkeys(holdings))
    stand_ins = {t: s for t in tickers if (s := stand_in_for(t)) is not None}
    wanted = [*tickers, *(s.index for s in stand_ins.values()), *FACTOR_TICKERS.values()]
    fetch = provider.fetch(list(dict.fromkeys(wanted)), start, end)
    missing = [t for t in FACTOR_TICKERS.values() if t not in fetch.prices.columns]
    if missing:
        raise DataUnavailableError(f"No prices for {', '.join(missing)}; try again.")
    weekly = _weekly(complete_days(sanitise(fetch.prices), now))

    found: list[Sensitivity] = []
    issues: list[DataIssue] = []
    complete = True
    for ticker in tickers:
        if ticker not in weekly.columns:
            reason = fetch.errors.get(ticker, "no prices")
            issues.append(DataIssue(ticker, "error", f"{reason}; left out of the shock"))
            complete = False
            continue
        currency = infer_currency(ticker)
        measured = _measure(ticker, weekly, currency)
        if measured is None:
            stand_in = stand_ins.get(ticker)
            index = (
                _measure(stand_in.index, weekly, currency)
                if stand_in is not None and stand_in.index in weekly.columns
                else None
            )
            if stand_in is None or index is None:
                note = "less than a year of prices and no similar index; left out of the shock"
                issues.append(DataIssue(ticker, "warning", note))
                continue
            measured = replace(index, ticker=ticker, kind="estimated", stand_in=stand_in.name)
            note = f"less than a year of prices: treated like the {stand_in.name}"
            issues.append(DataIssue(ticker, "info", note))
        found.append(measured)
    if not found:
        raise DataUnavailableError("None of the holdings have prices to measure a shock from.")
    return Sensitivities(tuple(found), start, end, tuple(issues), complete)


@lru_cache(maxsize=1)
def crisis_moves() -> tuple[tuple[Crisis, Shock], ...]:
    """What the four markets really did in each past crisis, from the saved prices."""
    fetch = saved_history().fetch(list(FACTOR_TICKERS.values()), HISTORY_START, date.max)
    quotes = fetch.prices[list(FACTOR_TICKERS.values())].ffill(limit=MAX_FILL_DAYS)
    out = []
    for crisis in CRISES:
        days = [pd.Timestamp(crisis.start), pd.Timestamp(crisis.end)]
        first, last = (
            {f: float(v) for f, v in zip(FACTOR_TICKERS, row, strict=True)}
            for row in quotes.loc[days].to_numpy(dtype=float)
        )
        move = Shock(
            us=last["us"] / first["us"] - 1,
            europe=last["europe"] / first["europe"] - 1,
            rates=last["rates"] - first["rates"],
            dollar=first["dollar"] / last["dollar"] - 1,
        )
        out.append((crisis, move))
    return tuple(out)
