"""News stories: the days that count, the first day, the lowest point and the way back."""

from __future__ import annotations

from datetime import date

import pandas as pd
import pytest

from engine.errors import DataUnavailableError
from engine.scenarios import StoryOutcome, story_outcome
from tests.engine.crosscheck import STORIES
from tests.engine.regression import frozen_dataset

# Thursday to Thursday, with a weekend in between
DAYS = pd.DatetimeIndex(
    ["2026-01-01", "2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08"]
)
HALF = pd.Series({"A": 0.5, "B": 0.5})


def _prices(a: list[float], b: list[float]) -> pd.DataFrame:
    return pd.DataFrame({"A": a, "B": b}, index=DAYS)


def _story(
    prices: pd.DataFrame, start: date, end: date, closed: date | None = None
) -> StoryOutcome:
    return story_outcome(prices, HALF, start, end, closed)


def test_hand_checked_loss_and_recovery() -> None:
    """Bought at 100 and 50 on Friday. A: 80, 90, 95, 110. B: 50, 45, 50, 50."""
    prices = _prices([100, 100, 80, 90, 95, 110], [50, 50, 50, 45, 50, 50])
    o = _story(prices, date(2026, 1, 2), date(2026, 1, 6))
    assert (o.bought, o.first_day) == (date(2026, 1, 2), date(2026, 1, 5))
    assert o.first_day_return == pytest.approx(-0.10)
    assert o.period.total_return == pytest.approx(-0.10)
    assert o.period.contributions == pytest.approx({"A": -0.05, "B": -0.05})
    assert o.turned == date(2026, 1, 8)  # 97.5 the day before, 105 on that day


def test_dates_without_trading_use_the_last_close_before_them() -> None:
    prices = _prices([100, 100, 80, 90, 95, 110], [50, 50, 50, 45, 50, 50])
    weekend = _story(prices, date(2026, 1, 4), date(2026, 1, 6))
    assert weekend.bought == date(2026, 1, 2)
    assert weekend.period.total_return == pytest.approx(-0.10)


def test_one_day_story_shows_the_same_figure_for_day_and_period() -> None:
    prices = _prices([100, 100, 80, 101, 95, 110], [50, 50, 50, 50, 50, 50])
    o = _story(prices, date(2026, 1, 2), date(2026, 1, 5))
    assert o.first_day_return == o.period.total_return == pytest.approx(-0.10)
    assert o.turned == date(2026, 1, 6)


def test_not_back_yet() -> None:
    prices = _prices([100, 100, 80, 90, 95, 99], [50, 50, 50, 45, 50, 50])
    assert _story(prices, date(2026, 1, 2), date(2026, 1, 6)).turned is None


def test_a_day_in_progress_does_not_end_the_wait() -> None:
    prices = _prices([100, 100, 80, 90, 95, 110], [50, 50, 50, 45, 50, 50])
    o = _story(prices, date(2026, 1, 2), date(2026, 1, 6), closed=date(2026, 1, 7))
    assert o.turned is None


def test_a_gain_turns_when_it_is_gone() -> None:
    prices = _prices([100, 100, 110, 108, 100, 90], [50, 50, 50, 50, 50, 50])
    o = _story(prices, date(2026, 1, 2), date(2026, 1, 5))
    assert o.period.total_return == pytest.approx(0.05)
    assert o.period.worst_return == 0.0  # never below the start
    assert o.turned == date(2026, 1, 7)  # back at exactly the start: nothing of it is left


def test_no_prices_for_the_days_of_the_story() -> None:
    prices = _prices([100] * 6, [50] * 6)
    for start, end in (
        (date(2025, 12, 31), date(2026, 1, 5)),  # begins before the prices
        (date(2026, 1, 7), date(2026, 1, 9)),  # ends after them
        (date(2026, 1, 3), date(2026, 1, 4)),  # a weekend only
    ):
        with pytest.raises(DataUnavailableError):
            _story(prices, start, end)


# Mo's own figures of 24 December 2026, in percent: portfolio and world stocks on the first day
# and over the period, then the portfolio's lowest point and the day it was back above the start.
CHECKED = {
    "nvidia-2026": ("2026-11-09", 1.55, 0.93, -5.10, -3.63, -5.10, "2026-11-20", None),
    "iran-2026": ("2026-03-02", -0.86, 0.22, -7.35, -4.70, -8.21, "2026-03-27", "2026-04-17"),
    "tariffs-2025": ("2025-04-03", -4.64, -4.88, -11.22, -9.02, -11.98, "2025-04-07", "2025-05-09"),
    "germany-2025": ("2025-03-05", 1.32, -1.43, 1.32, -1.43, 0.0, "2025-03-04", "2025-03-07"),
    "deepseek-2025": ("2025-01-27", -1.58, -1.64, -1.58, -1.64, -1.58, "2025-01-27", "2025-01-28"),
    "august-2024": ("2024-08-01", -2.07, -0.98, -6.60, -7.09, -6.60, "2024-08-05", "2024-08-16"),
}


@pytest.mark.parametrize("story", list(STORIES))
def test_the_example_matches_the_figures_checked_by_hand(story: str) -> None:
    m = frozen_dataset().market
    start, end = STORIES[story]
    own = story_outcome(m.prices, m.weights, start, end)
    world = story_outcome(m.benchmark_prices.to_frame("w"), pd.Series({"w": 1.0}), start, end)
    day, own_day, world_day, own_all, world_all, low, low_day, back = CHECKED[story]
    got = [own.first_day_return, world.first_day_return, own.period.total_return]
    got += [world.period.total_return, own.period.worst_return]
    assert [100 * v for v in got] == pytest.approx(
        [own_day, world_day, own_all, world_all, low], abs=0.1
    )
    assert own.first_day.isoformat() == day
    assert own.period.worst_date.isoformat() == low_day
    assert (own.turned and own.turned.isoformat()) == back
