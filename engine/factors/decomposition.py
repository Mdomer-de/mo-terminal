"""Split a portfolio's risk and return into its market drivers.

*Risk.* The portfolio's return is the sum of every driver's part and the part of the single
companies. A driver's share of the risk is ``Cov(its part, portfolio) / Var(portfolio)``, the same
rule as for a holding's share (``engine.risk.contribution``). All shares add up to exactly 1. A
share is negative when a driver works against the rest.

*Return.* Average cash rate, plus link times average return of each driver, plus what is left
unexplained. The unexplained part is uncertain; ``margin`` is half its 95% range.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass

import numpy as np
import pandas as pd

from engine.errors import DataUnavailableError
from engine.factors.exposures import DRIVERS, Driver, DriverModel


@dataclass(frozen=True, slots=True)
class DriverSplit:
    risk: Mapping[Driver, float]  # shares of the variance
    own_risk: float  # single companies; adds up to 1 with ``risk``
    returns: Mapping[Driver, float]  # a year, as for all returns here
    cash: float
    unexplained: float
    margin: float
    total_return: float


def split_by_driver(model: DriverModel, weights: pd.Series) -> DriverSplit:
    """Risk and return by driver at ``weights``, rebalanced weekly. Holdings the model left out
    are ignored and the others scaled up to 100%."""
    w = weights.reindex(list(model.tickers)).fillna(0.0).to_numpy(dtype=float)
    if w.sum() <= 0:
        raise DataUnavailableError("None of the holdings can be measured against the drivers.")
    w = w / w.sum()
    variance = float(w @ model.return_cov @ w)
    if variance <= 0:
        raise DataUnavailableError("These prices do not move, so there is no risk to split.")

    risk = dict.fromkeys(DRIVERS, 0.0)
    returns = dict.fromkeys(DRIVERS, 0.0)
    with_portfolio = {r: cov @ w for r, cov in model.driver_cov.items()}
    for weight, e in zip(w, model.exposures, strict=True):
        for k, driver in enumerate(DRIVERS):
            part = weight * e.links[driver] * with_portfolio[e.region][k]
            risk[driver] += float(part) / variance
            returns[driver] += float(weight) * e.returns[driver]
    unexplained = float(w @ np.array([e.unexplained for e in model.exposures]))
    error = float(np.sqrt(max(float(w @ model.unexplained_cov @ w), 0.0)))
    return DriverSplit(
        risk=risk,
        own_risk=1.0 - sum(risk.values()),
        returns=returns,
        cash=model.cash,
        unexplained=unexplained,
        margin=model.t_critical * error,
        total_return=model.cash + sum(returns.values()) + unexplained,
    )
