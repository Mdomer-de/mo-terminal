"""Market drivers: the endpoint, its caching and privacy, and the nightly fallback."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from datetime import date
from typing import Any

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.service import TerminalService, factor_model_out, get_service
from engine.data import SnapshotProvider
from engine.data.portfolio import load_demo_portfolio
from engine.data.rates import SavedRates
from engine.errors import DataUnavailableError
from engine.factors import DRIVERS, measure_drivers, split_by_driver
from engine.scenarios import saved_history
from scripts.build_snapshot import factors_section
from tests.api.test_stress import Flaky, _request
from tests.engine.factor_data import FixedFactors, generated_factors

URL = "/api/factors"
HOLDINGS = [{"ticker": "SAP.DE", "weight": 0.6}, {"ticker": "AAPL", "weight": 0.4}]
FACTORS = FixedFactors(generated_factors())


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    service = TerminalService(SnapshotProvider(), "snapshot", factors=FACTORS)
    app.dependency_overrides[get_service] = lambda: service
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_factors(client: TestClient) -> None:
    res = client.post(URL, json={"holdings": HOLDINGS})
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["drivers"] == list(DRIVERS)
    assert (data["end"], data["weeks"]) == ("2026-10-30", 156)
    assert [(h["ticker"], h["region"]) for h in data["holdings"]] == [
        ("SAP.DE", "europe"),
        ("AAPL", "us"),
    ]
    assert all(len(h[k]) == 8 for h in data["holdings"] for k in ("links", "t_stats", "returns"))
    assert set(data["driver_cov"]) == {"us", "europe"}
    assert [len(row) for row in data["driver_cov"]["us"]] == [2] * 8
    assert len(data["return_cov"]) == len(data["unexplained_cov"]) == 2


def test_no_weekly_factor_returns_are_sent(client: TestClient) -> None:
    """The factor data may not be passed on: no list in the answer is as long as the history."""

    def longest(x: Any) -> int:
        if isinstance(x, dict):
            return max(map(longest, x.values()), default=0)
        return max([len(x), *map(longest, x)]) if isinstance(x, list) else 0

    assert longest(client.post(URL, json={"holdings": HOLDINGS}).json()) == len(DRIVERS)


def test_answers_are_cached_only_when_complete() -> None:
    history = Flaky(saved_history(), broken="SIE.DE")
    service = TerminalService(SnapshotProvider(), "snapshot", history=history, factors=FACTORS)
    request = _request("SAP.DE", "SIE.DE")
    assert [h.ticker for h in service.factor_model(request).holdings] == ["SAP.DE"]
    history.broken = ""
    for _ in range(2):
        assert len(service.factor_model(request).holdings) == 2
    assert history.calls == 2


def test_source_of_the_factor_data_down(client: TestClient) -> None:
    down = FixedFactors(DataUnavailableError("The source of the factor data is not answering."))
    service = TerminalService(SnapshotProvider(), "snapshot", factors=down)
    offline = app.dependency_overrides[get_service]
    app.dependency_overrides[get_service] = lambda: service
    try:
        res = client.post(URL, json={"holdings": HOLDINGS})
    finally:
        app.dependency_overrides[get_service] = offline
    assert res.status_code == 503 and "factor data is not answering" in res.json()["detail"]


def test_unknown_ticker_gives_a_clear_error(client: TestClient) -> None:
    res = client.post(URL, json={"holdings": [{"ticker": "NOPE.DE", "weight": 1}]})
    assert res.status_code == 503 and "None of the holdings" in res.json()["detail"]


def test_caps_holdings(client: TestClient) -> None:
    fifty_one = [{"ticker": f"T{i}", "weight": 1} for i in range(51)]
    assert client.post(URL, json={"holdings": fifty_one}).status_code == 422


def test_portfolios_are_not_logged(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    client.post(URL, json={"holdings": [{"ticker": "PRIVATE.DE", "weight": 0.5}, *HOLDINGS]})
    assert "PRIVATE.DE" not in caplog.text


# --- nightly snapshot -------------------------------------------------------------------------

DEMO = load_demo_portfolio().tickers
END = date(2026, 11, 30)


def _section(factors: FixedFactors, previous: dict[str, Any] | None) -> dict[str, Any] | None:
    return factors_section(DEMO, saved_history(), factors, SavedRates(), END, previous)


def test_section_is_measured_or_kept_from_the_last_snapshot() -> None:
    fresh = _section(FACTORS, None)
    assert fresh is not None and [h["ticker"] for h in fresh["holdings"]] == DEMO
    down = FixedFactors(DataUnavailableError("down"))
    assert _section(down, {"factors": fresh}) == fresh
    assert _section(down, {"factors": None}) is None
    assert _section(down, None) is None
    other = {**fresh, "holdings": fresh["holdings"][1:]}
    assert _section(down, {"factors": other}) is None


def test_section_needs_every_holding() -> None:
    broken = Flaky(saved_history(), broken="SIE.DE")
    assert factors_section(DEMO, broken, FACTORS, SavedRates(), END, None) is None


def test_rounded_answer_still_gives_the_same_split() -> None:
    model = measure_drivers(DEMO, saved_history(), FACTORS, SavedRates(), END)
    out = factor_model_out(model)
    weights = pd.Series({h.ticker: h.weight for h in load_demo_portfolio().holdings})
    split = split_by_driver(model, weights)
    w = weights.to_numpy()
    total = float(w @ pd.DataFrame(out.return_cov).to_numpy() @ w)
    market = sum(
        w[i] * h.links[0] * sum(c * v for c, v in zip(out.driver_cov[h.region][0], w, strict=True))
        for i, h in enumerate(out.holdings)
    )
    assert market / total == pytest.approx(split.risk["market"], rel=1e-7)
