"""Stress testing: what past crises and custom shocks would do to a portfolio (code STRS)."""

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
from engine.scenarios.sensitivities import Sensitivities, crisis_moves, measure_sensitivities
from engine.scenarios.shock import (
    FACTORS,
    Factor,
    Sensitivity,
    Shock,
    ShockOutcome,
    apply_shock,
    shock_portfolio,
)

__all__ = [
    "CRISES",
    "FACTORS",
    "Basis",
    "Crisis",
    "Factor",
    "Outcome",
    "Replay",
    "Replays",
    "Sensitivities",
    "Sensitivity",
    "Shock",
    "ShockOutcome",
    "apply_shock",
    "crisis_moves",
    "measure_sensitivities",
    "outcome",
    "replay_crises",
    "saved_history",
    "shock_portfolio",
]
