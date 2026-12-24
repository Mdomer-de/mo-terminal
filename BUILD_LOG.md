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

---

## Session 3 — 2026-11-30 · security pass

**Mo asked for:** (1) scan the full git history for committed secrets and report any so he can
rotate them; (2) rate limiting (~30 requests/minute per IP, e.g. slowapi) and input limits (max 50
holdings, max 100 KB CSV); (3) confirm uploaded CSVs are processed in memory only, never stored or
logged; (4) restrict CORS to `https://mo-terminal.vercel.app`; (5) security headers in
`vercel.json`; log everything and run the tests.

### 1. Secret scan: nothing to rotate
- Scanned all 3 commits on every branch/tag on GitHub (only `main` exists) for: secret-like file
  names (`.env`, keys, certificates, credentials, local settings); provider key formats (AWS,
  Google, GitHub, OpenAI-style, Stripe, Slack, Render, private-key blocks);
  `key/secret/password/token = "…"` assignments; and any long high-entropy string.
- **Result: no secrets found.** The only env file ever committed is `.env.example`, which holds
  non-secret settings (data mode, CORS, the local API URL). The project uses no API keys yet;
  `.env*` files and `.claude/settings.local.json` are git-ignored.

### 2. Rate limiting and input limits
| Control | Setting | Where |
|---|---|---|
| Rate limit | 30 requests/minute per visitor IP, shared across all endpoints, moving window | `api/security.py` (slowapi, MIT) |
| Exempt | `/api/health` (Render health checks, keep-warm ping) | |
| Visitor IP | `CF-Connecting-IP` header | Render serves the API through Cloudflare (`Server: cloudflare`, `CF-RAY` in responses); Cloudflare overwrites this header, so a client cannot fake its IP |
| Holdings | max 50 | engine (`MAX_HOLDINGS`) and API schema |
| CSV | max 100 KB | API schema, plus an instant check in the browser |
| Any request body | max 256 KB → 413, enforced before the body reaches the app (also for streamed uploads without a declared size) | `BodySizeLimitMiddleware` |

- Why `CF-Connecting-IP`: Render's documentation does not settle which header carries the real
  client IP, and community reports say `X-Forwarded-For` can be spoofed. Keying on the wrong
  header would either let anyone dodge the limit or put every visitor in one shared quota.
- The web app shows "Too many requests … wait a minute" and retries such panels automatically
  after 20 s. Validation errors now show the actual reason (e.g. "the maximum is 100 KB").
- Normal use is far below the limit: loading the terminal makes about 5 requests.

### 3. CSV handling: audit result
- **Browser:** the file is read into memory, sent once to `POST /api/portfolio/parse`, then
  dropped. Only the parsed tickers and weights are kept, in the user's own browser
  (`localStorage`), when they press APPLY.
- **API:** parsed from an in-memory string (`io.StringIO`) and discarded. Nothing writes request
  bodies to disk, and nothing logs them: the only logger call records tracebacks of unexpected
  errors, and the server's access log records method, path and status. A test uploads a marker
  ticker and confirms it never appears in the logs.
- **Error messages** quote at most 20 characters of user input, so a malformed upload is never
  echoed back in full.
- **Caveat:** the ticker symbols in a portfolio are sent to Yahoo Finance to fetch prices, held
  in an in-memory price cache for up to 15 minutes, and the price library keeps a small on-disk
  ticker → time-zone lookup (`.cache/yfinance/tkr-tz.db`). Render's free-plan disk is wiped on
  every deploy and restart. Weights and file contents are never stored.

### 4. CORS
- Browsers may call the API only from `https://mo-terminal.vercel.app`. This is the default in
  code, so it holds even if the Render environment were misconfigured; `render.yaml` also sets it
  explicitly. The old Vercel-preview pattern was removed from both code and config.
- Local development opts in with `MO_CORS_ALLOW_LOCALHOST=1` (set in `.claude/launch.json` and the
  Playwright config).
- Trade-off: Vercel *preview* deployments can no longer reach the API.
- Note: CORS only stops *other websites* from using the API through a visitor's browser. Anyone
  can still call it directly (curl, scripts); the rate limit covers that.

