"""Which market index stands in for a holding that has no prices from a crisis.

A share uses the index of its home exchange, scaled by its beta. An index fund that is younger
than its index simply follows that index. Anything without a home share market (crypto,
currencies, futures, indices) has no stand-in and is left out.
"""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd

from engine.data.gaps import US, exchange_of


@dataclass(frozen=True, slots=True)
class StandIn:
    index: str
    name: str
    tracks: bool = False  # an index fund: follows the index one-for-one, no beta needed


_US = StandIn("^GSPC", "US share index")
_GERMANY = StandIn("^GDAXI", "German share index")
_EURO_AREA = StandIn("^STOXX50E", "Euro-area share index")

_HOME: dict[str, StandIn] = {
    US: _US,
    ".DE": _GERMANY,
    ".F": _GERMANY,
    **dict.fromkeys((".AS", ".PA", ".BR", ".LS", ".MC", ".MI", ".HE", ".VI", ".IR"), _EURO_AREA),
    # The Nordic indices start after 2007 in the free data.
    **dict.fromkeys((".ST", ".CO", ".OL"), _EURO_AREA),
    ".L": StandIn("^FTSE", "UK share index"),
    ".SW": StandIn("^SSMI", "Swiss share index"),
    ".TO": StandIn("^GSPTSE", "Canadian share index"),
    ".T": StandIn("^N225", "Japanese share index"),
    ".HK": StandIn("^HSI", "Hong Kong share index"),
    ".AX": StandIn("^AXJO", "Australian share index"),
}
_TRACKED: dict[str, StandIn] = {
    "EXS1.DE": StandIn("^GDAXI", "German share index", tracks=True),
    "IWDA.AS": StandIn("^990100-USD-STRD", "World share index", tracks=True),
}


def stand_in_for(ticker: str) -> StandIn | None:
    """The index that estimates ``ticker`` in a crisis it has no prices for, if there is one."""
    exchange = exchange_of(ticker)
    return _TRACKED.get(ticker) or (_HOME.get(exchange) if exchange else None)


def estimated_growth(index: pd.Series, beta: float) -> pd.Series:
    """Value of 1 invested at the first index level: ``(index_t / index_0) ** beta``.

    Compounding the beta keeps every estimate above zero. A straight line (beta x index return)
    loses more than 100% in a deep crash.
    """
    growth: pd.Series = (index / index.iloc[0]) ** beta
    return growth
