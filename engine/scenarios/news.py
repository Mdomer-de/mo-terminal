"""What a portfolio did during a news story.

Bought at the given weights at the last close before the news, held without rebalancing until the
story's last day. The replay itself is ``outcome`` of the crisis replays; this module adds the
first trading day and the day the result turned: a loss was back above the start, or a gain was
gone again. It describes the days of the story. It does not say that the news caused the move.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import pandas as pd

from engine.errors import DataUnavailableError
from engine.scenarios.replay import Outcome, outcome


@dataclass(frozen=True, slots=True)
class StoryOutcome:
    bought: date  # the close everything is measured from
    first_day: date
    first_day_return: float
    period: Outcome
    turned: date | None  # first close after the period on the other side of the start


def story_outcome(
    prices: pd.DataFrame, weights: pd.Series, start: date, end: date, closed: date | None = None
) -> StoryOutcome:
    """Clean EUR ``prices`` with one column per holding; ``start`` and ``end`` are the story's
    dates, or the last trading day before them. Days after ``closed`` are still in progress and
    cannot turn a result."""
    days = pd.DatetimeIndex(prices.index)
    if days.empty or days[0] > pd.Timestamp(start) or days[-1] < pd.Timestamp(end):
        raise DataUnavailableError("No prices for the days of this story.")
    first = int(days.searchsorted(pd.Timestamp(start), side="right")) - 1
    last = int(days.searchsorted(pd.Timestamp(end), side="right")) - 1
    if last <= first:
        raise DataUnavailableError("No trading day during this story.")

    growth = prices.iloc[first:] / prices.iloc[first]
    period = outcome(growth.iloc[: last - first + 1], weights)
    later = outcome(growth, weights).path.iloc[last - first + 1 :]
    later = later.loc[: pd.Timestamp(closed)] if closed else later
    turned = later[later <= 1.0] if period.total_return > 0 else later[later > 1.0]
    return StoryOutcome(
        bought=days[first].date(),
        first_day=days[first + 1].date(),
        first_day_return=float(period.path.iloc[1] - 1.0),
        period=period,
        turned=None if turned.empty else pd.Timestamp(turned.index[0]).date(),
    )
