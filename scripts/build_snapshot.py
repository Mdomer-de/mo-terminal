"""Build the offline price snapshot (CSV) or the nightly web snapshot (JSON).

    python -m scripts.build_snapshot                 # refresh data/snapshot/prices.csv
    python -m scripts.build_snapshot --rates         # refresh data/snapshot/estr.csv (ECB)
    python -m scripts.build_snapshot --crises        # refresh data/snapshot/crises*.csv
    python -m scripts.build_snapshot --json out.json # nightly web snapshot (live data)
    python -m scripts.build_snapshot --json web/public/data/snapshot.fallback.json \\
        --prices tests/fixtures/prices_2026-11-30.csv --end 2026-11-30 --kind fallback

``--previous FILE`` names an earlier web snapshot. If the source of the factor data is down, its
market drivers are published again, with the date they reach.

The web snapshot holds everything the terminal needs to open the demo portfolio without
waking the API: clean EUR prices over the whole history, the €STR risk-free rate, Monte Carlo
VaR for every lookback, the crisis replays, the links behind custom shocks, the market drivers,
and the upcoming XETRA and NYSE holidays (so the market clock knows when exchanges are closed).
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import exchange_calendars as xcals
import pandas as pd

from api.service import (
    dataset_out,
    factor_model_out,
    monte_carlo_out,
    stress_replays_out,
    stress_sensitivities_out,
)
from engine import __version__
from engine.data.currency import fx_ticker, infer_currency
from engine.data.dataset import LOOKBACK_YEARS, build_dataset, history_start
from engine.data.factors import FactorProvider, FrenchFactors
from engine.data.market import DEFAULT_BENCHMARK
from engine.data.portfolio import load_demo_portfolio
from engine.data.providers import (
    CRISES_FX_PATH,
    CRISES_PATH,
    SNAPSHOT_PATH,
    FallbackProvider,
    PriceProvider,
    SnapshotProvider,
    YFinanceProvider,
)
from engine.data.rates import (
    SAVED_RATES_PATH,
    EcbRates,
    FallbackRates,
    RateProvider,
    SavedRates,
)
from engine.errors import DataUnavailableError
from engine.factors import measure_drivers
from engine.milestones import INCEPTION
from engine.scenarios import CRISES, measure_sensitivities, replay_crises, saved_history
from engine.scenarios.replay import HISTORY_START, PADDING
from engine.scenarios.stand_ins import stand_in_for

EXTRA_TICKERS = [
    *("^GDAXI", "^STOXX50E", "^GSPC", "^TNX"),
    *("BMW.DE", "BAS.DE", "AMZN", "GOOGL", "META"),
]
SCHEMA_VERSION = 1
HOLIDAY_DAYS = 30  # nightly: the next 30 days, as Mo specified
FALLBACK_HOLIDAY_DAYS = 400  # committed fallback: long enough to outlive a release cycle
MAX_AGE_DAYS = 4  # a nightly snapshot older than this is rejected (weekend + a holiday)
ECB_FX_URL = (
    "https://data-api.ecb.europa.eu/service/data/EXR/D.{currencies}.EUR.SP00.A"
    "?startPeriod={start}&format=csvdata"
)
ECB_CURRENCIES = ["USD", "GBP", "CHF", "SEK", "DKK", "NOK", "CAD", "JPY", "HKD", "AUD"]
EXCHANGE_CALENDARS = {"XETRA": "XETR", "NYSE": "XNYS"}


def exchange_holidays(start: date, days: int) -> dict[str, list[str]]:
    """Weekdays in [start, start + days) on which each exchange has no regular session."""
    end = start + timedelta(days=days - 1)
    out: dict[str, list[str]] = {}
    for code, mic in EXCHANGE_CALENDARS.items():
        cal = xcals.get_calendar(mic, start=start - timedelta(days=7), end=end + timedelta(days=7))
        sessions = {d.date() for d in cal.sessions_in_range(start, end)}
        weekdays = (start + timedelta(days=i) for i in range(days))
        out[code] = [d.isoformat() for d in weekdays if d.weekday() < 5 and d not in sessions]
    return out


def holidays_after(end: date, days: int) -> dict[str, list[str]]:
    """Holidays on ``end`` and the ``days`` after it. ``end`` counts: prices refreshed by hand on a
    holiday must still say that the market is closed that day."""
    return exchange_holidays(end, days + 1)


def factors_section(
    tickers: list[str],
    history: PriceProvider,
    factors: FactorProvider,
    rates: RateProvider,
    end: date,
    previous: dict[str, Any] | None,
) -> dict[str, Any] | None:
    """The market drivers of the demo portfolio. If they cannot be measured for every holding, the
    last published ones, and without those None: prices must go out either way."""
    try:
        model = measure_drivers(tickers, history, factors, rates, end)
        if list(model.tickers) == tickers:
            return factor_model_out(model).model_dump(mode="json")
        reason = "; ".join(f"{i.ticker}: {i.message}" for i in model.issues)
    except DataUnavailableError as exc:
        reason = str(exc)
    print(f"Market drivers not measured: {reason}", file=sys.stderr)
    last: dict[str, Any] | None = (previous or {}).get("factors")
    return last if last and [h["ticker"] for h in last["holdings"]] == tickers else None


def build_payload(
    provider: PriceProvider,
    rates: RateProvider,
    history: PriceProvider,
    factors: FactorProvider,
    end: date,
    kind: str,
    as_of: str,
    holiday_days: int,
    previous: dict[str, Any] | None = None,
) -> dict[str, Any]:
    demo = load_demo_portfolio()
    ds = build_dataset(demo, provider, end, DEFAULT_BENCHMARK)
    dataset = dataset_out(ds, rates).model_dump(mode="json")
    dataset["as_of"] = as_of
    return {
        "schema": SCHEMA_VERSION,
        "kind": kind,
        "version": __version__,
        "as_of": as_of,
        "demo": {
            "holdings": [{"ticker": h.ticker, "weight": h.weight} for h in demo.holdings],
            "benchmark": DEFAULT_BENCHMARK,
        },
        "dataset": dataset,
        "monte_carlo": [
            monte_carlo_out(ds.lookback(y), y).model_dump(mode="json")
            for y in LOOKBACK_YEARS
            if y in ds.windows
        ],
        "stress": stress_replays_out(
            replay_crises(demo.tickers, history, end, DEFAULT_BENCHMARK)
        ).model_dump(mode="json"),
        "sensitivities": stress_sensitivities_out(
            measure_sensitivities(demo.tickers, history, end)
        ).model_dump(mode="json"),
        "factors": factors_section(demo.tickers, history, factors, rates, end, previous),
        "holidays": holidays_after(end, holiday_days),
    }


def validate(payload: dict[str, Any], now: datetime | None = None) -> list[str]:
    """Problems that must stop a snapshot from being published (empty list = valid)."""
    problems: list[str] = []
    if payload.get("schema") != SCHEMA_VERSION:
        problems.append(f"schema {payload.get('schema')!r} != {SCHEMA_VERSION}")
    ds = payload.get("dataset", {})
    demo = [h["ticker"] for h in payload.get("demo", {}).get("holdings", [])]
    if not demo or ds.get("tickers") != demo:
        problems.append(f"dataset tickers {ds.get('tickers')} != demo holdings {demo}")
    n = len(ds.get("dates", []))
    if n < 250:
        problems.append(f"only {n} price dates")
    if any(len(v) != n for v in ds.get("prices", {}).values()):
        problems.append("price series lengths differ from the date index")
    if ds.get("benchmark") not in ds.get("prices", {}):
        problems.append("benchmark prices missing")
    start = ds.get("holding_period", {}).get("start")
    if start != INCEPTION.isoformat() or start not in ds.get("dates", []):
        problems.append(f"results start on {start}, not {INCEPTION}")
    if len((ds.get("risk_free") or {}).get("rates", [])) != n:
        problems.append("€STR rates missing or not aligned with the dates")
    years = sorted(m["lookback_years"] for m in payload.get("monte_carlo", []))
    if years != sorted(w["years"] for w in ds.get("windows", [])):
        problems.append(f"Monte Carlo lookbacks {years} do not match the dataset windows")
    replays = payload.get("stress", {}).get("replays", [])
    if [r["id"] for r in replays] != [c.id for c in CRISES] or any(
        [h["ticker"] for h in r["holdings"]] != demo or r["benchmark"] is None for r in replays
    ):
        problems.append("crisis replays missing or incomplete")
    if [s["ticker"] for s in payload.get("sensitivities", {}).get("holdings", [])] != demo:
        problems.append("sensitivities missing or incomplete")
    factors = payload.get("factors")  # may be missing: see factors_section()
    if factors and [h["ticker"] for h in factors["holdings"]] != demo:
        problems.append("market drivers do not match the demo holdings")
    if set(payload.get("holidays", {})) != set(EXCHANGE_CALENDARS):
        problems.append("holiday calendars missing")
    if payload.get("kind") == "nightly":
        now = now or datetime.now(UTC)
        last = date.fromisoformat(ds.get("end", "1970-01-01"))
        if (now.date() - last).days > MAX_AGE_DAYS:
            problems.append(f"last price date {last} is more than {MAX_AGE_DAYS} days old")
    return problems


def write_csv() -> None:
    tickers = list(
        dict.fromkeys([*load_demo_portfolio().tickers, DEFAULT_BENCHMARK, *EXTRA_TICKERS])
    )
    pairs = sorted({p for t in tickers if (p := fx_ticker(infer_currency(t))) is not None})
    end = date.today()
    fetch = YFinanceProvider().fetch(
        [*tickers, *pairs], history_start(end) - timedelta(days=10), end
    )
    if fetch.errors:
        print("Missing:", fetch.errors)
    SNAPSHOT_PATH.parent.mkdir(parents=True, exist_ok=True)
    fetch.prices.round(6).to_csv(SNAPSHOT_PATH, index_label="date")
    print(f"Wrote {fetch.prices.shape} to {SNAPSHOT_PATH}")


def write_rates() -> None:
    percent = (EcbRates().history().rates * 100).round(3)
    percent.rename("percent").to_csv(SAVED_RATES_PATH, index_label="date", lineterminator="\n")
    print(f"Wrote {percent.size} rates up to {percent.index[-1].date()} to {SAVED_RATES_PATH}")


def _around_crises(frame: pd.DataFrame) -> pd.DataFrame:
    parts = [
        frame.loc[pd.Timestamp(c.start - PADDING) : pd.Timestamp(c.end + PADDING)] for c in CRISES
    ]
    return pd.concat(parts).dropna(how="all")


def write_crisis_fx() -> None:
    """Official ECB reference rates around each crisis, for every currency the engine knows."""
    url = ECB_FX_URL.format(currencies="+".join(ECB_CURRENCIES), start=HISTORY_START)
    with urllib.request.urlopen(url, timeout=100) as response:
        table = pd.read_csv(response, usecols=["CURRENCY", "TIME_PERIOD", "OBS_VALUE"])
    rates = table.pivot_table(index="TIME_PERIOD", columns="CURRENCY", values="OBS_VALUE")
    rates.index = pd.to_datetime(rates.index)
    rates.columns = [f"EUR{c}=X" for c in rates.columns]
    rates = _around_crises(rates)
    rates.to_csv(CRISES_FX_PATH, index_label="date", lineterminator="\n")
    print(f"Wrote {rates.shape} to {CRISES_FX_PATH}")


def write_crises() -> None:
    """Closes around each crisis for the demo and extra tickers, their stand-ins and FX."""
    tickers = [*load_demo_portfolio().tickers, DEFAULT_BENCHMARK, *EXTRA_TICKERS]
    indices = [s.index for t in tickers if (s := stand_in_for(t)) is not None]
    quoted = list(dict.fromkeys([*tickers, *indices]))
    pairs = sorted({p for t in quoted if (p := fx_ticker(infer_currency(t))) is not None})
    fetch = YFinanceProvider().fetch([*quoted, *pairs], HISTORY_START, date.today())
    if fetch.errors:
        raise SystemExit(f"Not written, missing: {fetch.errors}")
    prices = _around_crises(fetch.prices)
    prices.round(6).to_csv(CRISES_PATH, index_label="date", lineterminator="\n")
    print(f"Wrote {prices.shape} to {CRISES_PATH}")


def _read_previous(path: Path | None) -> dict[str, Any] | None:
    """An earlier snapshot, or None if there is no readable one."""
    try:
        return None if path is None else dict(json.loads(path.read_text("utf-8")))
    except (OSError, ValueError) as exc:
        print(f"No earlier snapshot to fall back on: {exc}", file=sys.stderr)
        return None


def write_json(
    out: Path, prices: Path | None, end: date | None, kind: str, previous: Path | None
) -> int:
    if prices is None:
        provider: PriceProvider = FallbackProvider(YFinanceProvider(), SnapshotProvider())
        history: PriceProvider = FallbackProvider(YFinanceProvider(), saved_history())
        rates: RateProvider = FallbackRates(EcbRates(), SavedRates())
        as_of = datetime.now(UTC).isoformat(timespec="seconds")
    else:
        provider = SnapshotProvider(prices)
        history = saved_history()
        rates = SavedRates()  # published rates are final, so past dates never change
        as_of = f"{end}T22:15:00+00:00"  # frozen data: a fixed stamp keeps the file stable
    payload = build_payload(
        provider,
        rates,
        history,
        FrenchFactors(),
        end or date.today(),
        kind,
        as_of,
        FALLBACK_HOLIDAY_DAYS if kind == "fallback" else HOLIDAY_DAYS,
        _read_previous(previous),
    )
    problems = validate(payload)
    if problems:
        print("Snapshot rejected:", *problems, sep="\n  ", file=sys.stderr)
        return 1
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, separators=(",", ":")) + "\n", "utf-8", newline="\n")
    print(f"Wrote {kind} snapshot to {out} ({out.stat().st_size / 1024:.0f} KB, as of {as_of})")
    rf = payload["dataset"]["risk_free"]
    print(f"€STR source: {rf['source']}, last rate {rf['last_date']}")
    drivers = payload["factors"]
    print(f"Market drivers up to {drivers['end']}" if drivers else "No market drivers")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rates", action="store_true", help="refresh the saved €STR history")
    parser.add_argument("--crises", action="store_true", help="refresh the saved crisis prices")
    parser.add_argument("--json", type=Path, help="write the web snapshot here")
    parser.add_argument("--prices", type=Path, help="price CSV instead of live data")
    parser.add_argument("--end", type=date.fromisoformat, help="last day (with --prices)")
    parser.add_argument("--previous", type=Path, help="earlier web snapshot (see above)")
    parser.add_argument("--kind", choices=["nightly", "fallback"], default="nightly")
    args = parser.parse_args()
    if args.rates:
        write_rates()
        return
    if args.crises:
        write_crises()
        write_crisis_fx()
        return
    if args.json is None:
        write_csv()
        return
    if (args.prices is None) != (args.end is None):
        parser.error("--prices and --end go together")
    sys.exit(write_json(args.json, args.prices, args.end, args.kind, args.previous))


if __name__ == "__main__":
    main()
