"""Inputs and reference values for the browser maths cross-check (web/lib/quant).

The browser recomputes the light risk metrics in TypeScript. To prove it matches the Python
engine, this module writes ``tests/fixtures/crosscheck.json`` with:

- ``dataset``: the demo dataset exactly as ``POST /api/dataset`` serves it, built
  from the frozen price fixture. The TypeScript report built from it must reproduce the
  golden reports in ``regression_v01.json`` (also produced by the engine) to 1e-6.
- ``positions``: buy-and-hold positions for EUR 1,000,000 invested on INCEPTION, from
  ``engine.portfolio.build_positions``. The TypeScript port must match to 1e-6.
- ``since_launch``: total returns from ``engine.portfolio.since_launch``. The frozen prices end
  on the real launch day, so earlier days stand in for it; that day itself must give null.
- ``stress``: the demo portfolio's crisis replays as the API serves them, and their outcomes
  from ``engine.scenarios.outcome`` at target and at drifted weights. Must match to 1e-6.
- ``shocks``: the demo portfolio's sensitivities as the API serves them, and the results of a
  few custom shocks from ``engine.scenarios.shock_portfolio``. Must match to 1e-6.
- ``news``: what the demo portfolio and the benchmark did during each story of the News page, from
  ``engine.scenarios.story_outcome`` at target and at drifted weights. Must match to 1e-6.
- ``contributions``: each holding's part of the risk from ``engine.risk.risk_contributions``, at
  target and at drifted weights, for every lookback. Must match to 1e-6.
- ``factors``: the market drivers as the API serves them, measured on generated factor data (the
  real data may not be stored), and the splits of risk and return from
  ``engine.factors.split_by_driver``: target weights, drifted weights and one holding. 1e-6.
- ``whatif``: savings plans on that dataset from ``engine.portfolio.simulate``: a lump sum with
  a monthly plan, each alone, and a shorter period. Must match to 1e-6.
- ``cutouts``: datasets for a few of the demo holdings, or another benchmark: the days the engine
  leaves out because every market involved was closed, and the 3-year KPIs. The browser cuts the
  same datasets out of the saved demo prices. Must match to 1e-6.
- ``risk_free``: average €STR per lookback, and the Sharpe and Sortino ratios that use it.
- ``primitives``: reference values from numpy/scipy for the statistical building blocks
  (normal quantile and CDF, chi-square tail, binomial CDF, quantiles, moments, histogram).

A pytest check fails if the file is stale. Regenerate with:
    python -m tests.engine.crosscheck --update
"""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from datetime import date
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

from api import schemas
from api.service import (
    dataset_out,
    factor_model_out,
    stress_replays_out,
    stress_sensitivities_out,
)
from engine.data.dataset import LOOKBACK_YEARS, build_dataset
from engine.data.portfolio import Portfolio
from engine.data.providers import PriceFetch, SnapshotProvider
from engine.data.rates import SavedRates
from engine.factors import measure_drivers, split_by_driver
from engine.milestones import LAUNCH
from engine.portfolio import build_positions, simulate, since_launch
from engine.portfolio.whatif import Outcome
from engine.risk import CONFIDENCES, RiskSettings, build_risk_report, risk_contributions
from engine.scenarios import (
    Sensitivity,
    Shock,
    measure_sensitivities,
    outcome,
    replay_crises,
    saved_history,
    shock_portfolio,
    story_outcome,
)
from tests.engine.factor_data import FixedFactors, generated_factors
from tests.engine.regression import FIXTURES, FROZEN_PRICES, frozen_dataset, frozen_risk_free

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


def launches() -> list[dict[str, Any]]:
    m = frozen_dataset().market
    out = []
    for launch in (date(2026, 10, 30), date(2024, 1, 2), LAUNCH):
        r = since_launch(m.prices, m.benchmark_prices, m.weights, launch)
        result = r and {
            "start": r.start.isoformat(),
            "as_of": r.as_of.isoformat(),
            "total_return": r.total_return,
            "benchmark_return": r.benchmark_return,
        }
        out.append({"launch": launch.isoformat(), "result": result})
    return out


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


