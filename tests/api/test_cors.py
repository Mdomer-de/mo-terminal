"""CORS: browsers may call the API only from the production web app (plus localhost when the
development flag is set)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api import security
from api.main import app

PRODUCTION = "https://mo-terminal.vercel.app"


def _preflight(origin: str) -> str | None:
    with TestClient(app) as client:
        res = client.options(
            "/api/status",
            headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
        )
    return res.headers.get("access-control-allow-origin")


def test_production_origin_allowed() -> None:
    assert _preflight(PRODUCTION) == PRODUCTION


@pytest.mark.parametrize(
    "origin",
    [
        "https://mo-terminal-git-main-mo.vercel.app",  # preview deployments
        "https://mo-terminal.vercel.app.evil.com",
        "http://mo-terminal.vercel.app",  # plain http
        "https://evil.example.com",
        "http://localhost:3000",  # localhost only with the development flag
    ],
)
def test_other_origins_rejected(origin: str) -> None:
    assert _preflight(origin) is None


def test_actual_response_carries_only_the_production_origin() -> None:
    with TestClient(app) as client:
        ok = client.get("/api/health", headers={"Origin": PRODUCTION})
        bad = client.get("/api/health", headers={"Origin": "https://evil.example.com"})
    assert ok.headers.get("access-control-allow-origin") == PRODUCTION
    assert "access-control-allow-origin" not in bad.headers


def test_origin_configuration(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MO_CORS_ORIGINS", raising=False)
    monkeypatch.delenv("MO_CORS_ALLOW_LOCALHOST", raising=False)
    assert security.cors_origins() == [PRODUCTION]  # secure default
    assert security.cors_origin_regex() is None

    monkeypatch.setenv("MO_CORS_ORIGINS", f"{PRODUCTION}/, https://staging.example.org")
    assert security.cors_origins() == [PRODUCTION, "https://staging.example.org"]

    monkeypatch.setenv("MO_CORS_ALLOW_LOCALHOST", "1")
    regex = security.cors_origin_regex()
    assert regex is not None
    assert re.fullmatch(regex, "http://localhost:3001")
    assert re.fullmatch(regex, "http://127.0.0.1:8000")
    assert not re.fullmatch(regex, "http://localhost.evil.com")


def test_render_blueprint_locks_cors_to_production() -> None:
    render = (Path(__file__).resolve().parents[2] / "render.yaml").read_text(encoding="utf-8")
    assert f"value: {PRODUCTION}\n" in render
    assert "MO_CORS_ORIGIN_REGEX" not in render
