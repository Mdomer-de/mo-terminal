"""Stress testing: what past crises would do to a portfolio (code STRS)."""

from engine.scenarios.crises import CRISES, Crisis
from engine.scenarios.replay import (
    Basis,
    Outcome,
    Replay,
    Replays,
    outcome,
    replay_crises,
    saved_history,
)

__all__ = [
    "CRISES",
    "Basis",
    "Crisis",
    "Outcome",
    "Replay",
    "Replays",
    "outcome",
    "replay_crises",
    "saved_history",
]
