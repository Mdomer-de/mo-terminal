"""Infer a listing's trading currency and map it to an FX ticker against EUR."""

from __future__ import annotations

BASE_CURRENCY = "EUR"

_SUFFIX_CURRENCY: dict[str, str] = {
    ".DE": "EUR",
    ".F": "EUR",
    ".AS": "EUR",
    ".PA": "EUR",
    ".MI": "EUR",
    ".MC": "EUR",
    ".BR": "EUR",
    ".HE": "EUR",
    ".VI": "EUR",
    ".IR": "EUR",
    ".LS": "EUR",
    ".L": "GBp",
    ".SW": "CHF",
    ".ST": "SEK",
    ".CO": "DKK",
    ".OL": "NOK",
    ".TO": "CAD",
    ".T": "JPY",
    ".HK": "HKD",
    ".AX": "AUD",
}
_INDEX_CURRENCY: dict[str, str] = {
    "^GDAXI": "EUR",
    "^STOXX50E": "EUR",
    "^FCHI": "EUR",
    "^GSPC": "USD",
    "^NDX": "USD",
    "^DJI": "USD",
    "^FTSE": "GBP",
    "^N225": "JPY",
}
# Some venues quote in minor units (pence); divide by this to get the major currency.
_MINOR_UNIT: dict[str, tuple[str, float]] = {"GBp": ("GBP", 100.0)}


def infer_currency(ticker: str) -> str:
    """Return the quote currency for a ticker, using its exchange suffix (default USD)."""
    if ticker in _INDEX_CURRENCY:
        return _INDEX_CURRENCY[ticker]
    dot = ticker.rfind(".")
    if dot > 0:
        return _SUFFIX_CURRENCY.get(ticker[dot:], "USD")
    return "USD"


def major_currency(currency: str) -> tuple[str, float]:
    """Map a minor-unit currency (GBp) to its major currency and divisor."""
    return _MINOR_UNIT.get(currency, (currency, 1.0))


def fx_ticker(currency: str) -> str | None:
    """FX ticker quoting units of `currency` per 1 EUR, or None for EUR itself."""
    major, _ = major_currency(currency)
    if major == BASE_CURRENCY:
        return None
    return f"{BASE_CURRENCY}{major}=X"
