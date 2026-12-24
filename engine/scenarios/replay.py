"""Replay past crises: what would each holding, bought at the peak, have done until the low?

Prices are converted to EUR at each day's rate. Nothing is rebalanced inside a crisis. A holding
without prices for a crisis is estimated from its stand-in index and labelled as such, but only
when its other prices prove that the download worked. A failed download is never estimated.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal

import pandas as pd

from engine.data.currency import fx_ticker, infer_currency
from engine.data.gaps import describe_gaps, find_gaps, last_day_is_complete
from engine.data.market import DEFAULT_BENCHMARK, MAX_FILL_DAYS, DataIssue, sanitise, to_eur
from engine.data.providers import (
    CRISES_FX_PATH,
    CRISES_PATH,
    SNAPSHOT_PATH,
    PriceProvider,
    SnapshotProvider,
)
from engine.errors import DataUnavailableError
from engine.risk.market_sensitivity import WEEKS_PER_YEAR, beta
from engine.scenarios.crises import CRISES, Crisis
from engine.scenarios.stand_ins import StandIn, estimated_growth, stand_in_for

Kind = Literal["actual", "estimated"]

PADDING = timedelta(days=10)  # prices before a peak, in case an exchange was closed on that day
HISTORY_START = CRISES[0].start - 2 * PADDING
BETA_YEARS = 3
MIN_BETA_DAYS = 5 * WEEKS_PER_YEAR // 2  # half a year of prices, otherwise beta 1 is assumed


@dataclass(frozen=True, slots=True)
class Basis:
    """Where a holding's path comes from."""

    kind: Kind
    stand_in: str | None = None  # name of the index behind an estimate
    beta: float | None = None


@dataclass(frozen=True, slots=True)
class Replay:
    crisis: Crisis
    dates: pd.DatetimeIndex
    growth: pd.DataFrame  # value of EUR 1 per holding, first row = 1; empty if none has data
    benchmark: pd.Series | None
    bases: dict[str, Basis]  # holdings and benchmark
    issues: tuple[DataIssue, ...]


@dataclass(frozen=True, slots=True)
class Replays:
    replays: tuple[Replay, ...]
    benchmark: str
    complete: bool  # False when a download failed, so the result should not be kept


@dataclass(frozen=True, slots=True)
class Outcome:
    """A portfolio held through a crisis. Returns are fractions of the starting value."""

    path: pd.Series
    total_return: float
    worst_return: float  # lowest value during the crisis; 0 if it never fell
    worst_date: date
    worst_day_return: float
    worst_day_date: date
    contributions: dict[str, float]  # per holding; they add up to total_return


def saved_history() -> SnapshotProvider:
    """Bundled prices: the crisis windows, then the regular five-year snapshot."""
    return SnapshotProvider(CRISES_PATH, SNAPSHOT_PATH)


def _fill_fx(fx: pd.DataFrame) -> pd.DataFrame:
    """Fill holes in downloaded exchange rates with the ECB's official ones.

    The price source has no EUR rates for most of August 2008. A pair that is missing altogether
    stays missing: the saved file only covers the crises.
    """
    official = SnapshotProvider(CRISES_FX_PATH).fetch(list(fx.columns), HISTORY_START, date.max)
    return fx.combine_first(official.prices)


def complete_days(quotes: pd.DataFrame, now: datetime | None) -> pd.DataFrame:
    """Betas are risk figures too: without a last day that is still in progress."""
    if quotes.empty or last_day_is_complete(quotes, now):
        return quotes
    return quotes.iloc[:-1]