### 5. Web security headers (`web/vercel.json`)
`X-Frame-Options: DENY` (no embedding, which prevents clickjacking) · `X-Content-Type-Options:
nosniff` · `Referrer-Policy: strict-origin-when-cross-origin` · `Strict-Transport-Security:
max-age=63072000; includeSubDomains; preload` (same as Vercel's default, now explicit) · added
`Permissions-Policy` blocking camera, microphone, location, payment and USB access.

### Tests
- New: rate limit (31st request → 429, per-IP buckets, health exempt, 429 readable by the web
  app), IP-key selection, CSV > 100 KB, body > 256 KB (declared and streamed), 51 holdings,
  truncated error echo, CSV never logged, CORS allow/deny including preview and look-alike
  domains.
- Totals: 92 Python tests (97.5% coverage), 6 browser tests, lint and strict type checks: all
  pass.

### Problems solved
- FastAPI turned the body-size middleware's "too large" signal into a generic 400 for streamed
  uploads. Redesigned the middleware to read the body itself, up to the cap, before the app runs.
- slowapi has no type hints, which broke `mypy --strict`; wrapped its exemption in a single typed
  helper.

### Verified on the live site (after deploy, commit `44647d0`, CI green)
| Check | Result |
|---|---|
| Web headers | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS, `Permissions-Policy` all served |
| CORS | `https://mo-terminal.vercel.app` allowed; a preview URL, `mo-terminal.vercel.app.evil.com`, `localhost` and an unrelated site all refused |
| 51 holdings | 422 "Portfolio has 51 holdings; the maximum is 50." |
| 104 KB CSV | 422 "CSV is 102 KB; the maximum is 100 KB." |
| 300 KB body | 413 "Request too large (limit 256 KB)." |
| Long malformed cell | error quotes only the first 20 characters |
| Rate limit | blocked with 429 + `Retry-After: 60` after 27 requests in a fresh minute (30 locally; the likely reason for the gap is that the limit is per *public* IP, so other devices on the same network with the terminal open share the quota through their status polling) |
| Spoofing | fake `CF-Connecting-IP`: refused by Cloudflare (403); fake `X-Forwarded-For`, `True-Client-IP`, `X-Real-IP`, `Forwarded`: still 429. The limit cannot be dodged with forged headers |
| Health check | stays 200 while the client is blocked |
| Recovery | normal access again after the one-minute window |

### Not done yet / next
- A Content-Security-Policy header (needs care with Next.js inline scripts).
- Several users behind one office or university network share one 30/minute quota.

---

## Session 4 — 2026-11-30 — Personal-data protection

### What Mo asked for
"Are my details safe?" A check of what the public repository reveals about Mo, then
**maximum protection** (Mo's choice between "hide it from now on" and "also scrub the past").

### Findings
- No secrets, keys or personal files anywhere in the code or its history (scan from Session 3).
- Mo's personal email address was stored in the author and committer fields of all 5 public
  commits. Anyone can read those fields, so the address was exposed to spam and phishing.

### What was built
- This repository now commits under GitHub's private "noreply" address, never a personal one.
- All 5 past commits rewritten to the noreply address. The files are byte-for-byte identical
  (checked with a tree diff); only the author/committer fields and commit IDs changed.
  New IDs: `4e8cec6` (v0.1), `fe408f9`, `9cfb454`, `44647d0` (security pass), `c8fa23d`.
- History force-pushed to GitHub; the live site and API redeployed from the rewritten commits.

### Mo's account-level steps (done by Mo)
- GitHub → Settings → Emails: email set to private (done 2026-12-03).
- Two-factor authentication turned on (done 2026-12-19).

### Limitations, stated honestly
- GitHub may keep the old commits reachable by their exact old ID until it garbage-collects
  them; GitHub Support can purge them on request.
- Anyone who cloned or archived the repository before the rewrite still has the old copy.

---

## Session 5 — 2026-12-19 — v0.2 plan and Phase 0 (regression lock)

### What Mo asked for
A v0.2.0 brief: make the terminal instant and clickable, add a Portfolio page (allocation,
P&L, what-if simulator with Sparplan), market-clock hosting (live in trading hours, instant
snapshot otherwise), a premium design pass and a real risk-free rate in Sharpe/Sortino. Plan
first, then build phase by phase with tests, a commit and a plain-English summary per phase.
v0.1 risk numbers must not change unless a fix says so.

### Decisions Mo made
| Question | Mo's decision |
|---|---|
| When is the €1M "invested"? | Fixed inception at the start of the 5-year history (editable), independent of the 1Y/3Y/5Y risk lookback |
| Whole or fractional shares? | Fractional, bought exactly at target weights; buy-and-hold, so weights drift |
| Risk-free rate | €STR (ECB Data Portal), period average over the lookback |
| Where the nightly snapshot lives | Data-only branch overwritten nightly, served under the site's own address; no Vercel deploys for that branch |
| Roadmap | Shift all later versions by one: v0.3 STRS, v0.4 FCTR, v0.5 OPT (renamed from PORT), v0.6 BTST, v0.7 RPT, v0.8 INTL. `PORT` now opens the Portfolio page |
| Fonts | IBM Plex Mono for numbers + IBM Plex Sans for labels |
| Sparplan | Monthly buy at the 1st trading day's close; no costs in v0.2 |
| Added at approval | Basis label next to every headline number ("3Y · constant weights · €1M notional" vs "since <date> · buy-and-hold"); snapshot job keyed on the Berlin hour and idempotent; committed fallback snapshot so previews work; next 30 days of XETRA/NYSE holidays in the snapshot |

### Phase 0 — what was built
- Tagged `v0.1.0` (it had never been tagged) and started work on the `v0.2` branch, so the
  live site stays untouched until release.
- Froze the test dataset (`tests/fixtures/prices_2026-11-30.csv`, a copy of the snapshot the
  nightly job will later overwrite).
- Regression lock: `tests/engine/test_regression_v01.py` rebuilds the v0.1 report on the frozen
  data for 1Y/3Y/5Y × daily/weekly/Dimson and compares **every** output (KPIs, VaR table incl.
  seeded Monte Carlo, backtests, holdings, correlations, drawdown, histogram, time series) to a
  golden file at 1e-6 relative. Headline values asserted explicitly (3Y window 2023-12-01 →
  2026-11-30): portfolio weekly beta 0.9328 (daily 0.6832, Dimson 0.9742), SPY weekly beta
  1.0461, historical VaR 95% 1D 1.275%, Sharpe 1.4711 / Sortino 2.1506 at 0% risk-free.
  A deliberate 2-in-a-million change to VaR is caught.
- Roadmap renumbered in CLAUDE.md, README, METHODOLOGY and the terminal's function list.
- Tests: 103 Python (97.5% coverage), 6 browser tests, lint and strict types: all pass.

### Release v0.1.1 (V2·P0) — release strategy changed
Mo changed the release strategy: instead of one v0.2.0 release at the end, **each phase ships
to production on its own** once its checks pass and he has approved a summary and preview.

| Phase | Version |
|---|---|
| Phase 0 — groundwork | v0.1.1 |
| Phase 1 — speed & data architecture | v0.2.1 |
| Phase 2 — market-clock hosting | v0.2.2 |
| Phase 3 — interactivity | v0.2.3 |
| Phase 4 — Portfolio page | v0.2.4 |
| Phase 5 — €STR risk-free rate | v0.2.5 |
| Phase 6 — design pass (completes v0.2) | v0.2.6 |

Rules Mo set: each release is self-contained (no half-built feature visible in production;
feature flags where needed); version bumped in the status bar, `pyproject.toml` and
`package.json`; a CHANGELOG entry and a BUILD_LOG entry labelled "vX (V2·Pn)" per release.
Stress testing starts at v0.3.0.

What went into v0.1.1: the Phase 0 work above, plus the version bump, a test that keeps the
three version numbers in step, the `PORT` label set to "arrives in v0.2.4", and the status bar's
fallback version now read from the web app instead of being hard-coded.

### Release v0.2.1 (V2·P1) — Phase 1: speed and data architecture
- **One canonical dataset.** `engine/data/dataset.py` downloads and cleans a portfolio once
  over five years, then slices it for 1Y/3Y/5Y. The regression lock now runs every golden case
  twice, through the v0.1 pipeline and through the sliced dataset: all 18 match exactly.
- **New API endpoints.** `POST /api/dataset` returns the clean EUR prices at full precision.
  `POST /api/mc` runs Monte Carlo VaR, the one heavy job left on the server. Both share one
  cached dataset per portfolio (15-minute TTL, LRU), and Monte Carlo results are cached by a
  SHA-256 hash of the request. Same caps as before (≤ 50 holdings, body size, rate limit);
  lookbacks are now limited to 1/3/5 years; portfolios are never logged (tested).
- **Risk maths in the browser.** `web/lib/quant/` is a TypeScript port of every v0.1 metric
  except Monte Carlo. The web app downloads the dataset once and recomputes the report locally.
  Toggles make **no network request**, and the Monte Carlo rows show "computing…" until the
  server answers.
- **Cross-check.** Vitest (MIT licence) compares the browser report with the engine's golden
  reports: every value, 9 lookback × method cases, plus numpy/scipy reference values for the
  statistical building blocks. Tolerance: 1e-6 relative with a 1e-9 absolute floor, documented
  in METHODOLOGY.md. Deliberately breaking the quantile formula fails 10 of 16 tests.
  `tests/engine/crosscheck.py` writes the shared input file, and pytest fails if it is stale.
  CI now runs the cross-check on every push.
- **Speed.**
  - The first port took 150–190 ms per five-year report, over the 100 ms budget. The rolling
    VaR and the backtests re-sorted 250 days for every day. They now use one sliding sorted
    window, which is mathematically identical.
  - Now 3–38 ms per report (default 3Y weekly: 25 ms). In the browser, measured by the new
    Playwright test: 23–26 ms per toggle.
  - First live load (5-year download from the data source): about 9 s locally. Phase 2's
    nightly snapshot removes this wait outside market hours.
- **Small changes.**
  - The lookback setting offers 1/3/5 years, as the brief specifies; v0.1 also allowed 2 and
    4. A saved 2 or 4 moves to the next offered value (3 or 5).
  - `@types/node` aligned with CI's Node 22, which Vitest requires.
- **Tests.**
  - 127 Python tests, 98% coverage; 16 cross-check tests; 8 browser tests, including the new
    speed test and a Monte Carlo test.
  - Lint and strict types pass.
- **Problem solved in CI.** The check that keeps the cross-check file current first compared it
  byte for byte. numpy/scipy give results that differ in the last binary digit on Linux (CI)
  and Windows (local), so it failed in CI. The price data is still compared exactly; the
  reference values are now compared at one part in a trillion (relative only, so a 1e-9
  change is still caught).
- **CI:** all three jobs green. Browser recompute measured in CI: 8–12 ms per toggle.
- **Release safety.** On merge, Vercel usually finishes deploying before Render, so for a few
  minutes the new website could call an endpoint the old API does not have yet. The website now
  treats that "not found" as "engine is being updated" and retries every 15 seconds.

### Releases shipped — v0.1.1 and v0.2.1 (2026-12-19)
Mo approved both releases ("Release both").
- **v0.1.1:** merged and tagged. CI and Vercel were green, but the **Render deploy failed**
  after 16 minutes, and its email did not include the log. Render kept serving the previous
  API (0.1.0), so the live site was never down.
  - Diagnosis: the API code had not changed apart from the version number. A fresh install
    exactly like Render's (newest library versions) installs, starts in 5 s, passes all 104
    tests and uses 160 MB of the 512 MB limit, so the cause was outside our code.
  - Fix: Mo redeployed manually from the Render dashboard, and the API reported 0.1.1 at
    09:47 UTC.
- **v0.2.1:** merged and tagged. CI, Vercel and Render all green within 3 minutes; the live
  API reports 0.2.1. Live check on the production site:
  - the dataset loaded (8.8 s, live data) and Monte Carlo arrived 3.7 s later;
  - switching the beta method recomputed in 29 ms with no server request.
- **Lesson for the next releases:** Render can fail without telling us why. Each release
  is confirmed by the live API reporting the new version, not by the merge alone. Mo
  will redeploy from the dashboard if Render stalls.

## 2026-12-19 — Release v0.2.2 (V2·P2): market-clock hosting & nightly snapshots
**Mo asked for:** Phase 2 and Phase 3 in one go, reporting back once both are finished. He
also approved a standing rule: Claude Code sets its own effort level per phase (Medium here,
High for the Portfolio page and hard bugs) and says so in one line. The rule is in CLAUDE.md.

**Built**
- **Nightly snapshot.** A GitHub Actions job runs at 22:15 Berlin time on weekdays. It builds
  the demo portfolio's five-year dataset, Monte Carlo VaR (1Y/3Y/5Y) and the next 30 days of
  exchange holidays, validates the file and publishes it as the only commit on the
  `snapshot-data` branch.
  - Two cron times (20:15 and 21:15 UTC) cover summer and winter time; only the run that
    lands in the 22:xx Berlin hour proceeds, as Mo specified.
  - Idempotent: if today's snapshot is already published, the job stops.
  - Validation rejects a wrong schema, missing tickers, ragged price series, missing Monte
    Carlo or holidays, and a last price more than four days old.
  - Holidays come from `exchange_calendars` (Apache-2.0, licence checked), used only by the
    builder, so the API's install is unchanged.
- **Serving.** A Vercel rewrite serves the file at `/data/snapshot.json` on the site's own
  address. Vercel is told never to build `snapshot-data` (in `vercel.json` and inside the
  published commit itself); CI skips it too.
- **Fallback.** `web/public/data/snapshot.fallback.json` is built from the frozen test prices
  and committed. A test fails if it goes stale.
- **Browser.**
  - The market clock computes XETRA/NYSE open, closed or holiday in each exchange's time zone.
    It is tested for summer time, winter time and the weeks when the US and Europe switch
    clocks on different dates.
  - Markets closed: the demo opens from the snapshot with no engine request.
  - Markets open: the snapshot shows instantly and live data replaces it when it arrives.
  - Custom portfolios and `DATA <ticker>` always go to the engine.
- **Status bar.** Shows the engine state (`STANDBY` / `WORKING` / `WAKING ENGINE… 12s` /
  `ONLINE` / `OFFLINE`), the data stamp ("SNAPSHOT · markets closed · as of …") and
  `HOLIDAY` on exchange holidays.

**Problems found and solved**
- **Keep-warm had never run.** It needed a repository variable that was never set. The API
  address is public, so it now sits in the workflow, with a Berlin-time window (08:30–22:30).
- **The status bar kept waking the engine.** It polled the engine every 30 seconds for the
  market status and version, so every visitor woke the free-tier API. Market status is now
  computed in the browser, and the version is built into the site.
- **Clock read during server rendering.** The first version of the market-clock hook read
  the clock during server pre-rendering, which Next.js flags. It now reads the clock after
  the page loads.

**Measured (local):**

| Path | Requests | Engine |
|---|---|---|
| Closed market | One 7 ms request for the snapshot | Stays on STANDBY |
| Stale fallback | Snapshot first, then live data in 2.1 s and Monte Carlo 56 ms later | Woken |

**Tests**
- Python: all pass, 98% coverage. 11 new snapshot tests: holidays checked against the
  published calendars, validation, the fallback staying current, freshness.
- Vitest: 24 tests (market clock, snapshot, engine status).
- Playwright: 11 tests, 3 new. Each fixes the browser clock: a closed market makes no engine
  request; Christmas shows HOLIDAY; an open market fetches live data.

**Limitations (documented in README):**
- GitHub starts scheduled jobs late and pauses them after 60 days without activity.
- The first nightly snapshot appears only after release (scheduled jobs run from `main`).
- Early closes are not modelled.

## 2026-12-19 — Release v0.2.3 (V2·P3): interactivity
**Mo asked for:** Phase 3 straight after Phase 2, in the same session, at Medium effort.

**Built**
- **Function tabs** for the active panel, with `F1` … `F7`. `STRS` (v0.3) and `PORT` (v0.2.4)
  show a labelled "arrives in …" card, so nothing half-built is visible. A tab keeps the
  panel's ticker when the new function accepts one.
- **Command palette** (`Ctrl+K`), built in-house as an accessible combobox. It searches
  functions, every `<function> <ticker>` combination, and settings (lookback, beta method,
  layout); typed words match in any order ("var sie" finds `VAR SIE.DE`).
- **`PAIR A B`**, a new function. It shows the rolling 63-day correlation and a scatter of
  daily returns with the fitted line (slope, intercept, R²). Computed in the browser and
  checked against numpy/pandas at 1e-12.
- **Chips**, one control used everywhere: VaR method / confidence / horizon, lookback in the
  status bar, and the beta-method toggle. The selected VaR leads the KPI strip, its table row
  is highlighted, and the distribution chart marks it.
- **Linking.**
  - A ticker click opens that ticker in the *next* panel, so the panel you clicked keeps its
    view (as Mo approved in the plan).
  - Hovering a ticker highlights it in every table and fades the rest of the correlation
    heatmap.
  - Clicking a correlation cell opens `PAIR`.
  - The performance, drawdown, rolling and pair charts share one crosshair.
- **Panels.** Each panel keeps its history (back with `‹` or `Alt+B`). Panels reorder by
  dragging the title bar or with `Alt+Shift+←/→`. The layout is saved per browser under a
  versioned key and checked on load.
- **Tooltips and basis labels.** A single glossary (`web/lib/glossary.ts`) supplies one-line
  definitions that name the current lookback and estimator. Every risk KPI strip states its
  basis ("3Y · constant weights · €1.00M notional"), as Mo asked at plan approval.

**Decision made in the build (flag if you disagree):** the plan listed six tabs. I added `DD`,
because it already exists and belongs with the other risk views, so the tabs run `F1` … `F7`.
`Alt+1…4` keeps its v0.1 meaning (choose panel), so tabs use F-keys and the palette only.

**Problems found and solved**
- **Saved layout lost on reload.** In development React runs start-up effects twice, so the
  save step wrote the default layout over the saved one before it was read. Saving now waits
  until the saved layout has been restored. A browser test reloads the page to prove it.
- **PAIR vs the matrix.** The pair's daily correlation (SAP/SIE 0.28) differed from the
  matrix (0.35, weekly). That is the closing-time effect, not a bug. PAIR now shows both
  figures side by side.

**Tests**
- Vitest 32: pair maths, layout history / move / saved-layout validation, the PAIR command.
- Playwright 18, 7 new: tabs and F-keys, palette, ticker link → next panel → reload → back,
  PAIR, VaR chips, panel move, tooltip on keyboard focus.
- Python suite unchanged and green.

## 2026-12-19 — v0.2.2 and v0.2.3 shipped
Mo approved both ("Release both"). `main` fast-forwarded to `v0.2` and tagged `v0.2.2` (5ae7980) and
`v0.2.3` (638dbc8). CI is green on main, Vercel is green, and Render reports 0.2.3. The nightly
snapshot job was run once by hand. It published `snapshot-data`, which triggered no Vercel deploy,
and the site now serves it at `/data/snapshot.json`. Checked on the live site on a Saturday:
- one request, for the snapshot;
- engine on STANDBY;
- status bar reads `SNAPSHOT · markets closed`.

## 2026-12-19 — Release v0.2.4 (V2·P6): design pass
**Mo asked for:** the design pass (Phase 6) before the Portfolio page, at Medium effort.

**Decisions Mo made**
- **Design before the Portfolio page.** The Portfolio page is then built in the final style
  once, not restyled later. The order is renumbered: v0.2.4 design, v0.2.5 Portfolio page,
  v0.2.6 €STR. CLAUDE.md, the plan and the PORT tab label were updated.
- **Effort: Medium** for design, per the effort rule in CLAUDE.md.

**Design choices** (within the brief's fixed colours and fonts)
- **Amber means "you are here".** It marks the prompt, the active panel, the selected tab, chip
  or VaR figure, and keyboard focus, and nothing else. A browser test fails if amber text
  appears anywhere else. Section titles, heatmap cells, histogram bars and table figures were
  amber before.
- **The command bar is the one bold element:** taller, a 14 px input, an amber prompt and cursor.
  The rest stays quiet.
- **Words and numbers.** Labels are IBM Plex Sans in sentence case; figures, codes and tickers
  are IBM Plex Mono.
- **Chart colours do jobs.**
  - The subject is white and the benchmark grey, dashed.
  - Other series use a fixed order (blue, magenta, violet, aqua). It was chosen by running a
    colour-blindness validator: the first order tried failed, because magenta and aqua look the
    same to deuteranopes.
  - Red means a loss.
  - The correlation heatmap runs magenta (negative) to grey (zero) to blue (positive).
- **One axis per chart.** The `DATA` price chart had two price scales (local and EUR) on one
  plot. It now shows one at a time, with a switch.

**Problems found and solved**
- **The 4/8 px grid was off by 25%.** The page set the root font size to 12 px, so every Tailwind
  spacing and breakpoint was 75% of its name (`p-2` = 6 px, "1024 px" breakpoint = 768 px). The
  root is back at 16 px; the 12 px text size moved to `body`.
- **Charts never used Plex Mono.** Next.js registers the font under a generated name, so
  `"IBM Plex Mono"` silently fell back to the system font. The chart wrapper now reads the
  real name at runtime.
- **The global focus ring beat Tailwind's `outline-none`.** CSS outside a layer wins over
  Tailwind's utility layer. It is now in the base layer.
- **Stale test build.** Turbopack's build reused an old `globals.css` while the dev server shared
  the `.next` folder, so the browser tests ran against the old colours. The new amber test caught
  it. Fixed by clearing `.next` before building; worth remembering when tests "pass" on old styles.
- **The first figure flashed.** A KPI changing from "—" to its first value counted as a change.
  Only a change from one figure to another flashes now.

**Tests**
- Vitest 63: 31 new contrast checks (every text token on every surface ≥ 4.5:1, series ≥ 3:1).
- Playwright 25, 7 new:
  - 375 / 768 / 1280 / 1920 px: 1, 2, 4 and 4 panels, no sideways scroll, no console errors;
  - the boot line;
  - reduced motion;
  - amber only where something is selected.
- No risk number changed. The Python suite is unchanged and green.

## 2026-12-19 — v0.2.4 shipped
Mo approved ("Release v0.2.4"). `main` fast-forwarded to `v0.2` and tagged `v0.2.4` (2da4b46).
CI is green on main, Vercel is green, and Render reports 0.2.4. Checked on the live site:
- the new tokens are live (amber `#FFB000`, background `#0A0C0F`);
- only the snapshot was requested and the engine stayed on STANDBY;
- the status bar reads v0.2.4;
- no console errors.

## 2026-12-19 — Release v0.2.5 (V2·P4): Portfolio page
**Mo asked for:** the Portfolio page, at High effort ("Yes, start v0.2.5 at High effort").

**Decisions Mo made earlier (applied here)**
- **Inception:** €1,000,000 invested at the start of the five-year history, editable, independent
  of the 1Y/3Y/5Y risk lookback.
- **Shares:** fractional, bought at target weights, then held (weights drift).
- **Savings plan:** buys at the close of the first trading day of each month, no costs, labelled.
- **Basis labels:** Portfolio KPIs say `since <date> · buy-and-hold`; the risk pages keep
  constant weights; METHODOLOGY §9 explains why both exist.

**My own choices (flag if you disagree)**
- **A page, not a panel.** `/portfolio` with a `TERMINAL | PORTFOLIO` switch. `PORT`, `F7` and
  `PF` open it. Settings and data are shared, because the providers moved into the root layout.
- **Positions in the browser, what-if on the engine.** Positions use the same five-year dataset as
  the risk pages, so they are instant and work from the snapshot. The simulator needs up to ten
  years of prices, so it runs at `POST /api/whatif`, cached by a hash of its inputs.
- **Two returns for a savings plan.**
  - Money-weighted (XIRR) answers "what did *I* earn?".
  - Time-weighted answers "how did the *portfolio* do?".
  - Drawdown and worst month use the time-weighted index, so a deposit cannot hide a fall.
- **Classification table.** `data/securities.csv` (64 curated tickers). Anything else shows
  "Unclassified" rather than a guess. Funds get neutral descriptions, without fund-brand names.
- **A fifth chart colour.** Orange `#D9782D` was added for the donut after the colour-blindness
  validator rejected two other candidates. Beyond five groups, the rest fold into a grey "Other".

**Problems found and solved**
- **XIRR reference value.** The published spreadsheet example gives 37.3362535%. The exact root,
  confirmed with an independent solver, is 37.33625335%: spreadsheets stop iterating at about
  1e-8. The test checks both, each at its own precision.
- **A test that proved nothing.** The first "bisection fallback" test still converged by Newton,
  and coverage showed the fallback never ran. It was replaced by a real case: losing half the money
  in 30 days makes Newton overshoot below −100%. A second case has no possible rate and must say so.
- **Deep link lost in development.** Opening `DATA SIE.DE` from a table row ran the command, then
  React's development double-run restored the layout without it. Now Next's search-params hook
  handles it after the layout is restored, and the URL is cleaned. Running it twice is harmless.
- **Live data arriving after the snapshot** left the what-if dates on the snapshot's range. The
  form now resets to the data's dates when the latest close changes.
- **Routine data notes** (bridged holidays) flooded the what-if results. Only warnings and errors
  show there now.
- **A third-party data vendor's name** in the holdings editor's help text was removed (CLAUDE.md
  rule: no brand names in the UI).

**Checks**
- Python: ruff, format and mypy (strict) are clean; 170 tests pass with 98% coverage. New tests:
  - XIRR: published example, exact root, leap years, deep losses, bisection fallback, no-rate case;
  - positions and the what-if worked out by hand;
  - API: validation, the ten-year cap, caching, a late start and the no-logging privacy check.
- Browser maths: the positions port matches the engine to 1e-6 on every field. 81 Vitest tests.
- Playwright: 32 tests, 7 of them new:
  - basis label and totals;
  - allocation filter;
  - sorting;
  - row → `DATA` in the terminal; `PORT`, `F7` and `PF` → the Portfolio page;
  - what-if validation and a real engine run;
  - a 375 px phone with no console errors.
- No risk-page number changed: the v0.1 golden regression tests are unchanged and green.

## 2026-12-19 — v0.2.5 shipped
Mo approved ("Release v0.2.5"). `main` was fast-forwarded to `v0.2` and tagged `v0.2.5` (70087f2).
- CI is green on main (all three jobs) and Vercel is green; Render reports 0.2.5.
- The snapshot workflow was run by hand, so the live snapshot carries the new sector data without
  waiting for tonight. The site served it about five minutes later, once its cache expired.

Checked on the live site:
- `/portfolio` loads from the snapshot with the basis `since 2021-12-20 · buy-and-hold`.
- Sectors are classified and all 12 holdings are listed.
- A what-if run on the production engine (€10,000 plus €500 a month) returned an XIRR of 18.24%,
  against 12.87% for the benchmark, matching the local run.
- The status bar reads v0.2.5, with no console errors.

## 2026-12-23 — Release v0.2.6 (V2·P5): €STR risk-free rate, completes v0.2
**Mo asked for:** the remaining phases today, to complete v0.2. Effort High: Mo wants the free
extra usage (until 4 January) put to good use.

**Decision Mo made earlier (applied here):** €STR from the ECB, averaged over the lookback, as the
risk-free rate in Sharpe and Sortino, with an optional manual rate.

**Before and after** (demo portfolio, frozen 2026-11-30 data; the only numbers that change)

| Lookback | Average €STR | Sharpe before → after | Sortino before → after |
|---|---|---|---|
| 1Y | 2.10% | 0.95 → 0.80 | 1.46 → 1.22 |
| 3Y | 2.70% | 1.47 → 1.28 | 2.15 → 1.85 |
| 5Y | 2.18% | 1.12 → 0.98 | 1.68 → 1.46 |

**My own choices (flag if you disagree)**
- **The 0% results stay locked.** The v0.1 golden file is untouched, and the €STR values are locked
  next to it. That proves the rate is the only thing that changed.
- **Old settings move over.** A saved 0% was the old default, so it becomes €STR. A rate someone
  typed in stays as a manual rate.
- **The rate is visible.** The Sharpe tooltip gives the rate and period, `DATA` shows the latest rate,
  the averages and the source, and the KPI itself shows "€STR 2.7%" when its panel is wide enough
  (in the four-panel layout that part is cut off).

**Problems found and solved**
- **The ECB's server is slow and erratic.** The same small request took 9 to 15 seconds, or hung for
  over a minute. The first design would have made users wait for it. Now the API answers from
  the rates it holds (first a copy saved in the repository) and refreshes them in the background.
  In a live test the first answer took under 0.1 s, the ECB data arrived 4.6 s later, and both
  matched.
- **Longer waits did not help.** A 60-second timeout still hung, so the client makes four attempts of
  25 seconds each.
- **A test browser crash.** Lighthouse's tab crashed once on the terminal page. 40 fresh loads gave no
  crash and no page error, and the page stops using the network after 3 seconds, so it was the
  test tool.

- **A library update that computed risk wrongly.** CI installs the newest versions, and pulled in
  `numpy 2.6.0rc1`. It first failed a type check. Running the tests on those versions then showed
  the 3Y Monte Carlo VaR 10% too low (1.14% instead of 1.27%). Compared with exact arithmetic, that
  numpy multiplies large matrices wrongly above about 600 rows. The locked regression numbers
  caught it.
  - The live snapshot and engine were recomputed and are correct: they never used that version.
  - numpy is now capped below 2.6, and a new test checks the covariance against exact arithmetic.

**v0.2 targets, measured on the production build** (Lighthouse, desktop)

| Page | Performance | Accessibility | Largest paint |
|---|---|---|---|
| Terminal (local build) | 98 | 96 | 0.7 s |
| Portfolio (local build) | 99 | 93 | 0.9 s |
| Terminal (live site, v0.2.5) | 96 | 96 | 1.0 s |

Targets were 90 or higher, and a first paint under 1.5 s. Switching a method recomputes in 13–47 ms
(target 100 ms). The two accessibility findings, colour-only footer links and low legend rows,
were fixed after these runs.

**Released 2026-12-23.** Mo: "Release v0.2.6". Merged to `main` and tagged `v0.2.6`; CI and Vercel
green, Render on 0.2.6. The nightly snapshot was rebuilt by hand so the demo shows €STR at once.
Checked on the live site: 3Y Sharpe 1.23 and Sortino 1.79 at an average €STR of 2.7%, ECB data up
to 22 December, no console errors on either page. Monte Carlo VaR from the snapshot and the engine
matches a separate recomputation to four decimals. **v0.2 is complete.** Next: v0.3 stress testing.

**Found after the release**
- **A browser test that failed at random.** CI on `main` failed once on a commit that only changed this
  log. The test pressed F7 0.1–0.2 s after switching pages, before the terminal listens for keys. The
  app is fine; the test now waits until a chart is drawn.
- **A gap in the price source (open).** It has no EXS1.DE prices for 18, 21 and 22 December, so the
  23 December "1D" figure (+4.14%) covers four sessions. `DATA` only counts it together with
  holidays ("20 non-trading/missing days bridged" at 3Y). With the gap
  estimated from the DAX, the day is about +0.8% for the ETF and +0.61% instead of +0.94% for the
  portfolio. 3Y volatility and VaR do not change at the precision shown.

## 2026-12-23 — Release v0.2.7: missing prices are no longer hidden
**Mo asked for:** the price-gap fix before v0.3 ("Fix it first").

**What was built**
- Every day without a price is checked against the official calendar of its exchange. Missing
  trading days are warnings in `DATA`; holidays are only noted.
- A change that covers several trading days is labelled, e.g. `4D`. A holding without a current price
  shows a dash and its last price date. The Portfolio page names the holdings that distort "Today".

**My own choices (flag if you disagree)**
- **The risk numbers stay as they are.** Filling a gap with estimated prices would put invented data
  into the VaR, and the measured effect is negligible. The v0.1 golden file is untouched.
- **A dash, not 0%,** when the latest price is missing: 0% would claim that nothing happened.

**Problems found and solved**
- **The gap was wider than reported.** The source also had no US closes at all for 22 December. The
  live site showed every US holding at the same -0.24%, which was only the dollar. SPY really lost
  about 0.4%.
- **My first design missed that.** It called a price missing when another listing on the same
  exchange had one, so a whole missing market went unnoticed. A ten-year check against the official
  calendars showed it, and the calendars replaced the rule. They cost about 7 MB of memory.
- **The benchmark had gaps too** (IWDA.AS: 6 March, 18 and 21 December 2026).

**Released** on Mo's "Release v0.2.7" (tag `v0.2.7` at 0f264c8). CI and Vercel green, live API 0.2.7,
snapshot rebuilt by hand. Checked on the live site: the six US holdings show a dash, the Portfolio
page names them, no console errors, and the Monte Carlo VaR matches a local recalculation.

## 2026-12-23 — v0.3.0 (V3·P1): crisis replays
**Mo asked for:** "Plan v0.3", then approved the plan. It ships as two releases: crisis replays (v0.3.0)
and custom shocks (v0.3.1).

**Decisions by Mo**
| Topic | Decision |
|---|---|
| Weights | Both, with a switch. Starts on target weights; one click shows today's drifted holdings. |
| Holdings without prices in a crisis | Home share index scaled by beta, always labelled as an estimate, with the estimated share shown. |
| Custom shocks (v0.3.1) | Only what the user sets moves. |
| Shock controls (v0.3.1) | Four: US shares, European shares, interest rates, dollar against the euro. |

**What was built**
- `STRS`: three crises side by side, the path against the benchmark, and each holding's share of the loss.
- New engine module `engine/scenarios/`, tests written first, and `POST /api/stress/replays`.
- The demo portfolio's replays travel in the nightly snapshot, so the page opens without the engine.

**Results on the demo portfolio** (EUR, US market peak to low)
| Crisis | Target weights | Today's weights | Benchmark |
|---|---|---|---|
| 2008 | −44.3% | −50.3% | −53.8% (estimated) |
| COVID 2020 | −31.4% | −33.4% | −33.6% |
| 2022 | −19.3% | −22.5% | −13.3% |

Today's weights as of 30 November 2026. They lose more because five years of gains moved the portfolio
towards shares that fall harder.

**My own choices (flag if you disagree)**
- Crisis dates are the US market's peak and low, for every portfolio.
- Bought on day one and held: no rebalancing inside a crisis.
- "Worst day / VaR" compares day with day. Comparing a 17-month loss with a 1-day VaR would mislead.
- **Changed from the plan:** live requests make one download from 2007 to today, not three windows.
  The betas and the proof that a holding is young need the later prices anyway. Measured with 50
  holdings: 28 seconds, and about 50 MB more memory on top of 150 MB (the free host allows 512 MB).
- **Changed from the plan:** the 2022 benchmark is the real fund (−13.3%), not the world index (−14.4%).

**Problems found and solved**
- **The free source has no euro exchange rates for most of August 2008.** That dropped every US holding
  from the 2008 replay. The dollar moved 5% in those weeks, so bridging the hole would have bent the
  path. Official ECB rates now fill it.
- **A straight-line beta gave one share a 127% loss.** The compounding form cannot pass −100%.
- **VaR and replay did not cover the same holdings** when one was left out. Found by hand with a
  cryptocurrency in the portfolio, and fixed.
- **On a phone the `ESTIMATED` label was cut off.** The € column now hides there instead.

**Independent check:** a separate script without engine code gave 2008 −44.37%, COVID −31.69% and 2022
−19.37%. The engine gives −44.34%, −31.41% and −19.29%. The exchange rate is taken at another time
of day.

**Released** on Mo's "Release v0.3.0" (tag `v0.3.0` at b9ff45f). CI and Vercel green, live API 0.3.0,
snapshot rebuilt by hand. Checked on the live site: the three replays at target weights match the
tested figures, today's weights give −50.3%, −33.4% and −22.6%, and a share outside the demo portfolio
is replayed by the live engine. No console errors.

## 2026-12-23 — v0.3.1 (V3·P2): custom shocks
**Mo asked for:** the second half of the approved v0.3 plan, started after "Release v0.3.0".

**Decisions by Mo** (from the plan): only what the user sets moves; four controls (US shares, European
shares, interest rates, dollar against the euro).

**What was built**
- A `REPLAYS | CUSTOM` switch in `STRS`. Four inputs, seven examples, results while typing.
- `engine/scenarios/sensitivities.py` and `shock.py`, tests written first, and
  `POST /api/stress/sensitivities`.
- The loss split by market, for the portfolio and for each holding.
- The model check: how close the model comes to the three real crises.

**Results on the demo portfolio** (target weights, prices to 30 November 2026)
| Shock | Result |
|---|---|
| Shares −30% | −28.7% |
| Interest rates +2 points | −0.3% |
| Dollar −15% | −6.6% |

**My own choices (flag if you disagree)**
- **Which links count.** The plan promised a test of "keep only clear links" against "always" and
  "never" on the three crises. The errors were the same within noise (15.4 to 15.8 points per holding).
  I chose the rule whose links make sense: keeping every link had 26 securities gaining when one of the
  two share markets crashes. The full table is in METHODOLOGY §10.
- The page opens with the "Share crash" example instead of zeros, so it never starts empty.
- A chart shows which market hurts each holding. It was not in the plan.

**Worth knowing**
- **A rate shock alone looks harmless (−0.3%).** This follows from "only what I set moves": over the
  last three years most shares had no clear link to rates. In 2022 rates and shares moved together. The
  "Stagflation" and "2022-sized" examples move both.
- The model was too harsh for 2008 (−50.5% against −44.3%) and close for the other two.

**Problems found and solved**
- **False negative links.** US and European shares move together, so the first trial said some shares
  would gain in a crash. Now only the stronger of two opposite links stays.
- On a phone the chart legend covered the first bar. Shorter names fit on one line.
- A sideways scrollbar stayed visible in the panel. Fixed.

**Independent check:** all links recomputed in a separate script without engine code; they match.

**Released** on Mo's "Release v0.3.1" (tag `v0.3.1` at 860f482). CI and Vercel green, live API 0.3.1,
snapshot rebuilt by hand. Checked on the live site, with links up to 23 December: shares −30% gives −28.9%,
and the model check shows −50.3%, −32.5% and −18.2% against −44.3%, −31.4% and −19.3%. v0.3 is complete.

## 2026-12-23 — v0.3.2 (Website): a website around the terminal
**Mo asked for:** a proper website a layman can understand, at the quality of a €100–200K project: a start
page, then the terminal, and an explanation of every term.

**Decisions by Mo** (from four mockups)
- White background with amber, chosen over blue and green.
- Separate pages instead of one long scroll.
- One "Terminal". No "Simple" or "Pro" names: they look like a paid upgrade.
- Say openly that it analyses one portfolio of twelve holdings, so nobody expects every stock.
- His own story on "Why it exists", with Bloomberg and Aladdin named there and nowhere else.
- Approved the written design, planned as three releases before v0.4.
- After trying the first preview: all pages now instead of in three steps, a new **Terminal** page that
  explains things, and the full set of panels linked from it as **Dashboard**. Changes to the terminal
  itself come later.

**What was built**
- Home, What's inside, Why it exists and What's next. The terminal moved to `/terminal/panels`; old links
  still work.
- What it answers: six questions with a short answer and a chart each.
- Terms explained: 27 terms, each worked out step by step with the example's real numbers, plus Value at Risk
  by hand with a slider.
- Terminal: what each panel shows, and each question in full. It follows a visitor's own list.
- The numbers come from the nightly snapshot and the Portfolio page's calculation. The wording changes when
  the portfolio is down, trails the market or has not recovered.

**My own choices (flag if you disagree)**
- **The page links stay visible down to a small tablet.** Mo could not find the pages because a narrow
  window hid them behind the Menu button. Only phones have that button now.
- **"Open the terminal" on Home leads to the explanation**, and the button in the menu leads straight to the
  dashboard.
- **Terms explained opens with a list of all 27 terms**, so nobody has to know what to search for.

**Problems found and solved**
- After a click from the website into the terminal, the page behind it stayed white: the framework keeps the
  previous page hidden in the document. A test now checks the colour both ways.
- On the deepest-fall chart the label vanished into the red area when the portfolio was still down. It now
  sits below the lowest point.
- "€100 became €488" did not say since when. A line under the blocks now does.

**Checks:** 101 browser tests, 176 unit tests, engine tests at 98% coverage. Every page was looked at on a
desktop, in a narrow window and on a phone. The start page, the overview, two answers and the growth terms were
also checked with a losing portfolio (−47%): the text stays true. The final review was done by Claude Code
itself, without a second reviewer.

**Released** on 23 December 2026 after Mo's OK ("Release v0.3.2"), tag `v0.3.2`. All automatic checks were green, and
the website and the engine both report 0.3.2. Every page was opened on the live site, on a desktop and the main
ones on a phone: today's prices, no errors.

## 2026-12-23 — v0.3.3: What-if and Stress test get their own pages
**Mo asked for:** the what-if simulator out of the Portfolio page and the stress test out of the dashboard,
each as its own page in the first line. "Show a mockup first", then "Build it".

**Decisions by Mo**
- Top row: Home, Dashboard, Portfolio, What-if, Stress test.
- Portfolio shows only the portfolio. The dashboard keeps five tabs.
- Approved the clickable mockup, with "Your own crash" as the fourth box beside the three crises.

**What was built**
- What-if: the result follows while you type. Large figures, one chart with the money paid in, and the profit of
  every holding by name.
- Stress test: four boxes, and below them the chosen crash day by day with who lost the most. It tests the
  whole portfolio or one holding.
- Typed codes, old links and saved layouts lead to the new pages. New code: `WHIF`.

**My own choices (flag if you disagree)**
- **What-if now calculates in the browser** for the last five years, so there is no waiting. Older start dates
  still use the engine. Tests hold both to the same result.
- **The `F6` and `F7` shortcuts are gone**, because those tabs left the dashboard.
- **The less-used buttons** (holdings, help, search, layout) moved into the tab row to make room at the top.
- **The minus sign stands before the euro sign** everywhere.

**Trade-off:** the stress test can no longer sit next to another panel.

**Problems found and solved**
- Data warnings pushed the What-if chart off the screen. They now stand below the result.
- "10.000", the German way to write ten thousand, would have counted as ten euros. Both ways work now.
- An address with a made-up ticker showed an error. It now shows the whole portfolio.

**Checks:** 106 browser tests, 195 unit tests, engine tests at 98% coverage. In the full run 105 browser tests
passed; a speed test missed its 100 ms limit (106 ms) while five browsers shared the computer, and passed
three times on its own (at most 41 ms). Looked at on a laptop, a tablet and a phone. No independent reviewer.

**Released** on 23 December 2026 after Mo's OK ("Release v0.3.3"), tag `v0.3.3` at fd1e29e. The automatic checks
on the release request were green, and the website and the engine both report 0.3.3. Home, the dashboard, Portfolio, What-if,
Stress test and an old link were opened on the live site on a laptop and a phone: no errors. A plan from 2019 ran on the engine.

## 2026-12-23 — v0.3.4: "How it works" on the start page
**Mo asked for:** a section on the home page that says how it works, like a map: the data from Yahoo Finance, the
process and how it was built. Not too detailed, but a recruiter should see what he has done.

**What was built**
- A map with two lines that meet at the terminal. "From a price to an answer": collect, clean, calculate, save.
  "From an idea to a release": decide, design, build, test.
- Below it: Mo's name and role, and links to the source code, the formulas and this log.

- After seeing the preview, Mo asked for "How it works" after "Why it exists" too. It is now also a page of its
  own in the menu, with the same map.

**My own choices (flag if you disagree)**
- **The building line speaks in Mo's voice**, like "Why it exists", and says openly that Claude Code writes the code.
- **The chart above is slightly shorter on a laptop**, so the title of the new section shows without scrolling.
- Data sources are named in plain text, without logos.

**Checks:** 195 unit, 279 engine and 112 browser tests. Laptop, tablet and phone looked at; the longer menu fits every width.

**Status:** released 2026-12-24 on Mo's "just publish it". Website and engine both report 0.3.4.

## 2026-12-24 — v0.3.5: a fixed start for the investment result
**Mo asked for:** a fixed start date, because the result began on the first day of a rolling five-year window and so
changed every day even when the market did not. He wrote the full specification, asked for a plan first and
approved it ("Build it").

**Decisions Mo made**
- **The start is 3 January 2022**, at that day's close, for every buy-and-hold result and for the benchmark.
- **A separate "Since launch, 30 November 2026" result**, total return only, shown even when the portfolio is behind,
  with a sentence that results before launch include hindsight.
- The 1Y, 3Y and 5Y risk lookbacks keep rolling. No risk number may change.
- A visitor's list with a shorter history starts later, with the date and the reason on the page.
- He approved three additions from the plan: "Shares" says it includes reinvested dividends, since launch is also hidden
  for another benchmark, and the evening update is repaired in this version.

**What was built**
- Both dates are defined once in the engine and travel to the browser with the prices. Every page listed by Mo reads them there.
- The engine loads prices back to a week before the start. From 2027 on that is longer than five years.

**Problems found and solved**
- London, Toronto, Tokyo and Sydney were closed on 3 January 2022. From 2027 their holdings would have started a day late.
  The extra week of prices solves it.
- **The evening update could skip itself.** On 23 December the saved prices had been refreshed by hand at 16:33, so the
  22:15 update stopped and the site kept afternoon prices. It now only skips if that evening's update already ran.
- The first version of that repair would have skipped the update when no saved file could be read. A trial run showed it.

**Sanity check at the close of 23 December 2026:** €2.12M, 16.3% a year against 10.7% for IWDA.AS; since launch +1.0% against
+2.0%. All as Mo expected. The price source had not yet listed the European closes of that day, so its last traded
prices from 17:35 were used for this check.

**Checks:** 203 unit, 291 engine and API, and 117 browser tests. 48 full risk reports (three lookbacks, three beta methods, two portfolios,
four end dates up to September 2027) were compared before and after: 400,543 values, none different. In the full browser run a
speed test missed its 100 ms limit by 2.5 ms while prices were downloading; it passed five times on its own.


**Released** on 24 December 2026. Mo asked for it to go out as soon as everything was done, without another OK. Tag `v0.3.5` at
621fc3d. The automatic checks were green, and the website and the engine both report 0.3.5. The saved prices were rebuilt by hand after
the US close. All affected pages were opened on the live site on a laptop and a phone: they start on 3 January 2022.

**Still open that morning:** the price source had no European closes for 23 December yet, so the live site showed €2,107,668 and
+0.2% since launch instead of €2.12M and +1.0%. The Portfolio page names the missing prices.

## 2026-12-23 — v0.4.0 (V4·P1): Risk drivers, who adds the risk
**Mo asked for:** "Plan v0.4", then approved the plan and the clickable mockup ("Build it").

**Decisions by Mo**
- A page of its own in the top row, called Risk drivers.
- Market drivers: the six from academic research plus interest rates and the dollar.
- Each holding is compared with its home region.
- The returns are split too, with a clear warning that these shares were chosen with hindsight.

The last three belong to v0.4.1. This release answers the first question: which holding adds the most risk?

**What was built**
- Every holding's share of the money next to its share of the risk, on ordinary days or on the worst days.
- What a change would do: each holding's part of the VaR in euros, and the VaR with €10,000 more of it or without it.
- The page follows the target weights or today's drifted ones, 95% or 99%, and one, three or five years.
- On the website: a seventh question, "Which holding adds the most risk?", and three new terms.

**What it shows for the example:** with the target weights SAP is the largest source, with 12% of the money and
16% of the risk. Bought on 3 January 2022 and left alone, NVIDIA has grown to 17% of the money and 41% of the risk.

**My own choices (flag if you disagree)**
- **Confidence moved to the top line**, because it also changes the view of the worst days. In the mockup it stood
  next to the table.
- **Shorter names in the top row on a phone:** Dash, Stress, Drivers. Six full names do not fit.
- **What it answers shows four questions in a row** instead of three, so that seven still fit on about one screen.
- **The average past return is spread over the holdings by risk.** Giving each its own would make past winners
  look safer.

**Problems found and solved**
- Four website pages had grown past the "no long scroll" limit. They were tightened, and the limit stayed.
- On a phone the last column of the table was out of view. Long names now wrap instead.
- One browser test failed at times: the page could save the example portfolio over the test's own one. The test now
  stores its portfolio before the page starts, and passed in repeated runs. The page itself was right.
- v0.3.4 and v0.3.5 went live while this was being built. Both were merged in before the release, so today's weights
  on this page also start on 3 January 2022.

**Checks:** 223 unit, 304 engine and API, and 123 browser tests. The first full browser run found one page 21 pixels over its
height limit after the merge; its intro sentence is shorter now. No existing risk number changed.

**Constraint for v0.4.1:** no permission to republish the academic factor data was found, only a copyright notice. The
raw files will not be stored in the project or sent to visitors, only our own results.

**Released** on 24 December 2026 after Mo's OK ("Release v0.4.0"), tag `v0.4.0` at d1cabe4. The automatic checks on the release
request were green, and the website and the engine both report 0.4.0. The saved prices were rebuilt by hand. All 15 pages
answer; Risk drivers and its website page were opened live on a laptop, Risk drivers also on a phone, without errors.

**Noticed on the live site:** a refresh by hand on an exchange holiday leaves that same day out of the holiday list. On 24 December
the status bar therefore said "XETRA OPEN". No risk number is affected, and the evening update corrects it. Not fixed yet.

## 2026-12-24 — v0.4.1: all rights reserved, and a way to get in touch
**Mo asked for:** the licence changed from MIT to "All rights reserved", the wording that goes with it, and a contact section.
He wrote the licence text, the new sentences and the contact text himself.

**Decisions Mo made**
- **All rights reserved.** The code stays public to be viewed. Copying, changing, distributing or using it needs his written
  permission. Versions up to v0.4.0 were released under MIT; the history and the old tags stay as they are.
- "Free, open source and made for learning" becomes "Free to use and made for learning. The code is public on GitHub."
- Contact by LinkedIn and email only: no form, no tracking, no new dependency.

**What was built**
- The new licence, and the same statement in the README, the package files and the `ABOUT` panel.
- A Contact section under the story on "Why it exists", and a Contact link in the footer of every page.
- A test opens the contact section from all 15 pages with the keyboard at phone width. Another fails if a page, a page description or a
  link preview says "open source" again.

**My own choices (flag if you disagree)**
- **This small release takes the number 0.4.1.** The market drivers become v0.4.2.
- **`THIRD_PARTY_NOTICES.md` is new.** The fonts and libraries on the website require their copyright notice, and the
  project had none.

**Checks:** 223 unit, 304 engine and API, and 141 browser tests. No risk number, API or data change.

**Problem found and solved:** on the website the footer link scrolled to the section but left the keyboard in the footer. It is now
a plain link, so the next Tab reaches LinkedIn.

**Released** on 24 December 2026 after Mo's OK ("Release v0.4.1"), tag `v0.4.1` at dc8f611. The automatic checks on the release
request were green, and the website and the engine both report 0.4.1. The saved prices were rebuilt by hand. On the live site
all 15 pages show the contact link and none says "open source". The project description on GitHub was changed as well.

## 2026-12-24 — v0.4.2 (V4·P2): Risk drivers, what drives it
**Mo asked for:** the second half of the Risk drivers page, from the approved v0.4 plan and mockup. Effort: High.

**Decisions Mo made**
- **The exchange rate of US shares appears under "The dollar"**, not inside the market. The US market is measured in dollars, as on the
  Stress test page. With the example this makes the market 73% of the risk and the dollar 2.5%.
- From the v0.4 plan: eight forces (the academic six plus interest rates and the dollar), each holding against its home region,
  and the return shown too, with a clear warning about hindsight.

**What was built**
- "What drives it?": where the risk comes from, where the return came from, and how strongly each holding follows each force.
- The part of the return that nothing explains, with its range and the sentence "This is not a measure of skill."
- One security at a time, with "Look at" on the page or `FCTR SAP.DE`.
- On the website: an eighth question, "What is really driving it?", and four new terms.
- The results for the example are saved every night. For other lists the engine measures them on request.

**What it shows for the example:** 73% of the ups and downs come from the share market, 19% from the companies themselves. Of 23.4% average
return a year, 14.6 points came from the market. 10.3 points are not explained, somewhere between 3.1 and 17.5.

**My own choices (flag if you disagree)**
- **An eighth website question.** It replaces the first promise on "What's next".
- **Three years of data.** I tested one to five years over the last 20. Longer windows predict hardly better (85.6% against 85.3%).
- **Grey numbers instead of hidden ones** when a link is uncertain.
- **"How it works" names the factor library** next to Yahoo Finance and the ECB, because its authors deserve the credit.
- **The groups in Terms explained have a new order**, so that 34 terms still fit on about one screen.
- One extra testing tool (`statsmodels`), only for development. It confirms the regressions.

**Problems found and solved**
- **A privacy gap that existed before:** the price library wrote unknown tickers from a visitor's list to the server's log, although the README
  promises that portfolios are never logged. It is silenced now, and a test guards it.
- US funds listed in Europe close hours before New York, which hides about a fifth of their link. The page says so next to such funds.
- On a phone, hidden text for screen readers made the page wider than the screen. A browser test found it.

**Kept promise:** the original factor files are neither stored in the project nor sent to visitors. Only our own results are published.

**Checks:** 238 unit, 350 engine and API, and 149 browser tests. A separate script without engine code, on freshly downloaded data, gave the same
split: every share of the risk within 0.15 points, every return within 0.05. No existing risk number changed.

**Released** on 24 December 2026 after Mo's OK ("let's complete the version 4 completely"), tag `v0.4.2` at a54c145. All checks on the release request
were green, and the website and the engine both report 0.4.2. The saved prices were rebuilt by hand and now contain the market forces.
All 16 pages answer; Risk drivers and its website page were opened live on a laptop and at phone width, without errors.

**v0.4 is complete. Mo pauses the project here** to focus on other things. Next: a plan for v0.5, portfolio construction. Still open: a refresh
by hand on an exchange holiday leaves that day out of the holiday list (status bar only).

## 2026-12-24 — v0.4.3: one name, nothing said twice
**Mo asked for:** a detailed check that nothing is repeated, for example "How it works" on the start page and again as its own page. The
"Dashboard" should be called Terminal again. Check all spelling and the flow.

**How it was checked:** a script opened every page, collected all the text and listed every sentence that stands on more than one page.
Then every page was read in full, and every single word was checked for spelling.

**Decisions Mo made**
- "Dashboard" is gone. The full set of panels is the Terminal.
- "How it works" stays only as its own page.

**What was built**
- The terminal is at `/terminal`. The page that explained it is now "Panels explained", so two things no longer share one name.
- The eight questions were listed on two menu pages. Now they are all under "What it answers".
- Removed: repeated credits and links, a second Lookback switch on Risk drivers, and a line on Portfolio that repeated the weights.
- `ABOUT` still said version 0.1 and that factor models were to come. It now takes the version from the project.

**My own choices (flag if you disagree)**
- **The main button on Home is "See the answers".** "Open the terminal" already stands in the menu on every page.
- **"What's in it?" is now "Where is the money now?"**, because it sounded the same as "What's inside".
- **"German stock fund" instead of "German stocks fund"**, and the same for the two US funds. It is better English.
- The legal line stays in every footer, and the example portfolio is still named above each answer, so nobody expects every stock.

**A new guard:** a browser test fails when a sentence stands on two website pages.

**Checks:** 238 unit, 350 engine and API, and 150 browser tests. Every page was looked at on a laptop, the changed ones on a phone too. No risk
number changed. All README screenshots are new, because the old ones showed "Dashboard".

**Released** on 24 December 2026 after Mo's OK ("Release v0.4.3"), tag `v0.4.3` at 8659d6d. All GitHub checks were green before the
merge. Website, engine and saved prices run 0.4.3. All 22 live pages open, the word "Dashboard" is on none of them, old links lead to
the right place, and a check on laptop and phone size found no errors.

**Known small bug, not part of this release:** refreshing the prices by hand on a stock market holiday drops that day from the holiday
list. So on 24 December the terminal shows XETRA as open while the engine sleeps. It corrects itself the same evening.

## 2026-12-24 — v0.4.4: no waiting, fresh visits, exact yearly figures
**Mo reported:** the terminal does not load with the saved prices, it waits.

**What was wrong**
- The first screen was fine: with the engine blocked, the example showed its saved numbers after about two seconds. But one holding, such as
  `VAR SAP.DE`, and the example with any change (a weight, the order, the benchmark, one holding less) stayed empty until the engine
  woke up. The saved file already held every price they need.
- The holiday bug listed under v0.4.3 was not harmless, as first written there: it made the terminal wake the engine on a day off.
- Even with numbers on screen, the status bar counted `WAKING ENGINE… 19s`, which looks like waiting.

**What was built**
- The browser cuts the needed prices out of the saved file. Days on which all chosen markets were closed are left out, as the engine does;
  without that step SAP's volatility would come out 0.9% too low. Five lists were compared with the live engine: the same trading
  days, and prices equal apart from rounding. A permanent test compares four lists with the engine to 1e-6.
- The status bar says `UPDATING IN BACKGROUND` while saved numbers are shown.
- The holiday list includes the day of the refresh.

**Known, not changed:** the job that keeps the engine awake is planned every 10 minutes, but GitHub starts it only every 40 to 60 minutes. The
engine sleeps after 15, so shares outside the example can still take 30 to 60 seconds.

**Mo then asked for six fixes in the same release,** each with the values expected.

| What | Expected | Measured (prices of 24 December) |
|---|---|---|
| Volatility, 3 years | 14.1% → 14.4% | 14.14% → 14.36% |
| Yearly return, 3 years | 21.1% → 21.8% | 21.06% → 21.74% |
| Monte Carlo VaR 95%, 1 year | 1.33% → 1.40% | 1.33% → 1.40% |
| Monte Carlo VaR 95%, 3 years | 1.29% → 1.31% | 1.287% → 1.304% |
| 2008: dividends missing in the world index | about 2 points | 1.3 to 1.5 points |

1. **Fresh start.** Changes live in the browser tab, not on the computer. Old entries are deleted on the first visit.
2. **Yearly figures.** The real number of days is counted in each window: about 260. Yearly returns use the calendar.
3. **Monte Carlo.** The sample covariance. Shrinkage lowered the one-year risk by 4.6% and the three-year risk by 1.4%.
4. **Unfinished days.** The latest day counts only when all its markets are closed and all prices are there.
5. **Missing prices.** Downloaded again: still no closing price on 18 and 21 December for IWDA.AS and EXS1.DE. **Mo's
   replacement, EUNL.DE, is missing on the same days,** so it cannot help and was not built. In five years there is no day on which EUNL.DE
   has a price and IWDA.AS has none. The labels stay.
6. **2008.** Confirmed: the world index is a price index. In the 2008 window, dividends are worth 1.3 to 1.5 points, less than
   the 2 points expected (a longer window would give more). The page says "about 1 to 2 points".

**How it was checked:** old and new results were compared field by field on the frozen prices. Only the yearly figures and Monte Carlo
moved, the yearly ones by one factor per window (1.013 to 1.016). Daily VaR, CVaR, falls, betas and correlations are the same to the last digit.

**My own choices (flag if you disagree)**
- "Too few days" for Monte Carlo means **fewer than 10 days per holding**.
- A day is complete 15 minutes after the last market closes, because the closing auction takes a few minutes.
- The code that translated settings from before v0.2.6 is gone. It had no use left once every visit starts fresh.

**Checks:** 246 unit, 359 engine and API, and 157 browser tests. New ones cover the fresh start (refresh, other pages, new tab, old entries), days
that are not over, the real number of days, both covariance rules and the 2008 sentence. Tonight's data was built with the new engine: with the final
US prices of 24 December the 3-year return is 21.9%, volatility 14.4%.

**Released** on 24 December 2026 after Mo's OK ("Release v0.4.4"), tag `v0.4.4` at 7e97957. All GitHub checks were green before the merge. Website, engine
and saved prices run 0.4.4. All 14 pages opened on laptop and phone size without errors, an old saved list was deleted, changes survived a refresh
and a new tab started with the example.

## 2026-12-24 — v0.5.0 (V5): the News page
**Mo asked for** a page that shows what the portfolio did during six big news stories, before portfolio construction. He set the stories, their dates,
the method, the wording rules, the sources to check, and a table of expected results. Later phases move back by one version.

**What was built**
- **The page `/news`** (code `NEWS`): six tiles, newest first, then the chosen story with its figures, a chart with numbered key dates, the holdings
  ranked by euros lost with their % move, and links to the sources.
- **One calculation, not two.** The crisis replay from the Stress test also calculates the stories, in the engine and in the browser. The chart, tiles, small lines
  and the row for choosing holdings and weights are now shared by both pages.
- **Stories in one file,** `web/lib/news.ts`: dates, text and links. A test fails if a figure's dates differ from the engine's, or if a text says
  "because of", "due to" or "caused".
- **On the website:** a ninth question, "How did big news hit it?", and two new terms: event analysis and time to recover.
- **Own holdings:** one young holding used to make every price of a list start late. The page now also asks for the prices without it, so older stories still
  work, and says how much is left out.

**Mo's check values:** all of them match within 0.1 points, on the saved prices and on tonight's. Nothing was adjusted. They are now a permanent test.

**What the sources said**
- **Nvidia: one date did not match, so work stopped and Mo was asked.** The quarterly report says the CEO was reinstated on 22 November, a Sunday; the press
  release is of 23 November. **Mo chose** the wording "23 November: his return is announced".
- All other dates match. The SEC investigation is written as reported by media, never as a fact.
- For Germany, the page links to Euronews instead of the Irish Times, because that article states both the €500 billion fund and the debt rules for defence.

**My own choices (Mo agreed to the first two)**
- A story counts as a gain only if its **whole period** is positive. For the example that is only Germany's spending plan.
- The chart does not hide what came later: after the Nvidia story the portfolio fell further, to −6.8% on 16 December.
- On the question page, a line marks the last day of the story, because the chart runs on after it.
- On a phone, the top row says `PORT` for Portfolio. Otherwise seven names do not fit.

**Checks:** 270 unit, 372 engine and API, and 165 browser tests. The regression file with all earlier results is unchanged. In the full browser run on this
computer one speed test took 124 ms instead of the allowed 100 while other tests ran beside it; repeated eight times it passed every time (53 to 93 ms),
and the code it measures did not change.

**Released** on 24 December 2026 after Mo's OK ("Release v0.5.0"), tag `v0.5.0` at 7c5fdb1. All GitHub checks were green before the merge. Website, engine
and saved prices run 0.5.0. All 17 pages checked on laptop and phone size opened without errors, and the live News page shows the same six results as the check table.

**Before the pause: the scheduled jobs.** GitHub switches off scheduled jobs in a public repository after 60 days without "repository activity". Our nightly job pushes new
prices to the branch `snapshot-data` every weekday, which may count, but GitHub does not say whether a push by its own robot to a side branch does. So it
is not relied on: Mo looks at the Actions page once before 22 February 2027 (60 days after this release). If the jobs were off, the website would
keep its last saved prices with their date, and the terminal would ask the engine for new ones.
