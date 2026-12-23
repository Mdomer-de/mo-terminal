"""Inputs and reference values for the browser maths cross-check (web/lib/quant).

The browser recomputes the light risk metrics in TypeScript. To prove it matches the Python
engine, this module writes ``tests/fixtures/crosscheck.json`` with:

- ``dataset``: the five-year demo dataset exactly as ``POST /api/dataset`` serves it, built
  from the frozen price fixture. The TypeScript report built from it must reproduce the
  golden reports in ``regression_v01.json`` (also produced by the engine) to 1e-6.
- ``positions``: buy-and-hold positions for EUR 1,000,000 invested at the dataset's first
  date, from ``engine.portfolio.build_positions``. The TypeScript port must match to 1e-6.
- ``stress``: the demo portfolio's crisis replays as the API serves them, and their outcomes
  from ``engine.scenarios.outcome`` at target and at drifted weights. Must match to 1e-6.
- ``risk_free``: average €STR per lookback, and the Sharpe and Sortino ratios that use it.
- ``primitives``: reference values from numpy/scipy for the statistical building blocks
  (normal quantile and CDF, chi-square tail, binomial CDF, quantiles, moments, histogram).

A pytest check fails if the file is stale. Regenerate with:
    python -m tests.engine.crosscheck --update
"""

from __future__ import annotations

import argparse
import json
from datetime import date
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

from api.service import dataset_out, stress_replays_out
from engine.data.dataset import LOOKBACK_YEARS
from engine.data.rates import SavedRates
from engine.portfolio import build_positions
from engine.risk import RiskSettings, build_risk_report
from engine.scenarios import outcome, replay_crises, saved_history
from tests.engine.regression import FIXTURES, frozen_dataset, frozen_risk_free

CROSSCHECK_PATH = FIXTURES / "crosscheck.json"
FIXED_AS_OF = "2026-11-30T22:15:00+00:00"  # wall-clock stamp replaced so the file is stable
INVESTED_EUR = 1_000_000.0
DATA_END = date(2026, 11, 30)

NORM_PPF_P = [1e-10, 1e-4, 0.001, 0.01, 0.025, 0.05, 0.1, 0.3, 0.5, 0.7, 0.95, 0.99, 0.999]
NORM_CDF_X = [-7.5, -5, -3, -2.326, -1.645, -1, -0.5, 0, 0.5, 1, 1.645, 2.326, 3, 5, 7.5]
CHI2_X = [0, 0.1, 1, 3.841, 6.635, 10, 25]
BINOM_CASES = [(0, 250, 0.05), (4, 250, 0.01), (9, 250, 0.01), (12, 500, 0.05), (30, 500, 0.05),
               (1, 10, 0.5), (10, 1000, 0.01), (25, 528, 0.05)]  # fmt: skip
QUANTILES = [0.0, 0.01, 0.05, 0.25, 0.5, 0.95, 1.0]


def _sample() -> np.ndarray:
    """Fat-tailed daily-return-like sample (Student-t, 4 df, 1% scale), fixed seed."""
    return np.random.default_rng(7).standard_t(4, 501) * 0.01


def primitives() -> dict[str, Any]:
    x = _sample()
    counts, edges = np.histogram(x, bins=60)
    density = np.diff(stats.norm.cdf(edges, x.mean(), x.std(ddof=1))) * x.size
    return {
        "norm_ppf": [[p, float(stats.norm.ppf(p))] for p in NORM_PPF_P],
        "norm_cdf": [[v, float(stats.norm.cdf(v))] for v in NORM_CDF_X],
        "chi2_sf1": [[v, float(stats.chi2.sf(v, 1))] for v in CHI2_X],
        "binom_cdf": [[k, n, p, float(stats.binom.cdf(k, n, p))] for k, n, p in BINOM_CASES],
        "sample": x.tolist(),
        "quantile": [[q, float(np.quantile(x, q))] for q in QUANTILES],
        "std": float(x.std(ddof=1)),
        "skewness": float(stats.skew(x)),
        "excess_kurtosis": float(stats.kurtosis(x)),
        "histogram": {
            "edges": edges.tolist(),
            "counts": counts.tolist(),
            "normal_density": density.tolist(),
        },
    }


def positions() -> dict[str, Any]:
    m = frozen_dataset().market
    p = build_positions(m.prices, m.weights, m.currencies, INVESTED_EUR)
    return {
        "inception": p.inception.isoformat(),
        "as_of": p.as_of.isoformat(),
        "invested_eur": p.invested_eur,
        "value_eur": p.value_eur,
        "pnl_eur": p.pnl_eur,
        "pnl_pct": p.pnl_pct,
        "day_change_eur": p.day_change_eur,
        "day_change_pct": p.day_change_pct,
        "cagr": p.cagr,
        "best": p.best.ticker,
        "worst": p.worst.ticker,
        "positions": [
            {f: getattr(pos, f) for f in pos.__dataclass_fields__} for pos in p.positions
        ],
        "history_last": float(p.history.iloc[-1]),
        "history_min": float(p.history.min()),
    }


def stress(target: dict[str, float], drifted: dict[str, float]) -> dict[str, Any]:
    replays = stress_replays_out(replay_crises(list(target), saved_history(), DATA_END))
    outcomes = []
    for weights in (target, drifted):
        for replay in replays.replays:
            paths = {h.ticker: h.growth for h in replay.holdings}  # rounded, as the browser sees
            growth = pd.DataFrame(paths, index=pd.DatetimeIndex(replay.dates))
            o = outcome(growth, pd.Series(weights))
            outcomes.append(
                {
                    "weights": weights,
                    "crisis": replay.id,
                    "total_return": o.total_return,
                    "worst_return": o.worst_return,
                    "worst_date": o.worst_date.isoformat(),
                    "worst_day_return": o.worst_day_return,
                    "worst_day_date": o.worst_day_date.isoformat(),
                    "contributions": o.contributions,
                }
            )
    return {"replays": replays.model_dump(mode="json"), "outcomes": outcomes}


def risk_free() -> dict[str, Any]:
    out: dict[str, Any] = {}
    for years in LOOKBACK_YEARS:
        md = frozen_dataset().lookback(years)
        rate = frozen_risk_free().average(md.prices.index[0])
        kpis = build_risk_report(md, RiskSettings(risk_free_annual=rate)).kpis
        out[str(years)] = {"average": rate, "sharpe": kpis.sharpe, "sortino": kpis.sortino}
    return out


def crosscheck_payload() -> dict[str, Any]:
    dataset = dataset_out(frozen_dataset(), SavedRates()).model_dump(mode="json")
    dataset["as_of"] = FIXED_AS_OF
    held = positions()
    rows = held["positions"]
    return {
        "dataset": dataset,
        "positions": held,
        "stress": stress(
            {p["ticker"]: p["target_weight"] for p in rows},
            {p["ticker"]: p["weight"] for p in rows},
        ),
        "risk_free": risk_free(),
        "primitives": primitives(),
    }


def render(payload: dict[str, Any]) -> str:
    return json.dumps(payload, separators=(",", ":")) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update", action="store_true", help="rewrite the cross-check file")
    args = parser.parse_args()
    text = render(crosscheck_payload())
    if args.update:
        CROSSCHECK_PATH.write_text(text, encoding="utf-8", newline="\n")
        print(f"wrote {CROSSCHECK_PATH} ({len(text) / 1024:.0f} KB)")
    else:
        current = CROSSCHECK_PATH.read_text(encoding="utf-8") if CROSSCHECK_PATH.exists() else ""
        print("up to date" if current == text else "STALE: run with --update")


if __name__ == "__main__":
    main()