class _History:
    """Clean prices since 2007 for the holdings, their stand-ins and the exchange rates."""

    def __init__(
        self, assets: list[str], provider: PriceProvider, end: date, now: datetime | None
    ) -> None:
        self.end = end
        stand_ins = {t: s for t in assets if (s := stand_in_for(t)) is not None}
        quoted = list(dict.fromkeys([*assets, *(s.index for s in stand_ins.values())]))
        self.stand_ins = stand_ins
        self.currencies = {t: infer_currency(t) for t in quoted}
        pairs = sorted({p for c in self.currencies.values() if (p := fx_ticker(c)) is not None})
        fetch = provider.fetch([*quoted, *pairs], HISTORY_START, end)
        self.errors = fetch.errors
        raw = fetch.prices
        self.fx = _fill_fx(raw[[p for p in pairs if p in raw.columns]])
        self.quotes = complete_days(sanitise(raw[[t for t in quoted if t in raw.columns]]), now)

    def eur(self, start: date, end: date, keep: tuple[date, ...] = ()) -> pd.DataFrame:
        """EUR closes between two dates. Short gaps are bridged; longer ones stay missing.

        ``keep`` lists dates that get a row even if every exchange was closed.
        """
        quotes = self.quotes.loc[pd.Timestamp(start) : pd.Timestamp(end)].dropna(how="all")
        quotes = quotes.reindex(quotes.index.union(pd.DatetimeIndex(keep)))
        return to_eur(quotes.ffill(limit=MAX_FILL_DAYS), self.fx, self.currencies, [])

    def own_currency(self, eur: pd.Series, currency: str) -> pd.Series:
        """An EUR series seen by a holder of ``currency``."""
        pair = fx_ticker(currency)
        if pair is None:
            return eur
        return eur * self.fx[pair].reindex(eur.index).ffill(limit=MAX_FILL_DAYS)

    def beta(self, ticker: str, stand_in: StandIn) -> float:
        """Weekly beta to the stand-in over the latest three years, in the holding's currency."""
        if stand_in.tracks:
            return 1.0
        start = self.end - timedelta(days=round(365.25 * BETA_YEARS))
        eur = self.eur(start, self.end)[[ticker, stand_in.index]].dropna()
        if len(eur) < MIN_BETA_DAYS:
            return 1.0
        currency = self.currencies[ticker]
        returns = eur.apply(lambda s: self.own_currency(s, currency)).pct_change().iloc[1:]
        measured = beta(returns[ticker], returns[stand_in.index], "weekly")
        return measured if pd.notna(measured) else 1.0


class _LeftOutError(Exception):
    """This holding cannot be replayed. ``failed``: a download problem, so trying again may help."""

    def __init__(self, reason: str, failed: bool) -> None:
        super().__init__(f"{reason}; left out of this replay")
        self.failed = failed


def _from_peak(prices: pd.Series, crisis: Crisis) -> pd.Series | None:
    """Prices from the peak to the low, or None if any part is missing."""
    window = prices.ffill(limit=MAX_FILL_DAYS).loc[pd.Timestamp(crisis.start) :]
    return None if window.isna().any() else window


def _estimate(
    ticker: str, crisis: Crisis, eur: pd.DataFrame, history: _History
) -> tuple[pd.Series, Basis, DataIssue]:
    """The path of a holding without prices for this crisis, from its stand-in index."""
    traded = pd.DatetimeIndex(history.quotes[ticker].dropna().index)
    young = len(traded) > 0 and traded[0] > pd.Timestamp(crisis.start)
    # No date: in the saved history the first price is only where the file begins.
    why = "no prices at the start of this crisis" if young else "incomplete prices"
    stand_in = history.stand_ins.get(ticker)
    if stand_in is None:
        raise _LeftOutError(f"{why} and no similar index", failed=False)
    index = _from_peak(eur[stand_in.index], crisis) if stand_in.index in eur.columns else None
    if index is None:
        raise _LeftOutError(f"{why} and no prices for {stand_in.name}", failed=True)

    currency = history.currencies[ticker]
    b = history.beta(ticker, stand_in)
    local = estimated_growth(history.own_currency(index, currency), b)
    rate = history.own_currency(pd.Series(1.0, index=index.index), currency)
    how = "moves with it one-for-one" if stand_in.tracks else f"scaled by beta {b:.2f}"
    return (
        local * rate.iloc[0] / rate,
        Basis("estimated", stand_in.name, b),
        DataIssue(ticker, "info", f"{why}: estimated from {stand_in.name}, {how}"),
    )


