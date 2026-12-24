"""XIRR: the money-weighted annual return of cash flows on arbitrary dates.

XIRR is the rate r that makes the net present value of every flow zero:

    sum_k  CF_k / (1 + r) ** ((d_k - d_0) / 365)  =  0

with money paid in negative and money received (or the final value) positive. Day counts
follow the spreadsheet convention (actual days / 365), so results match spreadsheet XIRR.

Newton's method converges in a handful of steps from a sensible guess; when it fails (flat
derivative, a step outside r > -1, or no convergence) the root is bracketed and bisected,
which always converges once a sign change is found.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from datetime import date

from engine.annual import DAYS_PER_YEAR
from engine.errors import PortfolioError

TOLERANCE = 1e-12
MAX_NEWTON_STEPS = 50
MAX_BISECTION_STEPS = 400
LOWEST_RATE = -1.0 + 1e-12  # (1 + r) must stay positive
HIGHEST_RATE = 1e6  # +100,000,000 % a year: far beyond any real cash-flow pattern

CashFlow = tuple[date, float]


def _times(flows: Sequence[CashFlow]) -> list[tuple[float, float]]:
    d0 = min(d for d, _ in flows)
    return [((d - d0).days / DAYS_PER_YEAR, cf) for d, cf in flows]


def _npv(rate: float, flows: list[tuple[float, float]]) -> float:
    return math.fsum(cf / (1.0 + rate) ** t for t, cf in flows)


def _npv_derivative(rate: float, flows: list[tuple[float, float]]) -> float:
    return math.fsum(-t * cf / (1.0 + rate) ** (t + 1.0) for t, cf in flows)


def _newton(flows: list[tuple[float, float]], guess: float) -> float | None:
    rate = guess
    for _ in range(MAX_NEWTON_STEPS):
        value = _npv(rate, flows)
        slope = _npv_derivative(rate, flows)
        if not math.isfinite(value) or not math.isfinite(slope) or slope == 0.0:
            return None
        step = value / slope
        rate -= step
        if rate <= LOWEST_RATE or not math.isfinite(rate):
            return None
        if abs(step) <= TOLERANCE * max(1.0, abs(rate)):
            return rate
    return None


def _bisect(flows: list[tuple[float, float]]) -> float:
    lo, hi = LOWEST_RATE, 1.0
    f_lo = _npv(lo, flows)
    f_hi = _npv(hi, flows)
    while f_lo * f_hi > 0 and hi < HIGHEST_RATE:
        hi *= 10.0
        f_hi = _npv(hi, flows)
    if f_lo * f_hi > 0:
        raise PortfolioError("These cash flows have no internal rate of return.")
    for _ in range(MAX_BISECTION_STEPS):
        mid = 0.5 * (lo + hi)
        f_mid = _npv(mid, flows)
        if f_mid == 0.0 or (hi - lo) <= TOLERANCE * max(1.0, abs(mid)):
            return mid
        if f_lo * f_mid < 0:
            hi = mid
        else:
            lo, f_lo = mid, f_mid
    return 0.5 * (lo + hi)


def xirr(flows: Sequence[CashFlow], guess: float = 0.1) -> float:
    """Annual money-weighted return of ``flows`` (date, amount), e.g. -10000 paid, +12000 back.

    Raises PortfolioError when the flows cannot have a rate (all one sign)."""
    if not any(cf < 0 for _, cf in flows) or not any(cf > 0 for _, cf in flows):
        raise PortfolioError("XIRR needs at least one payment in and one value out.")
    timed = _times(flows)
    rate = _newton(timed, guess)
    if rate is not None and abs(_npv(rate, timed)) <= 1e-9 * max(abs(cf) for _, cf in timed):
        return rate
    return _bisect(timed)
