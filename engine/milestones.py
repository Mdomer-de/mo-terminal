"""The two fixed dates of the example portfolio's story. Chosen by Mo; defined only here.

Every other place gets them from the engine: the browser receives them with the dataset.
"""

from __future__ import annotations

from datetime import date

INCEPTION = date(2022, 1, 3)  # buy-and-hold results: bought at this day's close
LAUNCH = date(2026, 11, 30)  # the holdings were fixed and v0.1 was published
