"""Nightly web snapshot: holidays, validation, and the committed fallback file."""

from __future__ import annotations

import copy
import json
import math
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import pytest

from engine.data.factors import NoFactors
from engine.data.providers import SnapshotProvider
from engine.data.rates import SavedRates
from engine.scenarios import saved_history
from scripts.build_snapshot import (
    FALLBACK_HOLIDAY_DAYS,
    build_payload,
    exchange_holidays,
    holidays_after,
    validate,
)

ROOT = Path(__file__).resolve().parents[2]
FALLBACK = ROOT / "web" / "public" / "data" / "snapshot.fallback.json"
FROZEN = ROOT / "tests" / "fixtures" / "prices_2026-11-30.csv"


@pytest.fixture(scope="module")
def fallback() -> dict[str, Any]:
    return dict(json.loads(FALLBACK.read_text(encoding="utf-8")))


def test_holidays_match_published_exchange_calendars() -> None:
    h = exchange_holidays(date(2026, 12, 1), 60)
    # XETRA: Christmas Eve, Christmas Day, New Year's Eve, New Year's Day (26 Dec is a Saturday)
    assert h["XETRA"] == ["2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01"]
    # NYSE: Christmas, New Year's Day, Martin Luther King Jr. Day (3rd Monday of January)
    assert h["NYSE"] == ["2026-12-25", "2027-01-01", "2027-01-18"]


def test_a_refresh_on_a_holiday_keeps_that_day() -> None:
    """Prices refreshed by hand on Christmas Eve must still say that XETRA is closed that day."""
    h = holidays_after(date(2026, 12, 24), 60)
    assert h["XETRA"][0] == "2026-12-24"
    assert h["NYSE"][0] == "2026-12-25"
    assert holidays_after(date(2026, 11, 30), 60)["XETRA"][0] == "2026-12-24"


def test_holidays_are_weekdays_only() -> None:
    h = exchange_holidays(date(2027, 3, 20), 30)  # Easter 2027
    assert "2027-03-26" in h["XETRA"] and "2027-03-29" in h["XETRA"]  # Good Friday, Easter Monday
    assert "2027-03-26" in h["NYSE"] and "2027-03-29" not in h["NYSE"]
    assert all(date.fromisoformat(d).weekday() < 5 for days in h.values() for d in days)


def test_fallback_snapshot_is_valid(fallback: dict[str, Any]) -> None:
    assert validate(fallback) == []
    assert fallback["kind"] == "fallback"
    assert [m["lookback_years"] for m in fallback["monte_carlo"]] == [1, 3, 5]
    assert fallback["factors"]["end"] == "2026-10-30" and fallback["factors"]["weeks"] == 156


def _close(a: Any, b: Any) -> bool:
    if isinstance(a, float) and isinstance(b, float):
        return math.isclose(a, b, rel_tol=1e-12, abs_tol=0.0)
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_close(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(_close(x, y) for x, y in zip(a, b, strict=True))
    return bool(a == b)


def test_fallback_snapshot_is_current(fallback: dict[str, Any]) -> None:
    """The committed fallback equals a fresh build from the frozen fixture (1e-12 for floats,
    which may differ in the last digit between operating systems). The market drivers cannot be
    rebuilt here, because their source data may not be stored: see test_factors.py."""
    fresh = build_payload(
        SnapshotProvider(FROZEN),
        SavedRates(),
        saved_history(),
        NoFactors(),
        date(2026, 11, 30),
        "fallback",
        fallback["as_of"],
        FALLBACK_HOLIDAY_DAYS,
        previous=fallback,
    )
    fresh = json.loads(json.dumps({**fresh, "version": fallback["version"]}))
    assert _close(fallback, fresh), (
        "snapshot.fallback.json is stale: rebuild it (see scripts/build_snapshot.py)"
    )


@pytest.mark.parametrize(
    ("mutate", "problem"),
    [
        (lambda p: p.update(schema=99), "schema"),
        (lambda p: p["dataset"]["tickers"].pop(), "dataset tickers"),
        (lambda p: p["dataset"]["prices"]["SAP.DE"].pop(), "lengths"),
        (lambda p: p["monte_carlo"].pop(), "Monte Carlo"),
        (lambda p: p["dataset"].update(risk_free=None), "€STR"),
        (lambda p: p["dataset"]["risk_free"]["rates"].pop(), "€STR"),
        (lambda p: p["holidays"].pop("NYSE"), "holiday"),
        (lambda p: p["dataset"].pop("holding_period"), "results start"),
        (lambda p: p["dataset"]["holding_period"].update(start="2022-02-01"), "results start"),
        (lambda p: p.pop("stress"), "crisis replays"),
        (lambda p: p["stress"]["replays"].pop(), "crisis replays"),
        (lambda p: p.pop("sensitivities"), "sensitivities"),
        (lambda p: p["sensitivities"]["holdings"].pop(), "sensitivities"),
        (lambda p: p["stress"]["replays"][0]["holdings"].pop(), "crisis replays"),
        (lambda p: p["factors"]["holdings"].pop(), "market drivers"),
        (lambda p: p["stress"]["replays"][1].update(benchmark=None), "crisis replays"),
        (lambda p: p["dataset"]["prices"].pop(p["dataset"]["benchmark"]), "benchmark"),
    ],
)
def test_validation_rejects_broken_snapshots(
    fallback: dict[str, Any], mutate: Any, problem: str
) -> None:
    broken = copy.deepcopy(fallback)
    mutate(broken)
    assert any(problem in p for p in validate(broken))


def test_nightly_snapshot_must_be_fresh(fallback: dict[str, Any]) -> None:
    nightly = {**fallback, "kind": "nightly"}
    assert validate(nightly, now=datetime(2026, 12, 3, 21, 15, tzinfo=UTC)) == []
    stale = validate(nightly, now=datetime(2026, 12, 7, 21, 15, tzinfo=UTC))
    assert any("days old" in p for p in stale)
