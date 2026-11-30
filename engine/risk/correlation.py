"""Correlation structure and diversification."""

from __future__ import annotations

import numpy as np
import pandas as pd


def correlation_matrix(returns: pd.DataFrame) -> pd.DataFrame:
    return returns.corr(method="pearson")


def average_pairwise_correlation(corr: pd.DataFrame) -> float:
    n = len(corr)
    if n < 2:
        return float("nan")
    values = corr.to_numpy(dtype=float)
    return float(values[~np.eye(n, dtype=bool)].mean())


def diversification_ratio(returns: pd.DataFrame, weights: pd.Series) -> float:
    """Weighted average of standalone vols divided by portfolio vol (>= 1; higher = more
    diversified). Choueifaty & Coignard (2008)."""
    w = weights.reindex(returns.columns).to_numpy(dtype=float)
    cov = returns.cov().to_numpy(dtype=float)
    portfolio_vol = float(np.sqrt(w @ cov @ w))
    if portfolio_vol == 0:
        return float("nan")
    return float(w @ np.sqrt(np.diag(cov))) / portfolio_vol
