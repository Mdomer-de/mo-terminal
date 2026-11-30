"""CORS: local dev origins allowed; the Render config's Vercel pattern matches real URLs."""

from __future__ import annotations

import re
from pathlib import Path

from fastapi.testclient import TestClient

from api.main import app

RENDER_YAML = Path(__file__).resolve().parents[2] / "render.yaml"


def _preflight(origin: str) -> str | None:
    with TestClient(app) as client:
        res = client.options(
            "/api/health",
            headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
        )
    return res.headers.get("access-control-allow-origin")


def test_localhost_any_port_allowed() -> None:
    assert _preflight("http://localhost:3001") == "http://localhost:3001"


def test_unknown_origin_rejected() -> None:
    assert _preflight("https://evil.example.com") is None


def test_render_vercel_pattern() -> None:
    line = next(
        ln for ln in RENDER_YAML.read_text().splitlines() if "vercel" in ln and "value:" in ln
    )
    pattern = line.split("value:", 1)[1].strip()
    assert re.fullmatch(pattern, "https://mo-terminal.vercel.app")
    assert re.fullmatch(pattern, "https://mo-terminal-git-main-mo.vercel.app")
    assert not re.fullmatch(pattern, "https://mo-terminal.vercel.app.evil.com")
    assert not re.fullmatch(pattern, "https://other-app.vercel.app")
