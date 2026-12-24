"""Regression lock: v0.1 risk numbers must not change unless a fix says so.

One fix did, on Mo's request in v0.4.4: yearly figures use the real number of trading days and
calendar time, and Monte Carlo uses the sample covariance. Nothing else moved (BUILD_LOG.md).

Headline values were published in BUILD_LOG.md (Session 2) and re-measured on the frozen
dataset; the golden file locks every other output (KPIs, VaR table incl. seeded Monte Carlo,
backtests, holdings, correlations, drawdown, histogram, time series) at 1e-6 relative.
"""

from __future__ import annotations

import json
import math
from typing import Any

import pytest

from tests.engine.regression import GOLDEN_PATH, Pipeline, frozen_report

REL_TOL = 1e-6
ABS_TOL = 1e-10


@pytest.fixture(scope="module")
def report_3y_weekly() -> dict[str, Any]:
    return frozen_report(3, "weekly")


def test_window_is_fixed(report_3y_weekly: dict[str, Any]) -> None:
    assert report_3y_weekly["start"] == "2023-12-01"
    assert report_3y_weekly["end"] == "2026-11-30"
    assert report_3y_weekly["observations"] == 778


def test_headline_numbers(report_3y_weekly: dict[str, Any]) -> None:
    k = report_3y_weekly["kpis"]
    assert k["beta"] == pytest.approx(0.9328, abs=5e-5)  # portfolio weekly beta
    assert k["beta_by_method"]["daily"] == pytest.approx(0.6832, abs=5e-5)
    assert k["beta_by_method"]["dimson"] == pytest.approx(0.9742, abs=5e-5)
    assert k["var_95"] == pytest.approx(0.01275, abs=5e-6)  # historical VaR 95% 1D
    assert k["sharpe"] == pytest.approx(1.4917, abs=5e-5)  # at 0%; with €STR: test_rates.py
    assert k["sortino"] == pytest.approx(2.1806, abs=5e-5)
    assert k["annualized_volatility"] == pytest.approx(0.1414, abs=5e-5)  # 0.1395 with 252 days
    assert k["annualized_return"] == pytest.approx(0.2225, abs=5e-5)  # 0.2158 with 252 days
    spy = next(h for h in report_3y_weekly["holdings"] if h["ticker"] == "SPY")
    assert spy["beta"] == pytest.approx(1.0461, abs=5e-5)


def _mismatches(
    expected: Any, actual: Any, path: str = "", rel_tol: float = REL_TOL, abs_tol: float = ABS_TOL
) -> list[str]:
    if isinstance(expected, dict) and isinstance(actual, dict):
        if expected.keys() != actual.keys():
            return [f"{path}: keys {sorted(expected)} != {sorted(actual)}"]
        return [
            m
            for k in expected
            for m in _mismatches(expected[k], actual[k], f"{path}.{k}", rel_tol, abs_tol)
        ]
    if isinstance(expected, list) and isinstance(actual, list):
        if len(expected) != len(actual):
            return [f"{path}: length {len(expected)} != {len(actual)}"]
        return [
            m
            for i, (e, a) in enumerate(zip(expected, actual, strict=True))
            for m in _mismatches(e, a, f"{path}[{i}]", rel_tol, abs_tol)
        ]
    if isinstance(expected, float) and isinstance(actual, float):
        ok = math.isclose(expected, actual, rel_tol=rel_tol, abs_tol=abs_tol)
        return [] if ok else [f"{path}: {expected!r} != {actual!r}"]
    return [] if expected == actual else [f"{path}: {expected!r} != {actual!r}"]


GOLDEN: dict[str, dict[str, Any]] = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


@pytest.mark.parametrize("via", ["direct", "dataset"])
@pytest.mark.parametrize("case", sorted(GOLDEN))
def test_report_matches_golden(case: str, via: Pipeline) -> None:
    """Both v0.1's per-lookback pipeline and v0.2's sliced dataset reproduce every value.

    The data-quality notes are text, reworded in v0.2.7, and tested in test_gaps.py.
    """
    years, method = case.split("Y-")
    actual = frozen_report(int(years), method, via)
    mismatches = _mismatches({**GOLDEN[case], "issues": []}, {**actual, "issues": []}, case)
    assert not mismatches, f"{len(mismatches)} changed value(s), first: {mismatches[:5]}"


def test_crosscheck_fixture_is_current() -> None:
    """The browser cross-check inputs (tests/fixtures/crosscheck.json) match the engine.

    The dataset must match exactly. The numpy/scipy reference values may differ in the last
    binary digit between operating systems, so they are compared at 1e-12 relative.
    """
    from tests.engine.crosscheck import CROSSCHECK_PATH, crosscheck_payload

    stored = json.loads(CROSSCHECK_PATH.read_text(encoding="utf-8"))
    fresh = json.loads(json.dumps(crosscheck_payload()))
    stale = "crosscheck.json is stale: run python -m tests.engine.crosscheck --update"
    assert stored["dataset"] == fresh["dataset"], stale
    for block in ("risk_free", "positions", "since_launch"):
        assert not _mismatches(stored[block], fresh[block], block, 1e-12, 0.0), stale
    assert not _mismatches(stored["primitives"], fresh["primitives"], "primitives", 1e-12, 0.0), (
        stale
    )
