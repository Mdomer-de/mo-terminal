"""Tell a missing price from a closed market.

Price sources sometimes skip a trading day, for one ETF or for a whole exchange. Bridging that
day like a holiday is fine for risk statistics, but the next price change then covers several
sessions and must not be shown as a one-day move. The published exchange calendars decide:
a day on which the exchange traded and the source has no price is a gap, any other is not.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache

import exchange_calendars as xcals
import pandas as pd

US = "US"
CALENDARS: dict[str, str] = {
    US: "XNYS",
    ".DE": "XETR",
    ".F": "XFRA",
    ".AS": "XAMS",
    ".PA": "XPAR",
    ".BR": "XBRU",
    ".LS": "XLIS",
    ".MC": "XMAD",
    ".MI": "XMIL",
    ".HE": "XHEL",
    ".VI": "XWBO",
    ".IR": "XDUB",
    ".L": "XLON",
    ".SW": "XSWX",
    ".ST": "XSTO",
    ".CO": "XCSE",
    ".OL": "XOSL",
    ".TO": "XTSE",
    ".T": "XTKS",
    ".HK": "XHKG",
    ".AX": "XASX",
}
# Free data is delayed by 15-20 minutes: today's price is expected an hour after the open.
PRICE_DUE_AFTER_OPEN = timedelta(hours=1)
FIRST_SESSION = "2007-01-01"  # before the oldest crisis replay (2007-10-09)
# The final price is out this long after the close (the free data is delayed by 15 minutes).
PRICE_FINAL_AFTER_CLOSE = timedelta(minutes=15)
# Where the shares of an index trade: an index has no exchange suffix of its own.
INDEX_HOME: dict[str, str] = {
    **dict.fromkeys(("^GSPC", "^TNX", "^990100-USD-STRD"), US),
    "^GDAXI": ".DE",
    "^STOXX50E": ".DE",
    "^FTSE": ".L",
    "^SSMI": ".SW",
    "^GSPTSE": ".TO",
    "^N225": ".T",
    "^HSI": ".HK",
    "^AXJO": ".AX",
}
_CURRENCY_PAIR = re.compile(r"-[A-Z]{3,}$")  # BTC-USD trades every day; BRK-B is a US share
_DATES_SHOWN = 3


@dataclass(frozen=True, slots=True)
class LastMove:
    """What a security's latest price change covers."""

    price_date: date  # latest day with a real price
    sessions: int  # trading days covered; 0 = prices are missing since ``price_date``


def exchange_of(ticker: str) -> str | None:
    """Exchange suffix, ``US`` for a plain ticker, None for indices, FX, futures and crypto."""
    if ticker.startswith("^") or "=" in ticker or _CURRENCY_PAIR.search(ticker):
        return None
    dot = ticker.rfind(".")
    return ticker[dot:] if dot > 0 else US


@lru_cache(maxsize=len(CALENDARS))
def _opens(mic: str) -> pd.Series:
    """Opening time (UTC) of every session of an exchange."""
    opens: pd.Series = xcals.get_calendar(mic, start=FIRST_SESSION).opens
    return opens


@lru_cache(maxsize=len(CALENDARS))
def _closes(mic: str) -> pd.Series:
    """Closing time (UTC) of every session of an exchange, half days included."""
    closes: pd.Series = xcals.get_calendar(mic, start=FIRST_SESSION).closes
    return closes


def last_day_is_complete(prices: pd.DataFrame, now: datetime | None = None) -> bool:
    """Whether the last row of ``prices`` is a full trading day for every column.

    It is not while a market that trades that day is still open (or has yet to open), or while its
    price is missing. A market closed for the whole day does not hold it up. Exchange rates follow
    the others; anything else without a calendar trades until midnight UTC.
    """
    day, clock = pd.Timestamp(prices.index[-1]), pd.Timestamp(now or datetime.now(UTC))
    for ticker, price in prices.iloc[-1].items():
        name = str(ticker)
        if name.endswith("=X"):
            continue
        mic = CALENDARS.get(INDEX_HOME.get(name) or exchange_of(name) or "")
        if mic is None:
            if clock < day.tz_localize(UTC) + pd.Timedelta(days=1):
                return False
            continue
        close = _closes(mic).get(day)
        if close is not None and (clock < close + PRICE_FINAL_AFTER_CLOSE or pd.isna(price)):
            return False
    return True


def trading_days(ticker: str, first: pd.Timestamp, end: date, now: datetime) -> pd.DatetimeIndex:
    """Sessions from ``first`` to ``end`` whose price should be available at ``now``.

    Raises KeyError when the ticker's exchange has no calendar.
    """
    opens = _opens(CALENDARS[exchange_of(ticker) or ""]).loc[first : pd.Timestamp(end)]
    return pd.DatetimeIndex(opens.index[opens <= pd.Timestamp(now - PRICE_DUE_AFTER_OPEN)])


def find_gaps(prices: pd.Series, end: date, now: datetime | None = None) -> pd.DatetimeIndex | None:
    """Trading days without a price since the first one; None when no calendar covers the ticker.

    ``prices`` is one security, named by its ticker, with NaN where the source has no price.
    """
    real = pd.DatetimeIndex(prices.dropna().index)
    if real.empty:
        return None
    try:
        due = trading_days(str(prices.name), real[0], end, now or datetime.now(UTC))
    except KeyError:
        return None
    return due.difference(real)


def last_move(prices: pd.Series, gaps: pd.DatetimeIndex | None) -> LastMove:
    """How many trading days the latest price change of one security covers."""
    real = pd.DatetimeIndex(prices.dropna().index)
    latest = real[-1]
    if gaps is None or gaps.empty or len(real) < 2:
        return LastMove(latest.date(), 1)
    if gaps[-1] > latest:
        return LastMove(latest.date(), 0)
    return LastMove(latest.date(), 1 + int(((gaps > real[-2]) & (gaps < latest)).sum()))


def describe_gaps(gaps: pd.DatetimeIndex) -> str:
    """Data-quality note, e.g. "no price on 2 trading days (2026-12-18, 2026-12-21)"."""
    days = "1 trading day" if len(gaps) == 1 else f"{len(gaps)} trading days"
    shown = ", ".join(d.date().isoformat() for d in gaps[-_DATES_SHOWN:])
    latest = "latest " if len(gaps) > _DATES_SHOWN else ""
    return f"no price on {days} ({latest}{shown}); the next change covers more than one day"
