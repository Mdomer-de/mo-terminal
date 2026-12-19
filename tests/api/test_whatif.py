"""What-if endpoint: the savings-plan simulator, its input caps, caching and privacy."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.schemas import HoldingIn, WhatIfRequest
from api.service import TerminalService, get_service
from engine.data import SnapshotProvider

HOLDINGS = [{"ticker": "SAP.DE", "weight": 0.6}, {"ticker": "AAPL", "weight": 0.4}]
TODAY = date.today()
TWO_YEARS_AGO = (TODAY - timedelta(days=730)).isoformat()


@pytest.fixture(scope="module")
def service() -> TerminalService:
    return TerminalService(SnapshotProvider(), "snapshot")


@pytest.fixture(scope="module")
def client(service: TerminalService) -> Iterator[TestClient]:
    app.dependency_overrides[get_service] = lambda: service
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_what_if_with_savings_plan(client: TestClient) -> None:
    body = {
        "holdings": HOLDINGS,
        "start": TWO_YEARS_AGO,
        "lump_sum_eur": 10_000,
        "monthly_eur": 500,
    }
    res = client.post("/api/whatif", json=body)
    assert res.status_code == 200, res.text
    data = res.json()
    n = len(data["dates"])
    assert n > 400
    assert len(data["contributed"]) == len(data["portfolio"]["values"]) == n
    assert len(data["benchmark_outcome"]["values"]) == n
    assert data["benchmark"] == "IWDA.AS"
    assert data["contributed_eur"] == pytest.approx(10_000 + 500 * data["instalments"])
    assert 23 <= data["instalments"] <= 25
    assert data["contributed"][-1] == pytest.approx(data["contributed_eur"])
    profit = sum(c["profit_eur"] for c in data["contributions"])
    assert profit == pytest.approx(data["portfolio"]["profit_eur"], rel=1e-9)
    assert data["portfolio"]["max_drawdown"] <= 0
    assert [c["ticker"] for c in data["contributions"]] == ["SAP.DE", "AAPL"]


def test_start_before_the_data_is_reported(client: TestClient) -> None:
    # The snapshot holds five years; a nine-year plan starts at the first common price.
    start = (TODAY - timedelta(days=9 * 365)).isoformat()
    res = client.post("/api/whatif", json={"holdings": HOLDINGS, "start": start})
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["start"] > start
    assert any("the plan starts there" in i["message"] for i in data["issues"])


def test_what_if_is_cached_by_inputs(service: TerminalService) -> None:
    req = WhatIfRequest(
        holdings=[HoldingIn(ticker="SAP.DE", weight=1.0)],
        start=date.fromisoformat(TWO_YEARS_AGO),
        lump_sum_eur=1000,
    )
    assert service.whatif(req) is service.whatif(req)


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"lump_sum_eur": 0, "monthly_eur": 0}, "lump sum, a monthly amount"),
        ({"lump_sum_eur": -1}, "greater than or equal"),
        ({"monthly_eur": -5}, "greater than or equal"),
        ({"end": (TODAY + timedelta(days=3)).isoformat()}, "future"),
        ({"start": TODAY.isoformat()}, "before the end date"),
        ({"start": (TODAY - timedelta(days=11 * 365)).isoformat()}, "at most 10 years"),
    ],
)
def test_what_if_validation(client: TestClient, change: dict[str, object], message: str) -> None:
    body = {"holdings": HOLDINGS, "start": TWO_YEARS_AGO, **change}
    res = client.post("/api/whatif", json=body)
    assert res.status_code == 422
    assert message in res.text


def test_what_if_caps_holdings(client: TestClient) -> None:
    fifty_one = [{"ticker": f"T{i}", "weight": 1} for i in range(51)]
    res = client.post("/api/whatif", json={"holdings": fifty_one, "start": TWO_YEARS_AGO})
    assert res.status_code == 422


def test_dataset_carries_security_metadata(client: TestClient) -> None:
    holdings = [*HOLDINGS, {"ticker": "BAS.DE", "weight": 0.1}]
    res = client.post("/api/dataset", json={"holdings": holdings})
    sec = res.json()["securities"]
    assert sec["SAP.DE"] == {
        "name": "SAP",
        "sector": "Information Technology",
        "country": "Germany",
        "asset_class": "Equity",
    }
    assert set(sec) == {"SAP.DE", "AAPL", "BAS.DE"}


def test_what_if_portfolios_are_not_logged(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    private = [{"ticker": "PRIVATE.DE", "weight": 0.5}, *HOLDINGS]
    client.post("/api/whatif", json={"holdings": private, "start": TWO_YEARS_AGO})
    assert "PRIVATE.DE" not in caplog.text