# The days of the stories in web/lib/news.ts; a browser test fails when the two differ.
STORIES = {
    "nvidia-2026": (date(2026, 11, 6), date(2026, 11, 20)),
    "iran-2026": (date(2026, 2, 27), date(2026, 3, 30)),
    "tariffs-2025": (date(2025, 4, 2), date(2025, 4, 8)),
    "germany-2025": (date(2025, 3, 4), date(2025, 3, 5)),
    "deepseek-2025": (date(2025, 1, 24), date(2025, 1, 27)),
    "august-2024": (date(2024, 7, 31), date(2024, 8, 5)),
}


def news(
    dataset: dict[str, Any], target: dict[str, float], drifted: dict[str, float]
) -> list[dict[str, Any]]:
    """The stories on the prices as the browser sees them."""
    prices = pd.DataFrame(dataset["prices"], index=pd.DatetimeIndex(dataset["dates"]))
    closed = date.fromisoformat(dataset["risk_end"])
    out = []
    for weights in (target, drifted, {dataset["benchmark"]: 1.0}):
        for story, (start, end) in STORIES.items():
            o = story_outcome(prices[list(weights)], pd.Series(weights), start, end, closed)
            out.append(
                {
                    "story": story,
                    "start": start.isoformat(),
                    "end": end.isoformat(),
                    "weights": weights,
                    "first_day": o.first_day.isoformat(),
                    "first_day_return": o.first_day_return,
                    "total_return": o.period.total_return,
                    "worst_return": o.period.worst_return,
                    "worst_date": o.period.worst_date.isoformat(),
                    "contributions": o.period.contributions,
                    "turned": o.turned and o.turned.isoformat(),
                }
            )
    return out


def contributions(target: dict[str, float], drifted: dict[str, float]) -> list[dict[str, Any]]:
    out = []
    for years in LOOKBACK_YEARS:
        returns = frozen_dataset().lookback(years).returns
        for weights in (target, drifted):
            for confidence in CONFIDENCES:
                result = risk_contributions(returns, pd.Series(weights), confidence)
                out.append({"years": years, "weights": weights, "result": asdict(result)})
    return out


SHOCKS = [
    Shock(us=-0.3, europe=-0.3),
    Shock(rates=2.0),
    Shock(dollar=-0.15),
    Shock(us=-0.2, europe=0.1, rates=-1.5, dollar=0.25),
    Shock(),
]


def shocks(weights: dict[str, float]) -> dict[str, Any]:
    served = stress_sensitivities_out(
        measure_sensitivities(list(weights), saved_history(), DATA_END)
    )
    rounded = [_sensitivity(s) for s in served.holdings]  # as the browser sees them
    results = []
    for shock in SHOCKS:
        o = shock_portfolio(rounded, shock, pd.Series(weights))
        results.append({"shock": asdict(shock), **asdict(o)})
    return {
        "sensitivities": served.model_dump(mode="json"),
        "weights": weights,
        "results": results,
    }


def _sensitivity(s: schemas.SensitivityOut) -> Sensitivity:
    return Sensitivity(**s.model_dump())


def factors(target: dict[str, float], drifted: dict[str, float]) -> dict[str, Any]:
    model = measure_drivers(
        list(target), saved_history(), FixedFactors(generated_factors()), SavedRates(), DATA_END
    )
    splits = []
    for weights in (target, drifted, {"MSFT": 1.0}):
        split = split_by_driver(model, pd.Series(weights))
        splits.append({"weights": weights, "result": asdict(split)})
    return {"model": factor_model_out(model).model_dump(mode="json"), "splits": splits}


PLANS = [
    # start, end, lump sum, monthly amount
    ("2021-12-01", "2026-11-30", 10_000.0, 500.0),
    ("2021-12-01", "2026-11-30", 40_500.0, 0.0),
    ("2021-12-01", "2026-11-30", 0.0, 250.0),
    ("2023-03-18", "2025-06-22", 5_000.0, 100.0),  # both dates fall on a weekend
]


