"""Exchange session status (regular hours, weekdays; public holidays not modelled)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, time
from zoneinfo import ZoneInfo


@dataclass(frozen=True, slots=True)
class Exchange:
    code: str
    timezone: str
    opens: time
    closes: time


EXCHANGES = (
    Exchange("XETRA", "Europe/Berlin", time(9, 0), time(17, 30)),
    Exchange("NYSE", "America/New_York", time(9, 30), time(16, 0)),
)


@dataclass(frozen=True, slots=True)
class SessionStatus:
    code: str
    is_open: bool
    local_time: str


def session_status(now: datetime, exchange: Exchange) -> SessionStatus:
    """Whether `exchange` is in its regular session at the aware datetime `now`."""
    local = now.astimezone(ZoneInfo(exchange.timezone))
    is_open = local.weekday() < 5 and exchange.opens <= local.time() < exchange.closes
    return SessionStatus(exchange.code, is_open, local.strftime("%H:%M"))
