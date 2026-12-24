"""Market drivers behind share prices: the Fama-French five factors and momentum, per region.

The Kenneth R. French Data Library publishes them as daily returns in US dollars for the US,
Europe and the developed world. A factor is the return of one group of shares minus another
(small minus large firms, cheap minus expensive ones); the market is measured above US Treasury
bills. The files appear about a month late, so everything built on them says how far it reaches.

The library grants no licence to pass its data on. So the files are never stored in this
repository and never sent to a visitor: the engine downloads them, holds them in memory and
returns only its own results. Tests use generated numbers.
"""

from __future__ import annotations

import io
import logging
import re
import threading
import time
import urllib.request
import zipfile
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Literal, Protocol, get_args

import numpy as np
import pandas as pd

from engine.data.rates import CACHE_SECONDS, RETRY_SECONDS
from engine.errors import DataUnavailableError

logger = logging.getLogger(__name__)

Region = Literal["us", "europe", "world"]
REGIONS: tuple[Region, ...] = get_args(Region)

BASE_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp"
FILES: dict[Region, tuple[str, str]] = {  # five factors, momentum
    "us": ("F-F_Research_Data_5_Factors_2x3_daily", "F-F_Momentum_Factor_daily"),
    "europe": ("Europe_5_Factors_Daily", "Europe_Mom_Factor_Daily"),
    "world": ("Developed_5_Factors_Daily", "Developed_Mom_Factor_Daily"),
}
COLUMNS = {
    "Mkt-RF": "market",
    "SMB": "size",
    "HML": "value",
    "RMW": "profitability",
    "CMA": "investment",
    "Mom": "momentum",
    "WML": "momentum",  # its name in the files outside the US
    "RF": "bills",
}
STYLES = ("value", "size", "profitability", "investment", "momentum")
MISSING_BELOW = -99.0  # the files write -99.99 or -999 for a missing value
TIMEOUT_SECONDS = 25.0
ATTEMPTS = 3
MAX_FILE_BYTES = 20_000_000  # the largest file is about 1 MB; more means something is wrong
_DAY = re.compile(r"\s*\d{8}\s*,")


@dataclass(frozen=True, slots=True)
class FactorHistory:
    """Daily returns as decimals, in US dollars, one table per region."""

    daily: Mapping[Region, pd.DataFrame]

    def weekly(self, region: Region) -> pd.DataFrame:
        """Friday-ending weekly returns. ``market`` is the market's full return in US dollars.

        The last week counts only if the data reaches its Friday, or it would hold fewer days
        than the prices it is compared with.
        """
        daily = self.daily[region]
        returns = daily[list(STYLES)].assign(market=daily["market"] + daily["bills"])
        growth = pd.DataFrame(
            np.log1p(returns.to_numpy(dtype=float)), index=returns.index, columns=returns.columns
        )
        weeks = growth.resample("W-FRI").sum(min_count=1)
        weeks = weeks.loc[weeks.index <= daily.index[-1]].dropna()
        return pd.DataFrame(
            np.expm1(weeks.to_numpy(dtype=float)), index=weeks.index, columns=weeks.columns
        )


class FactorProvider(Protocol):
    def history(self) -> FactorHistory: ...


def parse_factor_csv(text: str) -> pd.DataFrame:
    """Read one of the library's daily files: notes, a header line, then a row per day in percent.

    Days with a missing value are dropped.
    """
    lines = text.splitlines()
    header = next((i for i, line in enumerate(lines) if line.strip().startswith(",")), None)
    if header is None:
        raise DataUnavailableError("Unexpected format of the factor data.")
    rows = [line for line in lines[header + 1 :] if _DAY.match(line)]
    table = pd.read_csv(io.StringIO("\n".join([lines[header], *rows])), index_col=0)
    table.columns = pd.Index([COLUMNS.get(str(c).strip(), str(c)) for c in table.columns])
    if table.empty or not set(table.columns) <= set(COLUMNS.values()):
        raise DataUnavailableError("Unexpected columns in the factor data.")
    values = table.apply(pd.to_numeric, errors="coerce").astype("float64")
    values.index = pd.to_datetime(values.index.astype(str).str.strip(), format="%Y%m%d")
    complete: pd.DataFrame = values.where(values > MISSING_BELOW).dropna().sort_index()
    return complete / 100.0


def _unzip(content: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            entry = archive.infolist()[0]
            if entry.file_size > MAX_FILE_BYTES:
                raise DataUnavailableError("The factor file is larger than expected.")
            return archive.read(entry).decode("latin-1")
    except (zipfile.BadZipFile, IndexError) as exc:
        raise DataUnavailableError("The factor file cannot be opened.") from exc


class FrenchFactors:
    """Live download from the Kenneth R. French Data Library (no key needed)."""

    def _download(self, name: str) -> pd.DataFrame:
        for attempt in range(1, ATTEMPTS + 1):
            try:
                with urllib.request.urlopen(
                    f"{BASE_URL}/{name}_CSV.zip", timeout=TIMEOUT_SECONDS
                ) as response:
                    content = response.read(MAX_FILE_BYTES)
            except OSError as exc:  # includes timeouts and HTTP errors
                logger.warning("Factor download %d/%d failed: %s", attempt, ATTEMPTS, exc)
                continue
            return parse_factor_csv(_unzip(content))
        raise DataUnavailableError("The source of the factor data did not answer.")

    def history(self) -> FactorHistory:
        return FactorHistory(
            {
                region: self._download(five).join(self._download(momentum), how="inner")
                for region, (five, momentum) in FILES.items()
            }
        )


class NoFactors:
    """Stands in where nothing may be downloaded (offline mode)."""

    def history(self) -> FactorHistory:
        raise DataUnavailableError("The factor data is not available offline.")


def _in_background(job: Callable[[], None]) -> None:
    threading.Thread(target=job, name="factor-refresh", daemon=True).start()


class CachedFactors:
    """Keeps the factors in memory for a day.

    The first request waits for the download, because there is nothing to answer with. After that
    nobody waits: a day-old copy is still served while a new one is fetched in the background.
    After a failure the source is left alone for a while.
    """

    def __init__(
        self,
        live: FactorProvider,
        run: Callable[[Callable[[], None]], None] = _in_background,
    ) -> None:
        self._live, self._run = live, run
        self._latest: FactorHistory | None = None
        self._next_refresh = float("-inf")  # monotonic time
        self._lock = threading.Lock()  # guards the two fields above, never held for long
        self._first = threading.Lock()  # held during a download that visitors wait for

    def _due(self) -> bool:
        """True once per period: the caller then does the download."""
        with self._lock:
            now = time.monotonic()
            if now < self._next_refresh:
                return False
            self._next_refresh = now + RETRY_SECONDS
            return True

    def _refresh(self) -> None:
        try:
            latest = self._live.history()
        except DataUnavailableError as exc:
            logger.warning("Factor data not refreshed: %s", exc)
            return
        with self._lock:
            self._latest = latest
            self._next_refresh = time.monotonic() + CACHE_SECONDS

    def warm_up(self) -> None:
        """Start the first download without waiting for it."""
        self._run(self._fill)

    def _fill(self) -> None:
        with self._first:
            if self._latest is None and self._due():
                self._refresh()

    def history(self) -> FactorHistory:
        if self._latest is None:
            self._fill()
        elif self._due():
            self._run(self._refresh)
        if self._latest is None:
            raise DataUnavailableError(
                "The source of the factor data is not answering. Please try again later."
            )
        return self._latest
