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

**Not done yet / next**
- Keep-warm ping: needs the `API_URL` repository variable (waiting for Mo's go-ahead).
- Live €STR risk-free rate (ECB) instead of a manual input.
- v0.2: stress testing (`STRS`).
