"""Crisis replay endpoint: contents, estimates, caching, input caps and privacy."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from datetime import date

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.schemas import DatasetRequest, HoldingIn
from api.service import TerminalService, TtlCache, get_service
from engine.data import SnapshotProvider
from engine.data.providers import PriceFetch, PriceProvider
from engine.scenarios import saved_history

HOLDINGS = [{"ticker": "SAP.DE", "weight": 0.6}, {"ticker": "EXS1.DE", "weight": 0.4}]


class Flaky:
    """Fails to download one ticker until told otherwise, and counts the requests."""

    def __init__(self, inner: PriceProvider, broken: str) -> None:
        self.inner, self.broken, self.calls = inner, broken, 0

    def fetch(self, tickers: list[str], start: date, end: date) -> PriceFetch:
        self.calls += 1
        got = self.inner.fetch([t for t in tickers if t != self.broken], start, end)
        missing = {t: "download failed (Timeout)" for t in tickers if t == self.broken}
        return PriceFetch(got.prices, got.sources, {**got.errors, **missing})


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    service = TerminalService(SnapshotProvider(), "snapshot")
    app.dependency_overrides[get_service] = lambda: service
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_replays(client: TestClient) -> None:
    res = client.post("/api/stress/replays", json={"holdings": HOLDINGS})
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["benchmark"] == "IWDA.AS"
    assert [r["id"] for r in data["replays"]] == ["gfc-2008", "covid-2020", "rates-2022"]
    gfc, covid, _ = data["replays"]
    assert (gfc["dates"][0], gfc["dates"][-1]) == ("2007-10-09", "2009-03-09")
    assert [h["ticker"] for h in gfc["holdings"]] == ["SAP.DE", "EXS1.DE"]
    for replay in data["replays"]:
        for path in [*replay["holdings"], replay["benchmark"]]:
            assert len(path["growth"]) == len(replay["dates"])
            assert path["growth"][0] == 1.0
    sap, dax = gfc["holdings"]
    assert (sap["kind"], sap["stand_in"], sap["beta"]) == ("actual", None, None)
    assert (dax["kind"], dax["stand_in"], dax["beta"]) == ("estimated", "German share index", 1.0)
    assert covid["holdings"][1]["kind"] == "actual"
    assert any(i["ticker"] == "EXS1.DE" and i["severity"] == "info" for i in gfc["issues"])


def _request(*tickers: str) -> DatasetRequest:
    return DatasetRequest(holdings=[HoldingIn(ticker=t, weight=1.0) for t in tickers])


def test_complete_replays_are_cached_whatever_the_weights() -> None:
    history = Flaky(saved_history(), broken="")
    service = TerminalService(SnapshotProvider(), "snapshot", history=history)
    service.stress_replays(_request("SAP.DE", "SIE.DE"))
    changed = _request("SAP.DE", "SIE.DE")
    changed.holdings[0].weight = 9.0
    service.stress_replays(changed)
    assert history.calls == 1


def test_failed_download_is_reported_and_tried_again() -> None:
    history = Flaky(saved_history(), broken="SIE.DE")
    service = TerminalService(SnapshotProvider(), "snapshot", history=history)
    first = service.stress_replays(_request("SAP.DE", "SIE.DE"))
    assert [h.ticker for h in first.replays[1].holdings] == ["SAP.DE"]
    assert any(i.severity == "error" and i.ticker == "SIE.DE" for i in first.replays[1].issues)
    history.broken = ""
    second = service.stress_replays(_request("SAP.DE", "SIE.DE"))
    assert [h.ticker for h in second.replays[1].holdings] == ["SAP.DE", "SIE.DE"]
    assert history.calls == 2


def test_cache_can_refuse_a_value() -> None:
    cache: TtlCache[str, int] = TtlCache()
    assert cache.get_or_compute("k", lambda: 1, keep=lambda v: v > 1) == 1
    assert cache.get_or_compute("k", lambda: 2, keep=lambda v: v > 1) == 2
    assert cache.get_or_compute("k", lambda: 3) == 2


def test_unknown_ticker_gives_a_clear_error(client: TestClient) -> None:
    body = {"holdings": [{"ticker": "NOPE.DE", "weight": 1}]}
    res = client.post("/api/stress/replays", json=body)
    assert res.status_code == 503
    assert "prices for a replay" in res.json()["detail"]


def test_caps_holdings(client: TestClient) -> None:
    fifty_one = [{"ticker": f"T{i}", "weight": 1} for i in range(51)]
    assert client.post("/api/stress/replays", json={"holdings": fifty_one}).status_code == 422


def test_portfolios_are_not_logged(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    private = [{"ticker": "PRIVATE.DE", "weight": 0.5}, *HOLDINGS]
    client.post("/api/stress/replays", json={"holdings": private})
    assert "PRIVATE.DE" not in caplog.text
