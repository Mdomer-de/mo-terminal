"""Every release bumps one version number in three places; they must agree."""

from __future__ import annotations

import json
import tomllib
from pathlib import Path

from engine import __version__

ROOT = Path(__file__).resolve().parents[2]


def test_engine_pyproject_and_web_versions_agree() -> None:
    pyproject = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    package = json.loads((ROOT / "web" / "package.json").read_text(encoding="utf-8"))
    assert __version__ == pyproject["project"]["version"] == package["version"]
