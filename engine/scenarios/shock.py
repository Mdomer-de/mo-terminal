"""Custom shocks: what a sudden move of shares, rates and the dollar would do to a portfolio.

Per holding: ``(1 + US)^b_us x (1 + Europe)^b_eu x exp(b_rates x points) x (1 + dollar)^b_usd - 1``.
Compounding keeps every loss below 100%. Only the markets the user moves have an effect.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal, get_args

import pandas as pd

Factor = Literal["us", "europe", "rates", "dollar"]
FACTORS: tuple[Factor, ...] = get_args(Factor)


@dataclass(frozen=True, slots=True)
class Sensitivity:
    """How a holding reacts to each market. 0 = no statistically clear link."""

    ticker: str
    kind: Literal["measured", "estimated"]
    stand_in: str | None  # name of the index behind an estimate
    us: float  # % per 1% move of US shares
    europe: float  # % per 1% move of European shares
    rates: float  # log return per +1 percentage point of the US 10-year yield
    dollar: float  # % per 1% move of the dollar against the euro
    r_squared: float  # share of the weekly moves explained
    weeks: int


@dataclass(frozen=True, slots=True)
class Shock:
    """Sudden moves: fractions for shares and the dollar, percentage points for rates."""

    us: float = 0.0
    europe: float = 0.0
    rates: float = 0.0
    dollar: float = 0.0

    def __post_init__(self) -> None:
        if min(self.us, self.europe, self.dollar) <= -1:
            raise ValueError("A market cannot fall by 100% or more than 100%.")


@dataclass(frozen=True, slots=True)
class ShockOutcome:
    total_return: float
    by_factor: dict[Factor, float]  # adds up to total_return
    returns: dict[str, float]  # per holding


def apply_shock(s: Sensitivity, shock: Shock) -> dict[Factor, float]:
    """The holding's return, split by market. The parts add up to the full return.

    Returns multiply, so the total is shared out in proportion to each market's log effect.
    """
    logs: dict[Factor, float] = {
        "us": s.us * math.log1p(shock.us),
        "europe": s.europe * math.log1p(shock.europe),
        "rates": s.rates * shock.rates,
        "dollar": s.dollar * math.log1p(shock.dollar),
    }
    total = math.fsum(logs.values())
    scale = math.expm1(total) / total if total else 1.0
    return {f: v * scale for f, v in logs.items()}


def shock_portfolio(
    holdings: Sequence[Sensitivity], shock: Shock, weights: pd.Series
) -> ShockOutcome:
    """Weights are rescaled to the holdings given."""
    w = weights.reindex([s.ticker for s in holdings]).fillna(0.0)
    w = w / w.sum()
    parts = {s.ticker: apply_shock(s, shock) for s in holdings}
    by_factor = {f: float(sum(w[t] * p[f] for t, p in parts.items())) for f in FACTORS}
    return ShockOutcome(
        total_return=sum(by_factor.values()),
        by_factor=by_factor,
        returns={t: sum(p.values()) for t, p in parts.items()},
    )
