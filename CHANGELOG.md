# Changelog

All notable changes to M-O Terminal. Format: [Keep a Changelog](https://keepachangelog.com/);
versions follow the roadmap in `CLAUDE.md`.

## [0.2.3] — 2026-12-19 · V2·P3 (interactivity)

No change to any risk number.

### Added
- Function tabs under the command bar (`RISK VAR DD ROLL CORR`, plus `STRS` v0.3 and `PORT`
  v0.2.4 as labelled placeholders), with `F1` … `F7`.
- Command palette (`Ctrl+K` / `Cmd+K`): functions, `<function> <ticker>` for every ticker,
  lookback, beta method and layout. Accessible combobox (arrow keys, Enter, Esc).
- `PAIR A B`: rolling 63-day correlation and a daily-return scatter with its fitted line (slope,
  intercept, R²), computed in the browser and checked against numpy/pandas.
- Chips: VaR method / confidence / horizon on the VaR panel; lookback 1Y / 3Y / 5Y in the
  status bar.
- Linked views: tickers open in the next panel and highlight across panels; clicking a
  correlation cell opens `PAIR`; time-series charts share one crosshair.
- Panel history (`‹` button, `Alt+B`), drag-to-reorder (`Alt+Shift+←/→` from the keyboard),
  layout saved per browser.
- Tooltips with one-line definitions on KPI labels (hover and keyboard focus), from a single
  glossary filled in with the current lookback and method.
- Basis label on every risk KPI strip, e.g. `3Y · constant weights · €1.00M notional`.

### Changed
- Beta-method toggle uses the new chip control (arrow keys move between options).
- `HELP` lists the new shortcuts and shows the running version.

## [0.2.2] — 2026-12-19 · V2·P2 (market-clock hosting & nightly snapshots)

No change to any risk number.

### Added
- Nightly snapshot: at 22:15 Berlin time each weekday a GitHub Actions job builds the demo
  portfolio's five-year dataset, Monte Carlo VaR for 1Y/3Y/5Y and the next 30 days of XETRA
  and NYSE holidays, validates it and publishes it to the data-only branch `snapshot-data`.
  The site serves it at `/data/snapshot.json`.
- Market clock in the browser: XETRA and NYSE open/closed/holiday status, computed in each
  exchange's own time zone.
- Committed fallback snapshot (`web/public/data/snapshot.fallback.json`), used when the
  nightly one is unavailable.
- Engine status in the status bar: `STANDBY`, `WORKING`, `WAKING ENGINE… 12s`, `ONLINE`,
  `OFFLINE`.

### Changed
- Outside market hours the demo portfolio opens from the snapshot with no engine request.
  While a market is open it shows the snapshot instantly and switches to live data when it
  arrives. Custom portfolios and single-ticker views always use the engine.
- The status bar no longer polls the engine every 30 seconds (that kept waking it up). The
  data stamp reads e.g. `SNAPSHOT · markets closed · as of 2026-12-18 21:15 UTC`.
- Keep-warm runs Mon–Fri 08:30–22:30 Berlin time, correct in summer and winter, with the API
  address in the workflow (it previously needed a repository variable that was never set, so
  it never ran).
- CI skips the `snapshot-data` branch; strict type checks now cover `scripts/`.

## [0.2.1] — 2026-12-19 · V2·P1 (speed & data architecture)

No change to any risk number (proven by the regression lock).

### Added
- Risk maths in the browser (`web/lib/quant/`): every metric except Monte Carlo VaR is
  recomputed locally when you change lookback, beta method, notional or risk-free rate. No
  network request; 8–40 ms per recompute.
- `POST /api/dataset`: five years of clean EUR prices for a portfolio, downloaded once.
- `POST /api/mc`: Monte Carlo VaR/CVaR (50,000 Student-t scenarios), cached by a SHA-256 hash
  of the request. The VaR table shows "computing…" until it arrives.
- Cross-check: the browser maths must match the Python engine within 1e-6 (relative) on every
  output; runs in CI on every push.

### Changed
- The engine cleans a portfolio once over five years and slices it for 1Y/3Y/5Y (identical
  results to v0.1, verified for every output).
- Lookback is 1, 3 or 5 years (2 and 4 removed); a saved 2 or 4 moves to 3 or 5.
- While a release is deploying, the web app retries automatically if the engine does not have
  a new endpoint yet.

## [0.1.1] — 2026-12-19 · V2·P0 (groundwork for v0.2)

No change to any risk number.

### Added
- Regression lock: every v0.1 output (KPIs, VaR table, backtests, holdings, correlations,
  drawdown, histogram, all time series) for 1Y/3Y/5Y × daily/weekly/Dimson beta is compared
  with a golden file on frozen prices at 1e-6, so later releases cannot move a number by accident.
- Test that the engine, `pyproject.toml` and the web app carry the same version.

### Changed
- Roadmap renumbered: v0.2 adds the Portfolio page (`PORT`, arriving in v0.2.4); stress
  testing moves to v0.3, factor models v0.4, portfolio construction (`OPT`) v0.5,
  backtesting v0.6, reporting v0.7, intelligence v0.8.
- v0.2 ships phase by phase as v0.2.1 – v0.2.6.
- Status bar version falls back to the web app's own version while the engine is loading.
- Browser test server gets a higher rate limit (production limit is unchanged and tested).

## [0.1.0] — 2026-11-30 — v0.1 Foundation & core risk

### Security
- Rate limiting (slowapi): 30 requests/minute per visitor IP across the API, keyed on Cloudflare's
  `CF-Connecting-IP`; `/api/health` exempt; 429 responses carry `Retry-After` and the web app
  retries automatically.
- Input limits: max 50 holdings (API and CSV), CSV ≤ 100 KB, request bodies ≤ 256 KB (413).
- Error messages quote at most 20 characters of user input.
- CORS restricted to `https://mo-terminal.vercel.app` (secure default in code; localhost only
  with `MO_CORS_ALLOW_LOCALHOST=1`). Vercel preview URLs are no longer allowed.
- Security headers on the web app via `web/vercel.json`.
- Git history scanned for committed secrets: none found.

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
