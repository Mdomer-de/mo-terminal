"""Rate limiting, request-size limits, holding caps and CSV privacy."""

from __future__ import annotations

import logging
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request

from api.main import app
from api.security import MAX_BODY_BYTES, client_key
from api.service import TerminalService, get_service
from engine.data import SnapshotProvider


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    service = TerminalService(SnapshotProvider(), "snapshot")
    app.dependency_overrides[get_service] = lambda: service
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def csv_of(n: int) -> str:
    return "ticker,weight\n" + "\n".join(f"T{i},1" for i in range(n))


# --- Rate limiting ------------------------------------------------------------------------


def test_thirty_requests_per_minute_then_429(client: TestClient) -> None:
    for _ in range(30):
        assert client.get("/api/portfolio/demo").status_code == 200
    blocked = client.get("/api/portfolio/demo")
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == "60"
    assert "Too many requests" in blocked.json()["detail"]
    # The limit is per client across all endpoints, not per endpoint
    assert client.get("/api/status").status_code == 429


def test_limit_is_per_visitor_ip(client: TestClient) -> None:
    for _ in range(30):
        client.get("/api/portfolio/demo", headers={"CF-Connecting-IP": "198.51.100.1"})
    assert (
        client.get("/api/portfolio/demo", headers={"CF-Connecting-IP": "198.51.100.1"}).status_code
        == 429
    )
    other = client.get("/api/portfolio/demo", headers={"CF-Connecting-IP": "198.51.100.2"})
    assert other.status_code == 200


def test_health_check_is_never_rate_limited(client: TestClient) -> None:
    for _ in range(40):
        assert client.get("/api/health").status_code == 200


def test_rate_limited_response_is_readable_by_the_web_app(client: TestClient) -> None:
    origin = {"Origin": "https://mo-terminal.vercel.app"}
    for _ in range(30):
        client.get("/api/status", headers=origin)
    blocked = client.get("/api/status", headers=origin)
    assert blocked.status_code == 429
    assert blocked.headers["access-control-allow-origin"] == "https://mo-terminal.vercel.app"


def test_client_key_prefers_edge_header(monkeypatch: pytest.MonkeyPatch) -> None:
    def request(headers: dict[str, str]) -> Request:
        raw = [(k.lower().encode(), v.encode()) for k, v in headers.items()]
        return Request({"type": "http", "headers": raw, "client": ("10.0.0.9", 1234)})

    assert client_key(request({"CF-Connecting-IP": "203.0.113.7"})) == "203.0.113.7"
    assert client_key(request({})) == "10.0.0.9"  # no edge header: socket peer
    monkeypatch.setenv("MO_CLIENT_IP_HEADER", "")
    assert client_key(request({"CF-Connecting-IP": "203.0.113.7"})) == "10.0.0.9"


# --- Size and count limits ----------------------------------------------------------------


def test_csv_over_100_kb_is_rejected(client: TestClient) -> None:
    big = "ticker,weight\n" + "A,1\n" * 26_000  # ~104 KB
    res = client.post("/api/portfolio/parse", json={"csv": big})
    assert res.status_code == 422
    assert "maximum is 100 KB" in res.json()["detail"][0]["msg"]
    ok = client.post("/api/portfolio/parse", json={"csv": "ticker,weight\nSAP.DE,1\nSIE.DE,1\n"})
    assert ok.status_code == 200


def test_oversized_body_is_refused_before_parsing(client: TestClient) -> None:
    payload = b'{"csv": "' + b"A" * (MAX_BODY_BYTES + 1) + b'"}'
    res = client.post(
        "/api/portfolio/parse", content=payload, headers={"Content-Type": "application/json"}
    )
    assert res.status_code == 413
    assert "too large" in res.json()["detail"]


def test_streamed_body_without_length_is_also_capped(client: TestClient) -> None:
    def chunks() -> Iterator[bytes]:
        yield b'{"csv": "'
        for _ in range(MAX_BODY_BYTES // 8192 + 2):
            yield b"A" * 8192
        yield b'"}'

    res = client.post(
        "/api/portfolio/parse", content=chunks(), headers={"Content-Type": "application/json"}
    )
    assert res.status_code == 413


def test_invalid_content_length_is_refused(client: TestClient) -> None:
    res = client.post("/api/risk", content=b"{}", headers={"Content-Length": "abc"})
    assert res.status_code in (400, 413)


def test_max_50_holdings(client: TestClient) -> None:
    fifty_one = [{"ticker": f"T{i}", "weight": 1} for i in range(51)]
    assert client.post("/api/risk", json={"holdings": fifty_one}).status_code == 422
    res = client.post("/api/portfolio/parse", json={"csv": csv_of(51)})
    assert res.status_code == 422
    assert res.json()["detail"] == "Portfolio has 51 holdings; the maximum is 50."
    assert client.post("/api/portfolio/parse", json={"csv": csv_of(50)}).status_code == 200


# --- CSV privacy --------------------------------------------------------------------------


def test_errors_never_echo_the_whole_upload(client: TestClient) -> None:
    long_cell = "9" * 5_000 + "x"
    res = client.post("/api/portfolio/parse", json={"csv": f"ticker,weight\nSAP.DE,{long_cell}"})
    assert res.status_code == 422
    detail = res.json()["detail"]
    assert len(detail) < 80 and detail.endswith("is not a number.")


def test_uploaded_csv_is_not_logged(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    marker = "PRIVATE.DE"
    caplog.set_level(logging.DEBUG)
    client.post("/api/portfolio/parse", json={"csv": f"ticker,weight\n{marker},1\n"})
    client.post("/api/portfolio/parse", json={"csv": f"ticker,weight\n{marker},abc\n"})
    assert marker not in caplog.text
