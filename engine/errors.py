"""Engine-wide exception types. Callers catch these to degrade gracefully."""


class EngineError(Exception):
    """Base class for all engine errors."""


class PortfolioError(EngineError):
    """The portfolio definition is invalid (bad tickers, weights or CSV)."""


class DataUnavailableError(EngineError):
    """Not enough usable market data to compute the requested analytics."""
