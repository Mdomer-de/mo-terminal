"""Security classification: name, sector, country and asset class for allocation views.

A curated table (``data/securities.csv``) covers the demo portfolio and common large caps and
ETFs. Sectors follow the standard eleven equity sectors; funds use Diversified, Fixed Income
or Commodities. Any ticker not in the table is reported as "Unclassified", never guessed.
"""

from __future__ import annotations

import csv
from collections.abc import Iterable
from dataclasses import dataclass
from functools import cache
from pathlib import Path

SECURITIES_PATH = Path(__file__).resolve().parents[2] / "data" / "securities.csv"
UNCLASSIFIED = "Unclassified"


@dataclass(frozen=True, slots=True)
class SecurityInfo:
    ticker: str
    name: str
    sector: str
    country: str
    asset_class: str


@cache
def _table(path: Path = SECURITIES_PATH) -> dict[str, SecurityInfo]:
    with path.open(encoding="utf-8", newline="") as f:
        rows = [SecurityInfo(**{k: v.strip() for k, v in row.items()}) for row in csv.DictReader(f)]
    return {r.ticker.upper(): r for r in rows}


def classify(ticker: str) -> SecurityInfo:
    """Metadata for ``ticker``; unknown tickers get "Unclassified" in every field but the name."""
    known = _table().get(ticker.upper())
    if known is not None:
        return known
    return SecurityInfo(ticker, ticker, UNCLASSIFIED, UNCLASSIFIED, UNCLASSIFIED)


def classify_all(tickers: Iterable[str]) -> dict[str, SecurityInfo]:
    return {t: classify(t) for t in tickers}
