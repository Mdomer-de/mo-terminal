"""Portfolio definition: holdings, weight validation and CSV parsing."""

from __future__ import annotations

import csv
import io
import math
import re
from dataclasses import dataclass
from pathlib import Path

from engine.errors import PortfolioError

DEMO_PORTFOLIO_PATH = Path(__file__).resolve().parents[2] / "data" / "demo_portfolio.csv"
_TICKER_RE = re.compile(r"^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$")
_WEIGHT_TOLERANCE = 1e-6
MAX_HOLDINGS = 50
_ECHO_CHARS = 20  # user input quoted back in error messages is truncated to this length


def _echo(raw: str) -> str:
    """Quote user input safely in an error message: short, never the whole upload."""
    return raw if len(raw) <= _ECHO_CHARS else raw[:_ECHO_CHARS] + "…"


@dataclass(frozen=True, slots=True)
class Holding:
    ticker: str
    weight: float


@dataclass(frozen=True, slots=True)
class Portfolio:
    """A long-only, fully invested portfolio. Weights are normalised to sum to 1."""

    holdings: tuple[Holding, ...]

    @classmethod
    def from_weights(cls, weights: dict[str, float], *, normalise: bool = True) -> Portfolio:
        if not weights:
            raise PortfolioError("Portfolio is empty: add at least one holding.")
        cleaned: dict[str, float] = {}
        for raw_ticker, weight in weights.items():
            ticker = normalise_ticker(raw_ticker)
            if not math.isfinite(weight) or weight < 0:
                raise PortfolioError(f"{ticker}: weight must be a non-negative number.")
            cleaned[ticker] = cleaned.get(ticker, 0.0) + float(weight)
        total = sum(cleaned.values())
        if total <= 0:
            raise PortfolioError("Weights sum to zero.")
        if not normalise and abs(total - 1.0) > _WEIGHT_TOLERANCE:
            raise PortfolioError(f"Weights sum to {total:.4f}, expected 1.0.")
        holdings = tuple(Holding(ticker=t, weight=w / total) for t, w in cleaned.items() if w > 0)
        if len(holdings) > MAX_HOLDINGS:
            raise PortfolioError(
                f"Portfolio has {len(holdings)} holdings; the maximum is {MAX_HOLDINGS}."
            )
        return cls(holdings=holdings)

    @property
    def tickers(self) -> list[str]:
        return [h.ticker for h in self.holdings]

    @property
    def weights(self) -> dict[str, float]:
        return {h.ticker: h.weight for h in self.holdings}


def normalise_ticker(raw: str) -> str:
    ticker = raw.strip().upper()
    if not _TICKER_RE.match(ticker):
        raise PortfolioError(f"'{_echo(raw)}' is not a valid ticker symbol.")
    return ticker


def parse_portfolio_csv(text: str) -> Portfolio:
    """Parse a `ticker,weight` CSV. Weights may be fractions or percentages."""
    reader = csv.reader(io.StringIO(text.strip()))
    weights: dict[str, float] = {}
    for line_no, row in enumerate(reader, start=1):
        cells = [c.strip() for c in row]
        if not cells or all(not c for c in cells):
            continue
        if line_no == 1 and cells[0].lower() == "ticker":
            continue
        if len(cells) < 2:
            raise PortfolioError(f"Line {line_no}: expected 'ticker,weight'.")
        try:
            weight = float(cells[1].rstrip("%"))
        except ValueError as exc:
            raise PortfolioError(f"Line {line_no}: '{_echo(cells[1])}' is not a number.") from exc
        ticker = normalise_ticker(cells[0])
        weights[ticker] = weights.get(ticker, 0.0) + weight
    return Portfolio.from_weights(weights)


def load_demo_portfolio() -> Portfolio:
    return parse_portfolio_csv(DEMO_PORTFOLIO_PATH.read_text(encoding="utf-8"))