def _path(o: Outcome) -> dict[str, Any]:
    fields = {k: v for k, v in asdict(o).items() if k != "history"}
    return {**fields, "history_sum": float(o.history.sum())}


def whatif(dataset: dict[str, Any]) -> list[dict[str, Any]]:
    """Savings plans on the prices as the browser sees them."""
    prices = pd.DataFrame(dataset["prices"], index=pd.DatetimeIndex(dataset["dates"]))
    out = []
    for start, end, lump_sum, monthly in PLANS:
        span = prices.loc[start:end]
        r = simulate(
            span[dataset["tickers"]],
            span[dataset["benchmark"]],
            pd.Series(dataset["weights"]),
            lump_sum,
            monthly,
        )
        out.append(
            {
                "plan": {
                    "start": start,
                    "end": end,
                    "lump_sum_eur": lump_sum,
                    "monthly_eur": monthly,
                },
                "start": r.start.isoformat(),
                "end": r.end.isoformat(),
                "instalments": r.instalments,
                "contributed_eur": r.contributed_eur,
                "portfolio": _path(r.portfolio),
                "benchmark_outcome": _path(r.benchmark),
                "contributions": [asdict(c) for c in r.contributions],
            }
        )
    return out


class _TradedDays(SnapshotProvider):
    """The frozen prices as a download returns them: only days on which something traded."""

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        full = super().fetch(tickers, start, end)
        return PriceFetch(full.prices.dropna(how="all"), full.sources, full.errors)


CUTOUTS: list[tuple[dict[str, float], str]] = [
    ({"SAP.DE": 1.0}, "IWDA.AS"),
    ({"AAPL": 1.0}, "IWDA.AS"),
    ({"SAP.DE": 0.5, "SIE.DE": 0.3, "EXS1.DE": 0.2}, "IWDA.AS"),
    ({"MSFT": 0.6, "SAP.DE": 0.4}, "SPY"),
]


def cutouts() -> list[dict[str, Any]]:
    all_days = frozen_dataset().market.prices.index
    out = []
    for weights, benchmark in CUTOUTS:
        ds = build_dataset(
            Portfolio.from_weights(weights), _TradedDays(FROZEN_PRICES), DATA_END, benchmark
        )
        kpis = asdict(build_risk_report(ds.lookback(3), RiskSettings(risk_free_annual=0.02)).kpis)
        left_out = all_days.difference(ds.market.prices.index)
        out.append(
            {
                "weights": weights,
                "benchmark": benchmark,
                "left_out": [d.date().isoformat() for d in left_out],
                "starts": {str(w.years): w.start.date().isoformat() for w in ds.windows.values()},
                "holding_start": ds.holding_start.date().isoformat(),
                "kpis": {k: v for k, v in kpis.items() if isinstance(v, float) and np.isfinite(v)},
            }
        )
    return out


def risk_free() -> dict[str, Any]:
    out: dict[str, Any] = {}
    for years in LOOKBACK_YEARS:
        md = frozen_dataset().lookback(years)
        rate = frozen_risk_free().average(md.prices.index[0], md.returns.index[-1])
        kpis = build_risk_report(md, RiskSettings(risk_free_annual=rate)).kpis
        out[str(years)] = {"average": rate, "sharpe": kpis.sharpe, "sortino": kpis.sortino}
    return out


def crosscheck_payload() -> dict[str, Any]:
    dataset = dataset_out(frozen_dataset(), SavedRates()).model_dump(mode="json")
    dataset["as_of"] = FIXED_AS_OF
    held = positions()
    rows = held["positions"]
    target = {p["ticker"]: p["target_weight"] for p in rows}
    drifted = {p["ticker"]: p["weight"] for p in rows}
    return {
        "dataset": dataset,
        "positions": held,
        "contributions": contributions(target, drifted),
        "factors": factors(target, drifted),
        "news": news(dataset, target, drifted),
        "since_launch": launches(),
        "shocks": shocks(target),
        "stress": stress(target, drifted),
        "whatif": whatif(dataset),
        "cutouts": cutouts(),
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
