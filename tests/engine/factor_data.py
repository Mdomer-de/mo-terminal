"""Generated factor data for tests. The real files may not be stored in this repository."""

from __future__ import annotations

from datetime import date

import numpy as np
import pandas as pd

from engine.data.factors import REGIONS, STYLES, FactorHistory

START, END = date(2021, 11, 22), date(2026, 10, 30)


def generated_factors(start: date = START, end: date = END, seed: int = 11) -> FactorHistory:
    """Three regions whose markets move together, on every weekday from ``start`` to ``end``."""
    days = pd.bdate_range(start, end)
    rng = np.random.default_rng(seed)
    common = rng.normal(0.0003, 0.008, len(days))
    daily = {}
    for region in REGIONS:
        table = pd.DataFrame(
            rng.normal(0.0, 0.004, (len(days), len(STYLES))), index=days, columns=list(STYLES)
        )
        table["market"] = common + rng.normal(0.0, 0.004, len(days))
        table["bills"] = 0.0001
        daily[region] = table
    return FactorHistory(daily)


class FixedFactors:
    """Returns the given history, or raises, and counts the requests."""

    def __init__(self, result: FactorHistory | Exception) -> None:
        self.result, self.calls = result, 0

    def history(self) -> FactorHistory:
        self.calls += 1
        if isinstance(self.result, Exception):
            raise self.result
        return self.result
