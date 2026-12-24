"""€STR risk-free rate: parsing, saved history, alignment, averaging and fallbacks."""

from __future__ import annotations

import io
import threading
import urllib.request
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from engine.data import rates as rates_mod
from engine.data.rates import (
    ATTEMPTS,
    BackgroundRates,
    EcbRates,
    FallbackRates,
    RateHistory,
    SavedRates,
    parse_ecb_csv,
    risk_free_on,
)
from engine.errors import DataUnavailableError
from engine.risk import RiskSettings, build_risk_report
from tests.engine.regression import frozen_dataset, frozen_risk_free

ECB_CSV = """KEY,FREQ,TIME_PERIOD,OBS_VALUE
EST.B.EU000A2X2A25.WT,B,2026-01-05,2.000
EST.B.EU000A2X2A25.WT,B,2026-01-02,1.900
EST.B.EU000A2X2A25.WT,B,2026-01-06,
EST.B.EU000A2X2A25.WT,B,2026-01-07,2.200
"""


class Fixed:
    """A provider that returns a fixed history, or raises."""

    def __init__(self, result: RateHistory | Exception) -> None:
        self.result, self.calls = result, 0

    def history(self) -> RateHistory:
        self.calls += 1
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def _history(source: Any = "ecb") -> RateHistory:
    return RateHistory(parse_ecb_csv(ECB_CSV), source)


# --- Reading rates -----------------------------------------------------------------------


def test_ecb_csv_becomes_sorted_decimals_without_gaps() -> None:
    s = parse_ecb_csv(ECB_CSV)
    assert [d.date().isoformat() for d in s.index] == ["2026-01-02", "2026-01-05", "2026-01-07"]
    assert s.tolist() == pytest.approx([0.019, 0.02, 0.022])


@pytest.mark.parametrize("text", ["<html>maintenance</html>", "TIME_PERIOD,OBS_VALUE\n"])
def test_unusable_ecb_answers_are_rejected(text: str) -> None:
    with pytest.raises(DataUnavailableError):
        parse_ecb_csv(text)


def test_saved_history_matches_published_ecb_values() -> None:
    s = SavedRates().history().rates
    assert s.index[0] == pd.Timestamp("2019-10-01")  # first €STR ever published: -0.549%
    assert s.iloc[0] == pytest.approx(-0.00549)
    assert s.loc["2021-11-25"] == pytest.approx(-0.00573)
    assert s.between(-0.01, 0.05).all()
    assert s.index.to_series().diff().dt.days.max() <= 6  # Easter: the longest TARGET closure


def test_missing_saved_file_is_reported(tmp_path: Path) -> None:
    with pytest.raises(DataUnavailableError):
        SavedRates(tmp_path / "none.csv").history()


# --- Aligning and averaging --------------------------------------------------------------


def test_alignment_carries_the_last_published_rate() -> None:
    dates = pd.DatetimeIndex(["2026-01-02", "2026-01-03", "2026-01-05", "2026-01-06", "2026-01-08"])
    rf = risk_free_on(dates, Fixed(_history()))
    assert rf is not None
    assert rf.rates.tolist() == pytest.approx([0.019, 0.019, 0.02, 0.02, 0.022])
    assert rf.last_date == pd.Timestamp("2026-01-07")
    # Return dates only: the first price date (2 January) has no return, so its rate is left out.
    assert rf.average(dates[0], dates[-1]) == pytest.approx((0.019 + 0.02 + 0.02 + 0.022) / 4)
    with pytest.raises(DataUnavailableError):
        rf.average(dates[-1], dates[-1])


def test_no_future_rate_is_used() -> None:
    rf = risk_free_on(pd.DatetimeIndex(["2026-01-02", "2026-01-05"]), Fixed(_history()))
    assert rf is not None and rf.last_date == pd.Timestamp("2026-01-05")


def test_no_rate_when_history_does_not_cover_the_dates() -> None:
    early = pd.DatetimeIndex(["2025-12-30", "2026-01-05"])
    assert risk_free_on(early, Fixed(_history())) is None
    assert risk_free_on(early, Fixed(DataUnavailableError("no file"))) is None


# --- Effect on Sharpe and Sortino --------------------------------------------------------


