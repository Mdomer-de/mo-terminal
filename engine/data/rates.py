"""Euro risk-free rate: the ECB's euro short-term rate (€STR), with a saved fallback.

€STR is the volume-weighted average rate at which euro-area banks borrow unsecured overnight.
The ECB publishes it each TARGET business day, in percent a year. The terminal averages it over
the lookback and uses that average as the risk-free rate in the Sharpe and Sortino ratios.

The ECB's server is slow and erratic (one small request took 9 to 15 seconds, or hung for over
a minute). So several short attempts beat one long wait, and a user request never waits for it:
the API answers from the rates it already holds and refreshes them in the background. Only the
nightly snapshot job downloads while it waits.

``data/snapshot/estr.csv`` is the saved copy used when the ECB cannot be reached. Published
rates are final, so refreshing the file only adds rows:
    python -m scripts.build_snapshot --rates
"""

from __future__ import annotations

import io
import logging
import math
import threading
import time
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol

import pandas as pd

from engine.errors import DataUnavailableError

logger = logging.getLogger(__name__)

RateSource = Literal["ecb", "saved"]
ESTR_NAME = "€STR"
ESTR_SERIES = "EST.B.EU000A2X2A25.WT"  # business-daily, volume-weighted trimmed mean rate
ESTR_START = "2019-10-01"  # first published date
ESTR_URL = (
    "https://data-api.ecb.europa.eu/service/data/EST/B.EU000A2X2A25.WT"
    f"?startPeriod={ESTR_START}&detail=dataonly&format=csvdata"
)
SAVED_RATES_PATH = Path(__file__).resolve().parents[2] / "data" / "snapshot" / "estr.csv"
TIMEOUT_SECONDS = 25.0
ATTEMPTS = 4
CACHE_SECONDS = 24 * 3600.0  # the ECB publishes once a day
RETRY_SECONDS = 900.0  # wait after a failed download before trying again


@dataclass(frozen=True, slots=True)
class RateHistory:
    rates: pd.Series  # annual rate as a decimal (0.02 = 2%), one value per business day
    source: RateSource


class RateProvider(Protocol):
    def history(self) -> RateHistory: ...


@dataclass(frozen=True, slots=True)
class RiskFree:
    """€STR on the dataset's own dates, so engine and browser average exactly the same values."""

    rates: pd.Series  # decimal, one value per price date
    last_date: pd.Timestamp  # latest published rate used
    source: RateSource

    def average(self, start: pd.Timestamp, end: pd.Timestamp) -> float:
        """Mean rate over the return dates of a lookback: after its first *price* date ``start``,
        up to its last return on ``end``."""
        window = self.rates.loc[(self.rates.index > start) & (self.rates.index <= end)]
        if window.empty:
            raise DataUnavailableError(f"No {ESTR_NAME} values after {start.date()}.")
        return float(window.mean())


def _clean(percent: pd.Series) -> pd.Series:
    """Percent -> decimal, tz-naive sorted unique dates, no gaps."""
    rates = pd.Series(
        pd.to_numeric(percent, errors="coerce").to_numpy(dtype=float) / 100.0,
        index=pd.DatetimeIndex(pd.to_datetime(percent.index)),
        name=ESTR_NAME,
    ).dropna()
    rates = rates[~rates.index.duplicated(keep="last")].sort_index()
    if rates.empty:
        raise DataUnavailableError(f"The {ESTR_NAME} history is empty.")
    return rates


def parse_ecb_csv(text: str) -> pd.Series:
    """Read the ECB Data Portal's ``csvdata`` format (columns TIME_PERIOD and OBS_VALUE)."""
    frame = pd.read_csv(io.StringIO(text))
    if not {"TIME_PERIOD", "OBS_VALUE"} <= set(frame.columns):
        raise DataUnavailableError(f"Unexpected ECB response for {ESTR_SERIES}.")
    return _clean(frame.set_index("TIME_PERIOD")["OBS_VALUE"])


class EcbRates:
    """Live €STR history from the ECB Data Portal (no key needed), in a few short attempts."""

    def __init__(self, attempts: int = ATTEMPTS) -> None:
        self._attempts = attempts

    def history(self) -> RateHistory:
        for attempt in range(1, self._attempts + 1):
            try:
                with urllib.request.urlopen(ESTR_URL, timeout=TIMEOUT_SECONDS) as response:
                    text = response.read().decode("utf-8")
            except OSError as exc:  # includes timeouts and HTTP errors
                logger.warning("ECB download %d/%d failed: %s", attempt, self._attempts, exc)
                continue
            return RateHistory(parse_ecb_csv(text), "ecb")
        raise DataUnavailableError(f"The ECB did not answer in {self._attempts} attempts.")


class SavedRates:
    """The copy bundled with the repository (columns ``date,percent``)."""

    def __init__(self, path: Path = SAVED_RATES_PATH) -> None:
        self._path = path
        self._history: RateHistory | None = None

    def history(self) -> RateHistory:
        if self._history is None:
            if not self._path.exists():
                raise DataUnavailableError(f"No saved {ESTR_NAME} history.")
            percent = pd.read_csv(self._path, index_col="date")["percent"]
            self._history = RateHistory(_clean(percent), "saved")
        return self._history


class FallbackRates:
    """Wait for live rates, or settle for the saved copy (nightly job)."""

    def __init__(self, live: RateProvider, saved: RateProvider) -> None:
        self._live, self._saved = live, saved

    def history(self) -> RateHistory:
        try:
            return self._live.history()
        except Exception as exc:  # network / parser failures must never stop the job
            logger.warning("Live rates unavailable, using the saved copy: %s", exc)
            return self._saved.history()


def _in_background(job: Callable[[], None]) -> None:
    threading.Thread(target=job, name="estr-refresh", daemon=True).start()


class BackgroundRates:
    """Never waits: returns the latest rates held (at first the saved copy) and refreshes them
    in the background, daily after a success and every 15 minutes after a failure."""

    def __init__(
        self,
        live: RateProvider,
        saved: RateProvider,
        run: Callable[[Callable[[], None]], None] = _in_background,
    ) -> None:
        self._live, self._saved, self._run = live, saved, run
        self._latest: RateHistory | None = None
        self._next_refresh = -math.inf  # monotonic time of the next download
        self._lock = threading.Lock()

    def history(self) -> RateHistory:
        self.refresh_if_due()
        return self._latest or self._saved.history()

    def refresh_if_due(self) -> None:
        with self._lock:
            now = time.monotonic()
            if now < self._next_refresh:
                return
            self._next_refresh = now + RETRY_SECONDS  # also stops a second refresh starting
        self._run(self._refresh)

    def _refresh(self) -> None:
        try:
            self._latest = self._live.history()
        except Exception as exc:  # keep serving what we have
            logger.warning("ECB rate download failed: %s", exc)
            return
        with self._lock:
            self._next_refresh = time.monotonic() + CACHE_SECONDS


def risk_free_on(dates: pd.DatetimeIndex, provider: RateProvider) -> RiskFree | None:
    """€STR for each date: the latest rate published for that day or before it (weekends and
    TARGET holidays carry the previous rate). None when no rate covers the first date."""
    try:
        history = provider.history()
    except DataUnavailableError as exc:
        logger.warning("%s", exc)
        return None
    rates = history.rates.loc[: dates[-1]]
    if rates.empty or rates.index[0] > dates[0]:
        return None
    aligned = rates.reindex(dates, method="ffill")
    return RiskFree(aligned, pd.Timestamp(rates.index[-1]), history.source)
