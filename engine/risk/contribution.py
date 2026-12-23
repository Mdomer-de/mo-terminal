"""Which holding causes the risk: every holding's part of the portfolio's VaR and CVaR.

A holding's own volatility says little about what it does to a portfolio. What counts is how it
moves together with everything else, so its part of the risk is its weight times its covariance
with the portfolio.

- **Ordinary risk:** ``share_i = w_i cov(r_i, r_p) / var(r_p)``. The shares add up to 1, and applied
  to the parametric VaR they split it without a remainder (Euler allocation). The small average
  return inside that VaR is spread in the same proportion: giving each holding its own would make
  whatever did well in the past look less risky.
- **Worst days:** the holding's average loss on the days beyond the VaR. The parts add up to the
  historical CVaR and assume no distribution.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd

from engine.risk.var import historical_cvar, historical_var, parametric_var

ADD_STEP = 0.01  # "a little more of it": one percent of the portfolio, paid with new money


@dataclass(frozen=True, slots=True)
class HoldingContribution:
    ticker: str
    weight: float
    risk_share: float  # part of the portfolio's variance; negative for a hedge
    var: float  # part of the parametric VaR
    var_if_added: float  # change of the VaR with ADD_STEP more of this holding
    var_if_sold: float  # change of the VaR with the holding turned into cash
    tail_loss: float  # average loss on the worst days, as part of the portfolio
    tail_share: float


@dataclass(frozen=True, slots=True)
class RiskContributions:
    confidence: float
    var: float  # parametric, one day
    cvar: float  # historical, one day
    tail_days: int  # number of days behind the CVaR
    holdings: tuple[HoldingContribution, ...]


def risk_contributions(
    returns: pd.DataFrame, weights: pd.Series, confidence: float
) -> RiskContributions:
    """Split the one-day risk of ``weights`` over the holdings (columns of daily returns)."""
    r = returns.to_numpy(dtype=float)
    w = weights.reindex(returns.columns).to_numpy(dtype=float)
    p = r @ w
    centred = r - r.mean(axis=0)
    with_portfolio = centred.T @ (p - p.mean()) / (len(p) - 1)  # cov(r_i, r_p)
    own = r.var(axis=0, ddof=1)
    mean, variance = float(p.mean()), float(p.var(ddof=1))
    var = parametric_var(mean, math.sqrt(variance), confidence)

    def var_change(i: int, step: float) -> float:
        """Change of the VaR when the weight of holding ``i`` changes by ``step``."""
        moved = variance + 2 * step * with_portfolio[i] + step**2 * own[i]
        sigma = math.sqrt(max(moved, 0.0))
        return parametric_var(mean + step * float(r[:, i].mean()), sigma, confidence) - var

    tail = p <= -historical_var(p, confidence)
    cvar = historical_cvar(p, confidence)
    losses = -(r[tail].mean(axis=0) * w)
    shares = w * with_portfolio / variance
    return RiskContributions(
        confidence=confidence,
        var=var,
        cvar=cvar,
        tail_days=int(np.count_nonzero(tail)),
        holdings=tuple(
            HoldingContribution(
                ticker=str(ticker),
                weight=float(w[i]),
                risk_share=float(shares[i]),
                var=float(shares[i]) * var,
                var_if_added=var_change(i, ADD_STEP),
                var_if_sold=var_change(i, -float(w[i])),
                tail_loss=float(losses[i]),
                tail_share=float(losses[i]) / cvar,
            )
            for i, ticker in enumerate(returns.columns)
        ),
    )