@pytest.mark.parametrize(
    ("years", "rate", "sharpe", "sortino"),
    [
        (1, 0.0210183, 0.8185, 1.2434),  # at 0%: 0.9647 and 1.4766
        (3, 0.0269932, 1.3008, 1.8862),  # at 0%: 1.4917 and 2.1806
        (5, 0.0218282, 0.9998, 1.4925),  # at 0%: 1.1357 and 1.7062
    ],
)
def test_headline_ratios_with_estr(years: int, rate: float, sharpe: float, sortino: float) -> None:
    """The v0.2.6 change, with real trading days since v0.4.4. The 0% values stay locked in
    test_regression_v01.py; nothing else in the report depends on the rate."""
    md = frozen_dataset().lookback(years)
    average = frozen_risk_free().average(md.prices.index[0], md.returns.index[-1])
    zero = build_risk_report(md, RiskSettings()).kpis
    k = build_risk_report(md, RiskSettings(risk_free_annual=average)).kpis
    assert average == pytest.approx(rate, abs=5e-7)
    assert k.sharpe == pytest.approx(sharpe, abs=5e-5)
    assert k.sortino == pytest.approx(sortino, abs=5e-5)
    # A constant rate shifts the mean, not the volatility: Sharpe falls by exactly rate / vol.
    assert k.sharpe == pytest.approx(zero.sharpe - average / zero.annualized_volatility, rel=1e-12)


# --- Downloads and fallbacks -------------------------------------------------------------


def _fake_ecb(monkeypatch: pytest.MonkeyPatch, answers: list[str | Exception]) -> list[float]:
    timeouts: list[float] = []

    def urlopen(_url: str, timeout: float) -> io.BytesIO:
        timeouts.append(timeout)
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return io.BytesIO(answer.encode("utf-8"))

    monkeypatch.setattr(urllib.request, "urlopen", urlopen)
    return timeouts


def test_a_hanging_ecb_request_is_retried(monkeypatch: pytest.MonkeyPatch) -> None:
    timeouts = _fake_ecb(monkeypatch, [TimeoutError("hung"), ECB_CSV])
    h = EcbRates().history()
    assert h.source == "ecb" and h.rates.size == 3
    assert timeouts == [rates_mod.TIMEOUT_SECONDS] * 2


def test_the_ecb_client_gives_up_after_its_attempts(monkeypatch: pytest.MonkeyPatch) -> None:
    timeouts = _fake_ecb(monkeypatch, [TimeoutError("hung")] * ATTEMPTS)
    with pytest.raises(DataUnavailableError):
        EcbRates().history()
    assert len(timeouts) == ATTEMPTS


def test_nightly_job_settles_for_the_saved_copy() -> None:
    saved = Fixed(_history("saved"))
    assert FallbackRates(Fixed(_history()), saved).history().source == "ecb"
    assert saved.calls == 0
    assert FallbackRates(Fixed(OSError("down")), saved).history().source == "saved"


def test_requests_never_wait_for_the_ecb(monkeypatch: pytest.MonkeyPatch) -> None:
    clock = [1000.0]
    monkeypatch.setattr(rates_mod.time, "monotonic", lambda: clock[0])
    jobs: list[Callable[[], None]] = []
    live, saved = Fixed(OSError("down")), Fixed(_history("saved"))
    rates = BackgroundRates(live, saved, run=jobs.append)

    assert rates.history().source == "saved"  # answers at once; the download is only queued
    assert live.calls == 0 and len(jobs) == 1
    rates.history()
    assert len(jobs) == 1  # one download at a time

    jobs.pop()()  # it fails: keep the saved copy and wait before trying again
    assert rates.history().source == "saved" and not jobs
    clock[0] += rates_mod.RETRY_SECONDS
    rates.history()
    live.result = _history()
    jobs.pop()()  # this one succeeds
    assert rates.history().source == "ecb" and not jobs

    clock[0] += rates_mod.CACHE_SECONDS - 1
    assert rates.history().source == "ecb" and not jobs  # fresh for a day
    clock[0] += 1
    live.result = OSError("down again")
    rates.history()
    jobs.pop()()
    assert rates.history().source == "ecb"  # yesterday's live rates beat the saved copy


def test_background_refresh_runs_in_its_own_thread() -> None:
    names: list[str] = []
    finished = threading.Event()

    def job() -> None:
        names.append(threading.current_thread().name)
        finished.set()

    rates_mod._in_background(job)
    assert finished.wait(timeout=5)
    assert names == ["estr-refresh"]
