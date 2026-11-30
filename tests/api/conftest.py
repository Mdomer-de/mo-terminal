from __future__ import annotations

from collections.abc import Iterator

import pytest

from api.security import limiter


@pytest.fixture(autouse=True)
def fresh_rate_limits() -> Iterator[None]:
    """Each test starts with an empty rate-limit window (the limiter is in-memory and global)."""
    limiter.reset()
    yield
    limiter.reset()
