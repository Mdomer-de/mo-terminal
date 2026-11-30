# Build Log

Session-by-session record of what Mo asked for, the decisions he made, what Claude Code built,
and the problems solved along the way.

---

## Session 1 — 2026-11-30 · v0.1 foundation & core risk

**Mo asked for:** "Create a $100,000 terminal". Build M-O Terminal to the spec in `CLAUDE.md`.

**Decisions Mo made**
| Question | Options presented | Mo's choice |
|---|---|---|
| Toolchain | Claude installs Python 3.12 + Node LTS via winget / Mo installs manually | **Claude installs** |
| Session scope | v0.1 done properly / v0.1 + v0.2 stress tests / thin prototype of every code | **v0.1 done properly** |
| Price data | Live yfinance + offline fallback / live only | **Live + offline fallback** |

**Implementation choices made by Claude Code (for Mo to review)**
- Charts: **ECharts** (Apache-2.0, no on-screen attribution required). Rejected a popular
  finance-chart library because its license requires a third-party logo in the UI, which
  conflicts with the "no third-party brands" rule.
- Default benchmark **IWDA.AS** (EUR-listed MSCI World tracker) to match a global, EUR-based
  portfolio.
- Monte Carlo uses a **Student-t (5 df)** with **Ledoit-Wolf** shrinkage covariance rather than a
  plain normal with a sample covariance: fatter tails and a more stable matrix.
- Added beyond the roadmap: **Cornish-Fisher VaR**, **Kupiec backtest + Basel traffic light**,
  diversification ratio, Sortino, tracking error.
- License: **MIT** (draft; Mo to confirm).

**What was built**
- `engine/data`: portfolio model and CSV parser, currency inference, yfinance / snapshot /
  fallback / caching providers, cleaning and quality gates, EUR conversion, market sessions.
- `engine/risk`: volatility, EWMA, beta, VaR/CVaR (4 methods), backtesting, drawdown, rolling
  metrics, correlation, performance, one-call `build_risk_report`.
- `api`: FastAPI with typed pydantic schemas; endpoints `/api/risk`, `/api/security/{ticker}`,
  `/api/status`, `/api/portfolio/demo`, `/api/portfolio/parse`.
- `web`: terminal UI with command bar, four panels, eight function codes, status bar.
- Tests: 64 pytest tests (98% coverage, hand-checked reference values); 4 Playwright smoke tests.
- CI workflow, README, METHODOLOGY, CHANGELOG.

**Problems solved**
- Machine had no Python or Node → installed via winget with Mo's approval.
- yfinance bulk download failed for one ticker ("database is locked") → isolated its cache
  directory and added a per-ticker retry; tested with a stubbed downloader.
- Frankfurt and New York trading calendars differ → bridge gaps up to 5 days and document the
  asynchronous-close bias in betas.
- Pandas 3 deprecations and strict type-checking failures → fixed to pass `mypy --strict`.
- Browser blocked API calls when the dev server moved to port 3001 → API now accepts any localhost
  port in development.
- Next.js allows only one dev server per project → smoke tests run against a production build.
- Monospace font lacks the Greek ρ → labels say "corr".
- During Mo's review the API had stopped and the UI showed "Risk engine unreachable" with no
  recovery → panels now reconnect automatically every 5 s while the engine is down; the API's root
  address redirects to its documentation instead of a bare "Not Found"; an empty command line no
  longer shows an error.

**Deployment decisions (later in the session)**
| Question | Options presented | Mo's choice |
|---|---|---|
| How to put it online | A. GitHub only, results pre-computed nightly (no custom portfolios) / B. Vercel website + hosted live API | **B** |
| API host | Render (no card, sleeps after 15 min, 30–60 s wake) / Google Cloud Run (card required, fast wake) / Koyeb (card hold, acquisition uncertainty) | **Render** |

Built for deployment: `render.yaml` Blueprint, keep-warm GitHub Action, configurable CORS for the
Vercel URLs, a "waking the risk engine" notice after 6 s of loading. Measured the API at ~200 MB
peak memory against Render's 512 MB limit and capped maths-library threads to one.

**Went live**
- Mo created the GitHub, Render and Vercel accounts and approved publishing the repo publicly.
- Code: https://github.com/Mdomer-de/mo-terminal (CI green on all three jobs).
- Risk engine: https://mo-terminal-api.onrender.com (first full risk report ~11 s, LIVE data,
  numbers identical to the local run).
