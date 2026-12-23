"""Frozen v0.1 risk outputs: the reference the v0.2 rebuild must reproduce.

The reports are built from a frozen copy of the price snapshot (tests/fixtures) over fixed
windows, so they never drift with today's date or the nightly snapshot refresh.

Regenerate the golden file only on purpose (a documented methodology change):
    python -m tests.engine.regression --update
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import math
from datetime import date
from functools import cache
from pathlib import Path
from typing import Any, Literal

import pandas as pd

from engine.data import SnapshotProvider, build_market_data, load_demo_portfolio
from engine.data.dataset import LOOKBACK_YEARS, MarketDataset, build_dataset, window_start
from engine.data.market import MarketData
from engine.data.rates import RiskFree, SavedRates, risk_free_on
from engine.risk import RiskSettings, build_risk_report
from engine.risk.market_sensitivity import BETA_METHODS

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
FROZEN_PRICES = FIXTURES / "prices_2026-11-30.csv"
GOLDEN_PATH = FIXTURES / "regression_v01.json"
FROZEN_END = date(2026, 11, 30)
FULL_SERIES_METHOD = "weekly"  # default method: keep every time series
SIGNIFICANT_DIGITS = 12

# "direct": v0.1's pipeline, one download per lookback. "dataset": v0.2's canonical dataset,
# cleaned once over five years and sliced per lookback (what the browser does).
Pipeline = Literal["direct", "dataset"]


@cache
def frozen_dataset() -> MarketDataset:
    return build_dataset(load_demo_portfolio(), SnapshotProvider(FROZEN_PRICES), FROZEN_END)


def frozen_market_data(years: int, via: Pipeline = "direct") -> MarketData:
    if via == "dataset":
        return frozen_dataset().lookback(years)
    return build_market_data(
        load_demo_portfolio(),
        SnapshotProvider(FROZEN_PRICES),
        window_start(FROZEN_END, years),
        FROZEN_END,
    )


@cache
def frozen_risk_free() -> RiskFree:
    """€STR on the frozen dataset's dates (published rates are final, so this never drifts)."""
    rf = risk_free_on(pd.DatetimeIndex(frozen_dataset().market.prices.index), SavedRates())
    assert rf is not None
    return rf


def _clean(value: Any) -> Any:
    if isinstance(value, float):
        return None if not math.isfinite(value) else float(f"{value:.{SIGNIFICANT_DIGITS}g}")
    if isinstance(value, dict):
        return {str(k): _clean(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [_clean(v) for v in value]
    return value


def frozen_report(years: int, method: str, via: Pipeline = "direct") -> dict[str, Any]:
    """One risk report for the demo portfolio on the frozen data, as plain JSON-ready data."""
    md = frozen_market_data(years, via)
    report = dataclasses.asdict(build_risk_report(md, RiskSettings(beta_method=method)))
    report.pop("as_of")  # wall-clock timestamp, not a risk number
    for holding in report["holdings"]:
        holding.pop("last_move")  # added in v0.2.7; covered by test_gaps.py
    if method != FULL_SERIES_METHOD:  # only rolling beta depends on the beta method
        series = report["timeseries"]["series"]
        report["timeseries"]["series"] = {"rolling_beta": series["rolling_beta"]}
    return dict(_clean(report))


def frozen_reports() -> dict[str, dict[str, Any]]:
    return {f"{y}Y-{m}": frozen_report(y, m) for y in LOOKBACK_YEARS for m in BETA_METHODS}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update", action="store_true", help="rewrite the golden file")
    args = parser.parse_args()
    if not args.update:
        parser.error("refusing to touch the golden file without --update")
    GOLDEN_PATH.write_text(
        json.dumps(frozen_reports(), separators=(",", ":"), sort_keys=True) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {GOLDEN_PATH} ({GOLDEN_PATH.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
