# Changelog

All notable changes to M-O Terminal. Format: [Keep a Changelog](https://keepachangelog.com/);
versions follow the roadmap in `CLAUDE.md`.

## [0.5.0] — 2026-12-24 · News

### Added
- **News page** (`NEWS`, `/news`): what the portfolio did during six big news stories, from the August 2024 crash to Nvidia's November crisis.
  First trading day, full period and lowest point next to world stocks, the day the loss was made up or "Not yet", euros lost and % move per holding,
  and a chart with the key dates. Texts are written by hand and link to their sources.
- It works for one security (`NEWS SAP.DE`), for today's weights and for your own holdings. A holding too young for a story is left out of
  that story only, and the page says so.
- **What it answers** has a ninth question: "How did big news hit it?"
- **Terms explained:** event analysis and time to recover.

### Changed
- Portfolio construction moves to v0.6, backtesting to v0.7, reporting to v0.8 and intelligence to v0.9.
- The overview of the questions has three columns instead of four.
- On a phone the top row says `PORT` for Portfolio, so that all seven pages fit.
- No existing number changes.

## [0.4.4] — 2026-12-24 · No waiting, fresh visits, exact yearly figures

### Changed
- **Every new visit starts with the example and €1,000,000.** Your changes, the Terminal's panels included, stay while the browser tab is
  open and are gone once it is closed. What older versions saved for good is deleted.
- **Yearly figures use the real number of trading days** (about 260 a year with German and US shares) instead of 252, and yearly returns
  use calendar time. Volatility, EWMA, Sharpe, Sortino and daily tracking error rise by 1.3 to 1.6%. Over 3 years: volatility 14.1% → 14.4%,
  yearly return 21.1% → 21.8%.
- **Monte Carlo VaR is no longer lowered by shrinkage.** 95% one-day VaR: 1Y 1.33% → 1.40%, 3Y 1.29% → 1.30%. Lists with fewer than 10 days
  per holding still use it.
- **An unfinished day no longer counts** in risk figures or the VaR backtest. The current value and "Today" still use it.
- The 2008 test says that its world index leaves out dividends.

### Fixed
- **One holding of the example, and the example with other weights, another order or a holding removed, open at once** from the saved
  prices. They used to stay empty until the engine woke up, 30 to 60 seconds. The numbers are the ones the engine would give; only
  Monte Carlo VaR still comes from the engine and follows. The Stress test page does the same.
- The status bar says `UPDATING IN BACKGROUND` while saved numbers are on screen, instead of counting the seconds of `WAKING ENGINE…`.
- Refreshing the prices by hand on a stock market holiday no longer drops that day from the holiday list. On 24 December the terminal
  took XETRA for open and woke the engine.

### Known
- On 18 and 21 December 2026 the source has no closing price for the three European-listed world and German funds (IWDA.AS, EUNL.DE, EXS1.DE).
  The days stay labelled; no price is made up.

## [0.4.3] — 2026-12-24 · One name, nothing said twice

### Changed
- **The full set of panels is called Terminal again**, not Dashboard. It is now at `/terminal`.
- **What it answers** holds everything about the eight questions: the overview, and each question in full at `/answers/…`. The menu page
  that listed them a second time is now **Panels explained** and only explains the panels.
- The question "What's in it?" is now "Where is the money now?", because "What's inside" is a page of its own.
- The three funds are called German stock fund, US stock fund and US bond fund.
- Old links to `/terminal/panels` and to the questions still work.

### Removed
- **"How it works" from the start page.** It has its own page.
- On Risk drivers, a second Lookback switch: the one in the status bar does the same. On Portfolio, a line that repeated the weights above it.
- Repeated credits and links on "Why it exists" and "How it works".

### Fixed
- `ABOUT` showed version 0.1 and said that factor models were still to come.
- "How it works" counts the automatic tests correctly: more than 700.
- No risk number changes.

## [0.4.2] — 2026-12-24 · Risk drivers: what drives it

### Added
- **"What drives it?"** on the Risk drivers page: how much of the portfolio's ups and downs, and of its return, comes from
  eight market forces, and how much from the companies themselves. The forces are the share market, value, size,
  profitability, investment and momentum, plus US interest rates and the dollar.
- **How strongly each holding follows each force**, measured against its home region. Uncertain numbers are grey.
- **The part of the return that nothing explains**, with its uncertainty range and a warning about hindsight.
- `FCTR SAP.DE`, or "Look at" on the page, shows one security.
- `POST /api/factors`. The nightly snapshot carries the example's results, so they open at once.
- **Website:** an eighth question, "What is really driving it?", and four new terms: factor, factor exposure, R-squared
  and alpha.

### Changed
- "What is really driving the returns?" leaves "What's next", because the terminal now answers it.
- "How it works" names the source of the market forces: the Kenneth R. French Data Library.

### Fixed
- The price library no longer writes unknown tickers from a visitor's list to the server's log.
- No existing risk number changes.

## [0.4.1] — 2026-12-24 · Licence and contact

### Added
- **A Contact section** under the story on "Why it exists", with LinkedIn and an email address. Every footer links to it,
  on the website and in the terminal.
- `THIRD_PARTY_NOTICES.md`: the copyright and licence of every font and library delivered with the website.

### Changed
- **All rights reserved.** The code stays public on GitHub to be viewed, but is no longer under the MIT License. Versions up to
  0.4.0 were released under MIT.
- Home, the page descriptions, `ABOUT` and the README say "public on GitHub" instead of "open source".
- No risk number, API or data change.

## [0.4.0] — 2026-12-24 · Risk drivers: who adds the risk

### Added
- **A Risk drivers page** (`FCTR`, `/risk-drivers`): each holding's share of the money next to its share of the
  risk, on ordinary days or on the worst days only.
- **What a change would do:** each holding's part of the VaR in EUR, and how the VaR changes with €10,000 more of it
  or without it. The parts add up to the parametric VaR on the dashboard.
- Target weights or today's drifted ones, 95% or 99%, one, three or five years. Everything is calculated in the
  browser and matched to the engine to 1e-6.
- **Website:** a seventh question, "Which holding adds the most risk?", and three new terms: share of the risk,
  component VaR and marginal VaR.

### Changed
- The top row has a sixth page. On a phone it uses shorter names: `DASH`, `STRESS` and `DRIVERS`.
- No risk number changes.

## [0.3.5] — 2026-12-24 · A fixed start date

### Added
- **"Since launch, 30 November 2026"** on the Portfolio page and under "Is it growing?": the total return since the
  holdings were chosen, against world stocks, with a sentence about hindsight.
- A list with a shorter price history starts later. The page shows the date and names the holding.

### Changed
- **The investment result starts on 3 January 2022, always.** Before, it started on the first day of a rolling five-year
  window, so profit and yearly growth changed every day even when prices did not. This applies to Home, Portfolio,
  What it answers, the Terminal pages, What's inside and the worked examples. What-if starts there too, until you change it.
- The engine keeps prices back to that date for good. The 1Y, 3Y and 5Y risk lookbacks still roll.
- "Shares" on the Portfolio page says that reinvested dividends are included.
- No risk number changes. Stress tests on today's weights move slightly, because the weights drift from the new start.

### Fixed
- The evening update of the saved prices skipped itself when someone had refreshed them by hand earlier that day,
  so the site kept prices from before the close.

## [0.3.4] — 2026-12-23 · How it works

### Added
- **"How it works" on Home and as a page of its own** after "Why it exists": a map with two lines that meet at the terminal. One follows the data from the price
  source to the screen, the other shows how the project is built. It links to the source code, the formulas and
  the build log.

### Changed
- No risk number changes.

## [0.3.3] — 2026-12-23 · What-if and Stress test pages

### Added
- **A What-if page** (`WHIF`, `/what-if`): a sum at the start, a monthly savings plan or both, on past prices.
  The result follows while you type, with four examples to start from.
- **A Stress test page** (`STRS`, `/stress-test`): 2008, COVID and 2022 next to a crash of your own, on one
  screen, for the whole portfolio or one holding.
- Both use larger text and company names instead of tickers.

### Changed
- **The top row is now `HOME · DASHBOARD · PORTFOLIO · WHAT-IF · STRESS TEST`.** The dashboard keeps five tabs:
  `RISK`, `VAR`, `DD`, `ROLL` and `CORR`. `PORT` and `STRS` still work when typed; old links and saved
  layouts are carried over.
- What-if plans within the loaded five years are calculated in the browser, matched to the engine to 1e-6.
  Older plans still run on the engine.
- `PF`, `HELP`, the command palette and the layout button moved into the tab row.
- The minus sign stands before the euro sign: `-€443,398`.
- No risk number changes.

### Removed
- The `F6` and `F7` shortcuts, and the stress test as a dashboard panel.

## [0.3.2] — 2026-12-23 · Website

### Added
- **A website around the terminal**, in plain language, white and amber: Home with five years of the
  example portfolio and a slider through time, What's inside (the twelve holdings sized by today's
  share), Why it exists (Mo's story) and What's next.
- **What it answers:** the six questions a portfolio manager has to answer, each with a short answer and
  a small chart.
- **Terms explained:** all 27 terms with their everyday meaning, a warning, and the calculation worked out
  step by step with the example portfolio's real numbers. Search, an address for every term, and Value at
  Risk by hand with a slider.
- **Terminal:** what each panel shows, and the six questions in full with charts and controls. Follows
  your own list if you loaded one.
- The scope is stated on the first screen: one example portfolio of nine companies and three funds.
- `HOME` in the header of the dashboard and the Portfolio page.

### Changed
- **The panels are now called Dashboard and moved from `/` to `/terminal/panels`.** Old links such as `/?go=VAR` are redirected;
  saved holdings, settings and layouts are kept.
- No risk number changes.

## [0.3.1] — 2026-12-23 · V3·P2 (custom shocks)

### Added
- **`CUSTOM` in `STRS`:** set a move of US shares, European shares, interest rates and the dollar, and
  see the loss while you type: in total, per market and per holding. Seven ready-made examples, three of
  them the size of a past crisis. `STRS SAP.DE` shocks one security.
- Each holding's links to the four markets, measured over three years. Only statistically clear links count.
- **Model check:** the model's result for each past crisis next to what really happened.
- API: `POST /api/stress/sensitivities`. The nightly snapshot carries the demo portfolio's links.
- US 10-year bond yields in the saved prices.

### Changed
- No existing risk number changes.

## [0.3.0] — 2026-12-23 · V3·P1 (crisis replays)

### Added
- **`STRS` stress testing:** your portfolio, day by day, through the 2008 financial crisis, the COVID
  crash and the 2022 rate shock, in EUR. Shows the loss, worst point, worst day against today's VaR,
  the benchmark, and each holding's share of the loss. `STRS SAP.DE` replays one security.
- A switch between target weights and today's drifted holdings.
- Holdings too young for a crisis are estimated from their home share index and labelled
  `ESTIMATED`. A failed download is reported and never estimated.
- API: `POST /api/stress/replays`. The nightly snapshot carries the demo portfolio's replays, so the
  page opens without waking the engine.
- Saved crisis prices and official ECB exchange rates; the ECB rates fill a hole in the price source
  (August 2008).

### Changed
- The `STRS` placeholder is gone.
- No existing risk number changes.

## [0.2.7] — 2026-12-23 · Missing prices are no longer hidden

### Fixed
- A price change that covers several trading days, because the source had no prices in between, was
  shown as a one-day move (EXS1.DE: "+4.14%" for four days). It is now labelled, e.g. `4D`.
- A holding without a current price showed 0%, or only the currency move for US shares. It now shows
  a dash and the date of its last price.

### Added
- Every day without a price is checked against the official calendar of its exchange. `DATA` lists
  missing trading days as warnings, separately from holidays.
- The Portfolio page names the holdings that distort "Today".
- API: `last_move` (`price_date`, `sessions`) for each holding and security; `last_moves` in
  `/api/dataset` and the nightly snapshot.

### Changed
- `exchange_calendars` is now a dependency of the engine, not only of the nightly job.
- No risk number changes.

## [0.2.6] — 2026-12-23 · V2·P5 (€STR risk-free rate)

Completes v0.2. **Sharpe and Sortino change on purpose**; no other number moves.

### Changed
- Sharpe and Sortino use the average €STR over the lookback instead of 0%. On the frozen demo data
  (3Y): Sharpe 1.47 → 1.28 and Sortino 2.15 → 1.85, with an average €STR of 2.70%.
- `POST /api/risk`: `risk_free_annual` now defaults to `null` (average €STR). Send `0` for the old
  behaviour.
- Saved settings move over by themselves: the old 0% default becomes €STR, and a rate you chose
  stays as a manual rate.

### Added
- €STR history from the ECB Data Portal, refreshed daily in the background with a copy saved in the
  repository. The nightly snapshot and `POST /api/dataset` carry the rate for every date.
- `PF`: risk-free rate "€STR average (auto)" or manual, with validation (−5% to 20%).
- The Sharpe tooltip names the rate and its period (the KPI too, in a wide panel); `DATA` shows the latest €STR, the
  1Y/3Y/5Y averages and the source.

### Fixed
- Accessibility: footer links are underlined (they differed by colour only), and allocation legend
  rows are at least 24 px high.

- numpy is capped below 2.6: the 2.6.0rc1 build computes covariances wrongly above about 600 rows. A
  test now checks them against exact arithmetic. Production never used that version.

## [0.2.5] — 2026-12-19 · V2·P4 (Portfolio page)

No change to any risk-page number: the risk pages keep their constant-weight portfolio.

### Added
- **Portfolio page** (`/portfolio`; `PORT`, `F7` or the new `TERMINAL | PORTFOLIO` switch):
  - Buy-and-hold positions: the amount invested (default €1,000,000, editable) is bought at
    target weights on the first day of the five-year history and held, so weights drift. KPI
    strip with value, P&L in € and %, today's change, CAGR, the benchmark's CAGR for the same
    amount and day, and the best and worst holding; basis `since <date> · buy-and-hold`.
  - Value since inception against the benchmark.
  - Allocation donut by holding, sector, country, currency or asset class; clicking a slice or
    legend row filters the holdings table.
  - Sortable holdings table: shares, EUR price and value, drifted and target weights, drift,
    P&L, today's move. A row opens the ticker's `DATA` view in the terminal (`/?go=DATA%20SAP.DE`).
  - What-if simulator: a lump sum and/or a monthly savings plan over up to ten years, the same
    payments into the benchmark, money-weighted (XIRR) and time-weighted returns, max drawdown
    and worst month on the time-weighted index, and profit by holding.
- Engine: `engine/portfolio/` with buy-and-hold positions, the savings-plan simulator and XIRR
  (Newton's method with a bisection fallback, checked against the published spreadsheet example).
- API: `POST /api/whatif` (ten-year cap, at most 50 holdings, cached by input hash, portfolios
  never logged). `POST /api/dataset` now carries each holding's name, sector, country and asset
  class from the new `data/securities.csv`; unknown tickers are "Unclassified".
- Browser port of the positions maths, cross-checked against the engine to 1e-6 on every field.
- A fifth chart colour (orange), validated for colour-blind separation, for the allocation donut.

### Changed
- The holdings editor (`PF`) moved to the Portfolio page and gained "Invested at inception";
  `PF` now opens it there.
- Its help text no longer names a third-party data vendor.

## [0.2.4] — 2026-12-19 · V2·P6 (design pass)

No change to any risk number. Mo moved the design pass ahead of the Portfolio page, so the
Portfolio page is now v0.2.5 and the €STR risk-free rate v0.2.6.

### Changed
- New design tokens: background `#0A0C0F`, panels `#101318`, lines `#1C2128`, amber `#FFB000`
  reserved for focus and the active or selected item, green/red for gain/loss only. A unit test
  checks WCAG AA contrast for every text/background pair, read from the stylesheet.
- Type: IBM Plex Sans for labels and prose, IBM Plex Mono for figures, on an 11/12/14/20/28 px
  scale. Labels are sentence case. The root size is back at 16 px, so spacing follows a strict
  4/8 px grid.
- One chart theme: the subject in white, the benchmark in grey, dashed; other series in a
  colour-blind-checked order (blue, magenta, violet, aqua); losses in red; the selected VaR in
  amber. Charts now use the real Plex Mono font (they had silently fallen back to the system
  monospace).
- Correlation heatmap: magenta (negative) to grey (zero) to blue (positive), instead of amber.
- `DATA <ticker>`: the price chart shows one currency at a time with a local/EUR switch, instead of
  two price scales on one chart.
- KPI strips size to their panel (2, 4 or 8 tiles), with 20 px figures once the panel is wide.
- The command bar is taller with a 14 px input; panel headers mark the active panel with an amber
  rule instead of a filled bar.

### Added
- Responsive layout: 4 panels at 1280 px and wider, 2 on a tablet, 1 on a phone (the saved layout
  is kept and shown in full again on a wider screen).
- A changed figure flashes once; `prefers-reduced-motion` turns this and every transition off.
- Boot line ("M-O Terminal · loading the latest market snapshot") until the snapshot is ready.
- Browser tests at 375, 768, 1280 and 1920 px (panel count, no sideways scroll, no console
  errors), plus boot, reduced motion and amber-only-for-selection checks.

### Fixed
- The histogram tooltip shows day counts instead of raw floating-point values.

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
