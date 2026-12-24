"""Factor data: reading the files, weekly returns, downloads and caching. All numbers made up."""

from __future__ import annotations

import io
import urllib.request
import zipfile
from collections.abc import Callable
from typing import Any

import pandas as pd
import pytest

from engine.data import factors as factors_mod
from engine.data.factors import (
    ATTEMPTS,
    CachedFactors,
    FactorHistory,
    FrenchFactors,
    NoFactors,
    parse_factor_csv,
)
from engine.errors import DataUnavailableError
from tests.engine.factor_data import FixedFactors, generated_factors

FIVE = """This file was made up for a test.
Missing data are indicated by -99.99.

,Mkt-RF,SMB,HML,RMW,CMA,RF
20260105,    1.00,    0.10,   -0.20,    0.30,   -0.40,    0.02
20260106,   -2.00,    0.00,    0.50,    0.00,    0.10,    0.02
20260107,  -99.99,    0.00,    0.50,    0.00,    0.10,    0.02

Copyright of nobody
"""
MOMENTUM = ",WML\n20260105    ,0.70\n20260106    ,-0.10\n20260107    ,0.20\n"


def _zip(text: str, name: str = "x.csv") -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(name, text)
    return out.getvalue()


# --- reading ----------------------------------------------------------------------------------


def test_file_becomes_decimals_without_notes_or_missing_days() -> None:
    t = parse_factor_csv(FIVE)
    assert [d.date().isoformat() for d in t.index] == ["2026-01-05", "2026-01-06"]
    assert t.loc["2026-01-05"].to_dict() == pytest.approx(
        {
            "market": 0.01,
            "size": 0.001,
            "value": -0.002,
            "profitability": 0.003,
            "investment": -0.004,
            "bills": 0.0002,
        }
    )
    assert parse_factor_csv(MOMENTUM)["momentum"].tolist() == pytest.approx([0.007, -0.001, 0.002])


@pytest.mark.parametrize(
    "text", ["<html>moved</html>", ",A,B\n20260105,1,2\n", ",Mkt-RF,SMB\nno days here\n"]
)
def test_unusable_files_are_rejected(text: str) -> None:
    with pytest.raises(DataUnavailableError):
        parse_factor_csv(text)


def _days(values: list[float], start: str) -> FactorHistory:
    index = pd.bdate_range(start, periods=len(values))
    zero = pd.DataFrame(0.0, index=index, columns=[*factors_mod.STYLES, "bills"])
    return FactorHistory({"us": zero.assign(market=values, bills=0.001)})


def test_weekly_market_compounds_and_includes_bills() -> None:
    week = _days([0.01, 0.02, -0.01, 0.0, 0.03], "2026-01-05").weekly("us")  # Monday to Friday
    assert week.index.tolist() == [pd.Timestamp("2026-01-09")]
    assert week["market"].iloc[0] == pytest.approx(1.011 * 1.021 * 0.991 * 1.001 * 1.031 - 1)
    assert week["size"].iloc[0] == 0.0


def test_unfinished_last_week_is_left_out() -> None:
    weeks = _days([0.01] * 7, "2026-01-05").weekly("us")  # ends on Tuesday of the second week
    assert weeks.index.tolist() == [pd.Timestamp("2026-01-09")]


# --- downloading ------------------------------------------------------------------------------


class Answer(io.BytesIO):
    def __enter__(self) -> Answer:
        return self


def _serve(monkeypatch: pytest.MonkeyPatch, reply: Callable[[str], bytes]) -> list[str]:
    asked: list[str] = []

    def urlopen(url: str, timeout: float) -> Answer:
        asked.append(url)
        return Answer(reply(url))

    monkeypatch.setattr(urllib.request, "urlopen", urlopen)
    return asked


def test_download_joins_the_files_of_every_region(monkeypatch: pytest.MonkeyPatch) -> None:
    asked = _serve(monkeypatch, lambda url: _zip(MOMENTUM if "Mom" in url else FIVE))
    history = FrenchFactors().history()
    assert len(asked) == 6 and all(u.startswith("https://") for u in asked)
    assert set(history.daily) == {"us", "europe", "world"}
    table = history.daily["europe"]
    assert set(table.columns) == {*factors_mod.STYLES, "market", "bills"} and len(table) == 2


def test_download_gives_up_after_a_few_attempts(monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(url: str) -> bytes:
        raise TimeoutError

    asked = _serve(monkeypatch, fail)
    with pytest.raises(DataUnavailableError, match="did not answer"):
        FrenchFactors().history()
    assert len(asked) == ATTEMPTS


def test_broken_or_oversized_files_are_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    _serve(monkeypatch, lambda url: b"<html>not a zip</html>")
    with pytest.raises(DataUnavailableError, match="opened"):
        FrenchFactors().history()
    monkeypatch.setattr(factors_mod, "MAX_FILE_BYTES", 1000)
    _serve(monkeypatch, lambda url: _zip("0" * 2000))
    with pytest.raises(DataUnavailableError, match="larger"):
        FrenchFactors().history()


# --- caching ----------------------------------------------------------------------------------


def _now(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    clock = [1000.0]
    monkeypatch.setattr(factors_mod.time, "monotonic", lambda: clock[0])
    return clock


def test_factors_are_kept_for_a_day_then_refreshed_behind_the_scenes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clock, jobs = _now(monkeypatch), []
    old, new = generated_factors(seed=1), generated_factors(seed=2)
    live = FixedFactors(old)
    cached = CachedFactors(live, run=jobs.append)
    assert cached.history() is old and cached.history() is old
    assert live.calls == 1
    clock[0] += factors_mod.CACHE_SECONDS + 1
    live.result = new
    assert cached.history() is old  # nobody waits
    assert cached.history() is old and len(jobs) == 1  # and only one refresh is started
    jobs[0]()
    assert cached.history() is new


def test_failure_is_not_repeated_at_once_and_old_factors_survive(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clock = _now(monkeypatch)
    live: Any = FixedFactors(DataUnavailableError("down"))
    cached = CachedFactors(live, run=lambda job: job())
    for _ in range(3):
        with pytest.raises(DataUnavailableError, match="not answering"):
            cached.history()
    assert live.calls == 1
    clock[0] += factors_mod.RETRY_SECONDS + 1
    live.result = good = generated_factors()
    assert cached.history() is good
    clock[0] += factors_mod.CACHE_SECONDS + 1
    live.result = DataUnavailableError("down again")
    assert cached.history() is good and cached.history() is good


def test_warm_up_downloads_once(monkeypatch: pytest.MonkeyPatch) -> None:
    _now(monkeypatch)
    jobs: list[Callable[[], None]] = []
    live = FixedFactors(generated_factors())
    cached = CachedFactors(live, run=jobs.append)
    cached.warm_up()
    assert live.calls == 0
    jobs[0]()
    cached.history()
    assert live.calls == 1


def test_offline_mode_says_so() -> None:
    with pytest.raises(DataUnavailableError, match="offline"):
        NoFactors().history()