def _actual(
    ticker: str, crisis: Crisis, eur: pd.DataFrame, history: _History, now: datetime | None
) -> tuple[pd.Series, DataIssue | None] | None:
    """The real path of a holding, with a warning about missing trading days, if it has one."""
    own = _from_peak(eur[ticker], crisis)
    if own is None:
        return None
    window = slice(pd.Timestamp(crisis.start - PADDING), pd.Timestamp(crisis.end))
    gaps = find_gaps(history.quotes[ticker].loc[window], crisis.end, now)
    gaps = None if gaps is None else gaps[gaps >= pd.Timestamp(crisis.start)]
    issue = (
        None if gaps is None or gaps.empty else DataIssue(ticker, "warning", describe_gaps(gaps))
    )
    return own / own.iloc[0], issue


def _replay(
    crisis: Crisis, holdings: Sequence[str], benchmark: str, history: _History, now: datetime | None
) -> tuple[Replay, bool]:
    issues: list[DataIssue] = []
    complete = True
    eur = history.eur(crisis.start - PADDING, crisis.end, (crisis.start, crisis.end))
    growth: dict[str, pd.Series] = {}
    bases: dict[str, Basis] = {}

    for ticker in dict.fromkeys([*holdings, benchmark]):
        try:
            if ticker not in eur.columns:
                raise _LeftOutError(history.errors.get(ticker, "no exchange rate"), failed=True)
            actual = _actual(ticker, crisis, eur, history, now)
            if actual is not None:
                growth[ticker], gap = actual
                bases[ticker] = Basis("actual")
                issues.extend([gap] if gap else [])
                continue
            growth[ticker], bases[ticker], note = _estimate(ticker, crisis, eur, history)
            issues.append(note)
        except _LeftOutError as reason:
            issues.append(DataIssue(ticker, "error" if reason.failed else "warning", str(reason)))
            complete = complete and not reason.failed

    replay = Replay(
        crisis=crisis,
        dates=pd.DatetimeIndex(eur.loc[pd.Timestamp(crisis.start) :].index),
        growth=pd.DataFrame({t: growth[t] for t in holdings if t in growth}),
        benchmark=growth[benchmark].rename(benchmark) if benchmark in growth else None,
        bases=bases,
        issues=tuple(issues),
    )
    return replay, complete


def replay_crises(
    holdings: Sequence[str],
    provider: PriceProvider,
    end: date,
    benchmark: str = DEFAULT_BENCHMARK,
    now: datetime | None = None,
) -> Replays:
    """Every holding's path through every crisis. Weights are applied later: see ``outcome``.

    ``end`` is today: betas are measured over the three years before it.
    """
    history = _History(list(dict.fromkeys([*holdings, benchmark])), provider, end, now)
    if history.quotes.empty:
        raise DataUnavailableError("No price data; check the connection and try again.")
    results = [_replay(c, holdings, benchmark, history, now) for c in CRISES]
    if all(r.growth.empty for r, _ in results):
        raise DataUnavailableError("None of the holdings have prices for a replay.")
    return Replays(
        replays=tuple(r for r, _ in results),
        benchmark=benchmark,
        complete=all(ok for _, ok in results),
    )


def outcome(growth: pd.DataFrame, weights: pd.Series) -> Outcome:
    """Buy at ``weights`` on the first day and hold. Weights are rescaled to the holdings in
    ``growth``."""
    w = weights.reindex(growth.columns).fillna(0.0)
    w = w / w.sum()
    path = (growth * w).sum(axis=1).rename("portfolio")
    daily = path.pct_change().iloc[1:]
    days = pd.DatetimeIndex(path.index)
    return Outcome(
        path=path,
        total_return=float(path.iloc[-1] - 1.0),
        worst_return=float(path.min() - 1.0),
        worst_date=days[int(path.to_numpy().argmin())].date(),
        worst_day_return=float(daily.min()),
        worst_day_date=days[1 + int(daily.to_numpy().argmin())].date(),
        contributions={str(t): float(w[t] * (growth[t].iloc[-1] - 1.0)) for t in growth.columns},
    )
