"""The crises that can be replayed. Dates are the US share market's closing peak and low."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True, slots=True)
class Crisis:
    id: str
    name: str
    start: date  # last close before the fall (the peak)
    end: date  # the low
    description: str


CRISES: tuple[Crisis, ...] = (
    Crisis(
        "gfc-2008",
        "2008 financial crisis",
        date(2007, 10, 9),
        date(2009, 3, 9),
        "Banks failed after the US housing bubble burst. Shares fell for 17 months.",
    ),
    Crisis(
        "covid-2020",
        "COVID crash 2020",
        date(2020, 2, 19),
        date(2020, 3, 23),
        "Lockdowns stopped the world economy. The fastest fall of its size on record.",
    ),
    Crisis(
        "rates-2022",
        "2022 rate shock",
        date(2022, 1, 3),
        date(2022, 10, 12),
        "Central banks raised rates to fight inflation. Shares and bonds fell together.",
    ),
)
