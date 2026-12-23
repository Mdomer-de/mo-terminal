"""Dataset and Monte Carlo endpoints: the data the browser computes from, and the heavy job."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.schemas import DatasetRequest, HoldingIn, MonteCarloRequest, RiskRequest
from api.service import TerminalService, TtlCache, get_service, request_hash
from engine.data import SnapshotProvider
from engine.data.rates import SavedRates

DEMO = [
    {"ticker": "SAP.DE", "weight": 0.5},
    {"ticker": "AAPL", "weight": 0.3},
    {"ticker": "SPY", "weight": 0.2},
]


@pytest.fixture(scope="module")
def service() -> TerminalService:
    return TerminalService(SnapshotProvider(), "snapshot")


@pytest.fixture(scope="module")
def client(service: TerminalService) -> Iterator[TestClient]:
    app.dependency_overrides[get_service] = lambda: service
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_dataset_payload(client: TestClient) -> None:
    res = client.post("/api/dataset", json={"holdings": DEMO})
    assert res.status_code == 200
    d = res.json()
    assert d["tickers"] == ["SAP.DE", "AAPL", "SPY"]
    assert sum(d["weights"].values()) == pytest.approx(1.0)
    assert d["currencies"] == {"SAP.DE": "EUR", "AAPL": "USD", "SPY": "USD"}
    assert set(d["prices"]) == {"SAP.DE", "AAPL", "SPY", "IWDA.AS"}
    assert all(len(v) == len(d["dates"]) for v in d["prices"].values())
    assert [w["years"] for w in d["windows"]] == [1, 3, 5]
    assert d["windows"][0]["start"] > d["windows"][1]["start"] > d["windows"][2]["start"]
    assert d["windows"][2]["start"] == d["dates"][0]
    assert d["end"] == d["dates"][-1]


def test_dataset_carries_estr_on_every_date(client: TestClient) -> None:
    d = client.post("/api/dataset", json={"holdings": DEMO}).json()
    rf = d["risk_free"]
    assert (rf["name"], rf["series"]) == ("€STR", "EST.B.EU000A2X2A25.WT")
    assert rf["source"] == "saved"  # snapshot mode never calls the ECB
    assert len(rf["rates"]) == len(d["dates"])
    assert rf["last_date"] <= d["end"]


def test_risk_report_uses_estr_unless_a_rate_is_given(client: TestClient) -> None:
    body = {"holdings": DEMO, "lookback_years": 3}
    d = client.post("/api/dataset", json={"holdings": DEMO}).json()
    start = next(w["start"] for w in d["windows"] if w["years"] == 3)
    rates = [r for day, r in zip(d["dates"], d["risk_free"]["rates"], strict=True) if day > start]
    auto = client.post("/api/risk", json=body).json()
    assert auto["settings"]["risk_free_annual"] == pytest.approx(sum(rates) / len(rates))
    zero = client.post("/api/risk", json={**body, "risk_free_annual": 0}).json()
    assert zero["settings"]["risk_free_annual"] == 0
    assert zero["kpis"]["sharpe"] > auto["kpis"]["sharpe"]
    assert client.post("/api/risk", json={**body, "risk_free_annual": 0.21}).status_code == 422


def test_without_any_rate_history_the_ratios_use_zero(tmp_path: Path) -> None:
    service = TerminalService(SnapshotProvider(), "snapshot", SavedRates(tmp_path / "none.csv"))
    holdings = [HoldingIn(ticker="SAP.DE", weight=1)]
    assert service.dataset(DatasetRequest(holdings=holdings)).risk_free is None
    assert service.risk(RiskRequest(holdings=holdings)).settings.risk_free_annual == 0


def test_benchmark_that_is_also_a_holding_appears_once(client: TestClient) -> None:
    holdings = [*DEMO, {"ticker": "IWDA.AS", "weight": 0.1}]
    d = client.post("/api/dataset", json={"holdings": holdings}).json()
    assert list(d["prices"]).count("IWDA.AS") == 1
    assert "IWDA.AS" in d["tickers"]


def test_monte_carlo_matches_the_full_risk_report(client: TestClient) -> None:
    mc = client.post("/api/mc", json={"holdings": DEMO, "lookback_years": 3}).json()
    assert mc["simulations"] == 50_000
    assert mc["distribution"] == "t"
    report = client.post("/api/risk", json={"holdings": DEMO, "lookback_years": 3}).json()
    rows = {r["confidence"]: r for r in report["var_table"] if r["method"].startswith("Monte")}
    for est in mc["estimates"]:
        assert est["var_1d"] == pytest.approx(rows[est["confidence"]]["var_1d"], rel=1e-12)
        assert est["cvar_1d"] == pytest.approx(rows[est["confidence"]]["cvar_1d"], rel=1e-12)


def test_monte_carlo_is_cached_by_inputs(service: TerminalService) -> None:
    holdings = [HoldingIn(ticker=h["ticker"], weight=h["weight"]) for h in DEMO]  # type: ignore[arg-type]
    first = service.monte_carlo(MonteCarloRequest(holdings=holdings, lookback_years=1))
    assert service.monte_carlo(MonteCarloRequest(holdings=holdings, lookback_years=1)) is first
    other = service.monte_carlo(MonteCarloRequest(holdings=holdings, lookback_years=5))
    assert other is not first


def test_dataset_is_shared_between_endpoints(service: TerminalService) -> None:
    holdings = [HoldingIn(ticker=h["ticker"], weight=h["weight"]) for h in DEMO]  # type: ignore[arg-type]
    a = service.dataset(DatasetRequest(holdings=holdings))
    b = service.dataset(DatasetRequest(holdings=holdings))
    assert a.prices == b.prices
    assert service._dataset(holdings, "IWDA.AS") is service._dataset(holdings, "iwda.as")


@pytest.mark.parametrize("years", [0, 2, 4, 6])
def test_only_1_3_5_year_lookbacks(client: TestClient, years: int) -> None:
    res = client.post("/api/mc", json={"holdings": DEMO, "lookback_years": years})
    assert res.status_code == 422


def test_input_caps_apply(client: TestClient) -> None:
    fifty_one = [{"ticker": f"T{i}", "weight": 1} for i in range(51)]
    assert client.post("/api/dataset", json={"holdings": fifty_one}).status_code == 422
    assert client.post("/api/mc", json={"holdings": fifty_one}).status_code == 422
    assert client.post("/api/dataset", json={"holdings": []}).status_code == 422


def test_unknown_tickers_only_is_503(client: TestClient) -> None:
    res = client.post("/api/dataset", json={"holdings": [{"ticker": "NOPE.XX", "weight": 1}]})
    assert res.status_code == 503


def test_portfolios_are_not_logged(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    private = [{"ticker": "PRIVATE.DE", "weight": 0.5}, *DEMO[:1]]
    client.post("/api/dataset", json={"holdings": private})
    client.post("/api/mc", json={"holdings": private})
    assert "PRIVATE.DE" not in caplog.text


def test_ttl_cache_expires_and_evicts() -> None:
    calls: list[int] = []
    cache: TtlCache[str, int] = TtlCache(ttl=0.0, size=2)

    def compute(n: int) -> int:
        calls.append(n)
        return n

    cache.get_or_compute("a", lambda: compute(1))
    cache.get_or_compute("a", lambda: compute(2))  # ttl 0: always recomputed
    assert calls == [1, 2]

    lru: TtlCache[str, int] = TtlCache(ttl=60.0, size=2)
    for key in ("a", "b", "a", "c"):  # "b" is least recently used when "c" arrives
        lru.get_or_compute(key, lambda k=key: compute(ord(k)))  # type: ignore[misc]
    calls.clear()
    lru.get_or_compute("a", lambda: compute(0))
    lru.get_or_compute("b", lambda: compute(0))
    assert calls == [0]  # "a" was cached, "b" had been evicted


def test_request_hash_is_order_independent() -> None:
    assert request_hash({"a": 1, "b": [1, 2]}) == request_hash({"b": [1, 2], "a": 1})
    assert request_hash({"a": 1}) != request_hash({"a": 2})
