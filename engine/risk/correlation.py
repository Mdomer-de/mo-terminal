"""Correlation structure and diversification."""

from __future__ import annotations

import numpy as np
import pandas as pd

from engine.risk.market_sensitivity import BetaMethod, to_weekly


def correlation_matrix(returns: pd.DataFrame, method: BetaMethod = "daily") -> pd.DataFrame:
    """Pairwise correlations. ``dimson`` adds lag-one cross-covariances (Gamma_1 + Gamma_1')
    to the contemporaneous covariance before scaling by the standalone volatilities."""
    if method == "weekly":
        return to_weekly(returns).corr()
    if method == "daily" or len(returns) < 3:
        return returns.corr()
    x = returns.dropna().to_numpy(dtype=float)
    x = x - x.mean(axis=0)
    n = x.shape[0]
    gamma0 = x.T @ x / (n - 1)
    gamma1 = x[1:].T @ x[:-1] / (n - 1)
    cov = gamma0 + gamma1 + gamma1.T
    sd = np.sqrt(np.diag(gamma0))
    with np.errstate(divide="ignore", invalid="ignore"):
        corr = np.clip(cov / np.outer(sd, sd), -1.0, 1.0)
    np.fill_diagonal(corr, 1.0)
    return pd.DataFrame(corr, index=returns.columns, columns=returns.columns)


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
