"""API contract tests, run against the bundled offline snapshot (no network)."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.service import TerminalService, get_service
from engine.data import SnapshotProvider
from engine.data.calendar import EXCHANGES, session_status


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    service = TerminalService(SnapshotProvider(), "snapshot")
    app.dependency_overrides[get_service] = lambda: service
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_health(client: TestClient) -> None:
    assert client.get("/api/health").json()["status"] == "ok"


def test_status_reports_markets(client: TestClient) -> None:
    body = client.get("/api/status").json()
    assert body["data_mode"] == "SNAPSHOT"
    assert {m["code"] for m in body["markets"]} == {"XETRA", "NYSE"}


def test_demo_portfolio(client: TestClient) -> None:
    holdings = client.get("/api/portfolio/demo").json()["holdings"]
    assert len(holdings) == 12
    assert sum(h["weight"] for h in holdings) == pytest.approx(1.0)


def test_parse_csv_ok_and_error(client: TestClient) -> None:
    ok = client.post("/api/portfolio/parse", json={"csv": "ticker,weight\nSAP.DE,1\nAAPL,1"})
    assert ok.status_code == 200 and len(ok.json()["holdings"]) == 2
    bad = client.post("/api/portfolio/parse", json={"csv": "SAP.DE,abc"})
    assert bad.status_code == 422 and "not a number" in bad.json()["detail"]


def test_risk_report_for_demo_portfolio(client: TestClient) -> None:
    holdings = client.get("/api/portfolio/demo").json()["holdings"]
    res = client.post("/api/risk", json={"holdings": holdings, "lookback_years": 3})
    assert res.status_code == 200
    body = res.json()
    assert body["data_source"] == "SNAPSHOT"
    assert body["kpis"]["var_99"] > body["kpis"]["var_95"] > 0
    assert len(body["var_table"]) == 8
    assert len(body["correlation"]["labels"]) == 12
    assert len(body["timeseries"]["dates"]) == body["observations"]


def test_risk_beta_method_default_and_toggle(client: TestClient) -> None:
    holdings = [{"ticker": "SPY", "weight": 0.5}, {"ticker": "SAP.DE", "weight": 0.5}]
    default = client.post("/api/risk", json={"holdings": holdings}).json()
    assert default["settings"]["beta_method"] == "weekly"
    by_method = default["kpis"]["beta_by_method"]
    assert set(by_method) == {"daily", "weekly", "dimson"}
    assert default["kpis"]["beta"] == by_method["weekly"]

    daily = client.post("/api/risk", json={"holdings": holdings, "beta_method": "daily"}).json()
    assert daily["settings"]["beta_method"] == "daily"
    assert daily["kpis"]["beta"] == by_method["daily"]
    spy = {h["ticker"]: h["beta"] for h in daily["holdings"]}["SPY"]
    spy_weekly = {h["ticker"]: h["beta"] for h in default["holdings"]}["SPY"]
    assert spy_weekly > spy  # the closing-time bias pulls the daily US beta down

    bad = client.post("/api/risk", json={"holdings": holdings, "beta_method": "monthly"})
    assert bad.status_code == 422


def test_risk_unknown_benchmark_is_503(client: TestClient) -> None:
    res = client.post(
        "/api/risk", json={"holdings": [{"ticker": "SAP.DE", "weight": 1}], "benchmark": "NOPE"}
    )
    assert res.status_code == 503
    assert "NOPE" in res.json()["detail"]


def test_risk_validation_error(client: TestClient) -> None:
    assert client.post("/api/risk", json={"holdings": []}).status_code == 422


def test_security_view(client: TestClient) -> None:
    res = client.get("/api/security/aapl")
    assert res.status_code == 200
    body = res.json()
    assert body["ticker"] == "AAPL" and body["currency"] == "USD"
    assert body["low_52w"] <= body["last_price"] <= body["high_52w"]
    assert len(body["close"]) == len(body["close_eur"]) == len(body["dates"])
    dimson = client.get("/api/security/aapl?beta_method=dimson").json()
    assert dimson["beta"] != body["beta"]
    assert client.get("/api/security/aapl?beta_method=hourly").status_code == 422


def test_security_bad_ticker(client: TestClient) -> None:
    assert client.get("/api/security/bad!ticker").status_code == 422


def test_session_status_weekday_and_weekend() -> None:
    xetra = EXCHANGES[0]
    assert session_status(datetime(2026, 11, 30, 10, 0, tzinfo=UTC), xetra).is_open
    assert not session_status(datetime(2026, 11, 29, 10, 0, tzinfo=UTC), xetra).is_open
    assert not session_status(datetime(2026, 11, 30, 18, 0, tzinfo=UTC), xetra).is_open