- Website: https://mo-terminal.vercel.app. Tested at desktop and phone size; on the phone the
  header wrapped and the footer overlapped, so the header now stays on one line and drops the
  desktop-only layout button and credit line on small screens.


---

## Session 2 — 2026-11-30 · review fixes: beta bias, ABOUT, labels, charts, status

**Mo asked for:** five fixes. (1) Beta, correlations and tracking error are biased by
non-synchronous closes (US vs. Amsterdam): add a daily / weekly / Dimson toggle, default weekly,
show SPY's beta before and after here and explain the bias in `METHODOLOGY.md`. (2) An `ABOUT` code
and a footer "Built by Mohammed Omer Khan · Built with Claude Code" with links to the repo and
`METHODOLOGY.md`. (3) "N days" → "N trading days". (4) Overlapping y-axis labels on the rolling VaR
and beta sub-charts under 800px. (5) `LAST UPD` empty on first load. Run all tests.

**Decisions Mo made**
| Question | Mo's choice |
|---|---|
| How to correct the closing-time bias | Toggle with three estimators: daily / weekly / Dimson |
| Default estimator | **Weekly** |

**Implementation choices made by Claude Code (for Mo to review)**
- **Dimson uses one lead *and* one lag**, not a lag alone. For US stocks against a European-listed
  benchmark the missing co-movement appears in the *next* day's benchmark return (a lead); a
  lag-only regression would leave the bias in place. This is Dimson's original (1979) form with
  k = 1.
- The toggle also drives **correlation to the benchmark, tracking error, the correlation matrix
  and rolling beta**, so every benchmark-relative number on screen uses the same estimator. The
  diversification ratio stays daily (documented limitation). VaR, volatility and drawdown are
  unaffected because they use the portfolio's own return series.
- The `RISK` beta tooltip shows all three estimates side by side, so the size of the bias stays
  visible whatever the toggle says.

**SPY beta to IWDA.AS, before and after** (live data, 2023-12-01 to 2026-11-30, 778 trading days)

| | Daily (before) | Weekly (new default) | Dimson |
|---|---|---|---|
| SPY | 0.53 (corr 0.42) | **1.05** (corr 0.88) | 1.21 (corr 0.91) |
| AAPL | 0.40 | 1.01 | 1.27 |
| MSFT | 0.54 | 1.02 | 1.10 |
| JPM | 0.58 | 1.03 | 1.27 |
| SAP.DE (same close as benchmark) | 1.03 | 1.28 | 0.99 |
| Portfolio | 0.68 | **0.93** | 0.97 |
| Portfolio tracking error | 11.3% | 7.8% | 7.1% |

An S&P 500 fund should have a beta near 1 to a world index that is about 70% US; the daily
estimate halved it.

**What was built**
- `engine/risk/market_sensitivity.py`: `BetaMethod` (`daily` / `weekly` / `dimson`), weekly
  compounding, Dimson lead/lag regression, lead/lag-adjusted covariance for correlation and
  tracking error. `correlation.py` and `rolling.py` follow the method.
- API: `beta_method` on `POST /api/risk` and `GET /api/security/{ticker}` (default `weekly`;
  invalid values → 422); `kpis.beta_by_method` in the report.
- Web: method toggle on `RISK`, `ROLL` and `CORR` (saved in the browser); `ABOUT` view; credit
  footer with links; "trading days" labels; size-aware rolling chart layout; `LAST UPD` fallback.
- Tests: an analytic model of the closing-time gap checks the three estimators against
  closed-form answers (daily 0.60, weekly 1.08, Dimson 1.20 for a true beta of 1.2); exact
  lead/lag and weekly-compounding cases; API tests for the toggle and validation.

**Problems solved**
- The new web app would crash against the *old* API (no `beta_by_method` field). Vercel can
  deploy before Render finishes, so the field is treated as optional.
- ECharts' responsive `media` option triggered a missing-component error in the trimmed build;
  the chart wrapper now passes the chart's real width and height to the option instead, which
  also handles short panels, the actual cause of the overlap.
- `LAST UPD` was empty until the engine had fetched data; the status bar now falls back to the
  report's timestamp and re-polls when a new report lands.
- First-draft weekly tests assumed compounding is linear (3× daily ≠ 3× weekly); rebuilt them on
  data with one move per week so the expected values are exact.

**Not done yet / next**
- Correlation heatmap: bottom axis labels clip in short panels (noticed during this session).
- Keep-warm ping: needs the `API_URL` repository variable (waiting for Mo's go-ahead).
- Live €STR risk-free rate (ECB); v0.2 stress testing (`STRS`).
