"""Refresh the bundled offline price snapshot (data/snapshot/prices.csv).

Run: python -m scripts.build_snapshot
Covers the demo portfolio, the default benchmark, common extra tickers and the FX pairs
they need, over the last five years.
"""

from __future__ import annotations

from datetime import date, timedelta

from engine.data.currency import fx_ticker, infer_currency
from engine.data.market import DEFAULT_BENCHMARK
from engine.data.portfolio import load_demo_portfolio
from engine.data.providers import SNAPSHOT_PATH, YFinanceProvider

EXTRA_TICKERS = ["^GDAXI", "^STOXX50E", "^GSPC", "BMW.DE", "BAS.DE", "AMZN", "GOOGL", "META"]


def main() -> None:
    tickers = list(
        dict.fromkeys([*load_demo_portfolio().tickers, DEFAULT_BENCHMARK, *EXTRA_TICKERS])
    )
    pairs = sorted({p for t in tickers if (p := fx_ticker(infer_currency(t))) is not None})
    end = date.today()
    fetch = YFinanceProvider().fetch([*tickers, *pairs], end - timedelta(days=5 * 365 + 10), end)
    if fetch.errors:
        print("Missing:", fetch.errors)
    SNAPSHOT_PATH.parent.mkdir(parents=True, exist_ok=True)
    fetch.prices.round(6).to_csv(SNAPSHOT_PATH, index_label="date")
    print(f"Wrote {fetch.prices.shape} to {SNAPSHOT_PATH}")


if __name__ == "__main__":
    main()
