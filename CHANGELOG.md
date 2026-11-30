# Changelog

All notable changes to M-O Terminal. Format: [Keep a Changelog](https://keepachangelog.com/);
versions follow the roadmap in `CLAUDE.md`.

## [Unreleased] — v0.1 Foundation & core risk

### Fixed
- **Non-synchronous closing bias** in beta, benchmark correlation, tracking error and the
  correlation matrix: new `DAILY` / `WEEKLY` / `DIMSON` method toggle, default weekly (SPY beta to
  IWDA.AS 0.53 → 1.05). Rolling beta follows the selected method.
- `LAST UPD` in the status bar is filled on first load (falls back to the report timestamp).
- Rolling VaR and beta sub-charts no longer overlap their y-axis labels in narrow or short panels.
- Observation counts read "N trading days"; drawdown duration is labelled as calendar days.
- Phone layout: header stays on one line; footer wraps instead of overlapping.

### Added
- `ABOUT` function code, and a footer crediting Mohammed Omer Khan and Claude Code with links to
  the source code and `METHODOLOGY.md`.
- **Monorepo:** `engine/` (Python quant engine), `api/` (FastAPI), `web/` (Next.js terminal),
  `data/`, `tests/`, GitHub Actions CI (ruff, mypy --strict, pytest ≥ 90% coverage, ESLint, tsc,
  production build, Playwright smoke tests).
- **Data layer (`DATA`):** yfinance provider with per-ticker retry; bundled 5-year offline snapshot
  with automatic fallback; in-memory cache; holiday bridging (≤ 5 days); stale/delisted, short-history
  and missing-FX exclusion with weight rescaling; data quality log; EUR base currency with daily FX
  (incl. GBp pence handling); CSV portfolio upload.
- **Risk (`RISK`, `VAR`, `DD`, `ROLL`, `CORR`):** annualised & EWMA volatility; beta,
  correlation, tracking error; historical, parametric, Cornish-Fisher and Monte Carlo
  (multivariate Student-t, Ledoit-Wolf covariance) VaR and CVaR at 95/99%, 1-day and 10-day;
  Kupiec POF backtest with Basel traffic light; max drawdown with recovery analysis; rolling vol,
  beta and VaR; correlation matrix, average correlation, diversification ratio; Sharpe, Sortino.
- **Deployment:** Render Blueprint for the API (free plan, Frankfurt), Vercel for the web app,
  GitHub Actions keep-warm ping, configurable CORS for deployed origins, "waking the risk engine"
  notice and automatic reconnection when the API is asleep or down.
- **Terminal UI:** keyboard-first command bar with autocomplete and history; four-panel layout
  (4/2/1, maximise); KPI strips, ECharts charts, dense tables, skeleton loaders; status bar with
  data source, last update, XETRA/NYSE session and version; "Not investment advice" footer.
