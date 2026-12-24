"""Value-at-Risk and Expected Shortfall (CVaR).

Sign convention: VaR and CVaR are reported as *positive loss fractions* of portfolio
value over a one-day horizon. A 95% VaR of 0.021 means "on 95% of days the loss should
not exceed 2.1%".
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal

import numpy as np
import pandas as pd
from scipy import stats
from sklearn.covariance import LedoitWolf

Distribution = Literal["normal", "t"]
MIN_DAYS_PER_HOLDING = 10  # fewer daily returns per holding than this: shrink the covariance


def _check_confidence(confidence: float) -> None:
    if not 0.5 < confidence < 1:
        raise ValueError("confidence must be in (0.5, 1)")


# --- Historical simulation -------------------------------------------------------------


def historical_var(returns: pd.Series | np.ndarray, confidence: float) -> float:
    """Empirical VaR: minus the (1 - c) quantile (linear interpolation) of returns."""
    _check_confidence(confidence)
    r = np.asarray(returns, dtype=float)
    r = r[np.isfinite(r)]
    return float(-np.quantile(r, 1 - confidence))


def historical_cvar(returns: pd.Series | np.ndarray, confidence: float) -> float:
    """Empirical Expected Shortfall: mean loss on days at or beyond the VaR threshold."""
    _check_confidence(confidence)
    r = np.asarray(returns, dtype=float)
    r = r[np.isfinite(r)]
    threshold = np.quantile(r, 1 - confidence)
    return float(-r[r <= threshold].mean())


# --- Parametric (variance-covariance) --------------------------------------------------


def parametric_var(mu: float, sigma: float, confidence: float) -> float:
    """Gaussian VaR: -(mu + sigma * z_{1-c})."""
    _check_confidence(confidence)
    return float(-(mu + sigma * stats.norm.ppf(1 - confidence)))


def parametric_cvar(mu: float, sigma: float, confidence: float) -> float:
    """Gaussian Expected Shortfall: sigma * phi(z_c) / (1 - c) - mu."""
    _check_confidence(confidence)
    z = stats.norm.ppf(confidence)
    return float(sigma * stats.norm.pdf(z) / (1 - confidence) - mu)


def cornish_fisher_var(
    mu: float, sigma: float, skewness: float, excess_kurtosis: float, confidence: float
) -> float:
    """Modified VaR: Gaussian quantile adjusted for skew and fat tails (Cornish-Fisher)."""
    _check_confidence(confidence)
    z = stats.norm.ppf(1 - confidence)
    s, k = skewness, excess_kurtosis
    z_cf = z + (z**2 - 1) * s / 6 + (z**3 - 3 * z) * k / 24 - (2 * z**3 - 5 * z) * s**2 / 36
    return float(-(mu + sigma * z_cf))


# --- Monte Carlo -----------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class MonteCarloResult:
    simulated: np.ndarray  # simulated one-day portfolio returns
    distribution: Distribution
    n_sims: int

    def var(self, confidence: float) -> float:
        return historical_var(self.simulated, confidence)

    def cvar(self, confidence: float) -> float:
        return historical_cvar(self.simulated, confidence)


def asset_covariance(asset_returns: pd.DataFrame) -> np.ndarray:
    """Sample covariance of the holdings, so the portfolio keeps exactly its measured volatility.

    With too few days for the number of holdings that matrix is unreliable. Then the Ledoit-Wolf
    estimate is used: more stable, but it pulls the holdings' correlations towards zero, which
    makes the portfolio look a little safer than it was.
    """
    r = asset_returns.to_numpy(dtype=float)
    days, holdings = r.shape
    if days < MIN_DAYS_PER_HOLDING * holdings:
        return np.asarray(LedoitWolf().fit(r).covariance_)
    return np.atleast_2d(np.cov(r, rowvar=False, ddof=1))


def monte_carlo_simulation(
    asset_returns: pd.DataFrame,
    weights: pd.Series,
    n_sims: int = 50_000,
    distribution: Distribution = "t",
    dof: float = 5.0,
    seed: int = 42,
) -> MonteCarloResult:
    """Simulate one-day portfolio returns from a multivariate model of asset returns.

    Mean: sample mean. Covariance: see ``asset_covariance``. Distribution: multivariate
    normal, or multivariate Student-t with `dof` degrees of freedom rescaled so its
    covariance equals the estimate (fat tails, same variance).
    """
    if distribution == "t" and dof <= 2:
        raise ValueError("Student-t degrees of freedom must exceed 2")
    w = weights.reindex(asset_returns.columns).to_numpy(dtype=float)
    mu = asset_returns.mean().to_numpy(dtype=float)
    cov = asset_covariance(asset_returns)
    chol = np.linalg.cholesky(cov + 1e-12 * np.eye(len(cov)))
    rng = np.random.default_rng(seed)
    z = rng.standard_normal((n_sims, len(w))) @ chol.T
    if distribution == "t":
        chi = rng.chisquare(dof, size=(n_sims, 1))
        z = z * np.sqrt((dof - 2) / chi)
    return MonteCarloResult(simulated=(mu + z) @ w, distribution=distribution, n_sims=n_sims)


# --- Horizon scaling & backtesting -----------------------------------------------------


def scale_to_horizon(one_day: float, days: int) -> float:
    """Square-root-of-time scaling (assumes i.i.d. returns, zero mean)."""
    return one_day * math.sqrt(days)


@dataclass(frozen=True, slots=True)
class VarBacktest:
    observations: int
    exceptions: int
    expected: float
    exception_rate: float
    kupiec_lr: float
    p_value: float
    zone: Literal["green", "yellow", "red"]


def kupiec_pof(exceptions: int, observations: int, confidence: float) -> tuple[float, float]:
    """Kupiec (1995) proportion-of-failures likelihood-ratio test; returns (LR, p-value)."""
    p = 1 - confidence
    n, x = observations, exceptions
    if n == 0:
        return float("nan"), float("nan")
    phat = x / n

    def loglik(prob: float) -> float:
        a = (n - x) * math.log(1 - prob) if x < n else 0.0
        b = x * math.log(prob) if x > 0 else 0.0
        return a + b

    lr = -2 * (loglik(p) - (loglik(phat) if 0 < phat < 1 else 0.0))
    lr = max(lr, 0.0)
    return lr, float(stats.chi2.sf(lr, df=1))


def basel_zone(
    exceptions: int, observations: int, confidence: float
) -> Literal["green", "yellow", "red"]:
    """Basel traffic light by binomial cumulative probability (<95% green, <99.99% yellow)."""
    cumulative = float(stats.binom.cdf(exceptions, observations, 1 - confidence))
    if cumulative < 0.95:
        return "green"
    if cumulative < 0.9999:
        return "yellow"
    return "red"


def backtest_historical_var(
    returns: pd.Series, confidence: float = 0.99, window: int = 250
) -> VarBacktest:
    """Roll a historical VaR over `window` days; count next-day losses that exceed it."""
    r = returns.dropna().to_numpy(dtype=float)
    if r.size <= window:
        raise ValueError("not enough history to backtest")
    forecasts = np.array(
        [-np.quantile(r[t - window : t], 1 - confidence) for t in range(window, r.size)]
    )
    realised = r[window:]
    exceptions = int((-realised > forecasts).sum())
    n = realised.size
    lr, p_value = kupiec_pof(exceptions, n, confidence)
    return VarBacktest(
        observations=n,
        exceptions=exceptions,
        expected=n * (1 - confidence),
        exception_rate=exceptions / n,
        kupiec_lr=lr,
        p_value=p_value,
        zone=basel_zone(exceptions, n, confidence),
    )
