# M-O Terminal

**An institutional-style portfolio risk and analytics terminal.**
Market data, risk, VaR, drawdowns, rolling metrics and correlation in one keyboard-driven workspace,
with pages for the portfolio, what-if savings plans, stress tests, big news stories and risk drivers, computed in EUR
with daily FX conversion.

**Live:** [mo-terminal.vercel.app](https://mo-terminal.vercel.app) (works on desktop and phone;
the first load after a quiet spell can take 30–60 s while the free-tier risk engine wakes up).

![The start page: the example portfolio since 3 January 2022 as an amber chart, with a slider through time](docs/website-v0.4.3.png)

![How it works: the way of the data and the way the project is built, drawn as two lines that meet](docs/how-it-works-v0.4.3.png)

![What's inside: the twelve holdings as blocks, sized by their share today](docs/holdings-v0.4.3.png)

![Terms explained: Value at Risk worked out by lining up every trading day from worst to best](docs/terms-v0.4.3.png)

![Stress test: the example portfolio through the 2008 financial crisis, with the loss of every holding](docs/stress-v0.5.0.png)

![News: the example portfolio during Nvidia's November crisis, with key dates on the chart and the loss of every holding](docs/news-v0.5.0.png)

![Risk drivers: every holding's share of the money next to its share of the risk](docs/drivers-v0.5.0.png)

![What-if: a lump sum and a monthly savings plan against the same plan in world stocks](docs/whatif-v0.5.0.png)

![Terminal: four panels with risk overview, VaR, rolling metrics and the correlation matrix](docs/terminal-v0.5.0.png)

<img src="docs/terminal-phone-v0.5.0.png" alt="The terminal on a phone: one panel with function tabs" width="260">

![Portfolio: positions since inception, value against the benchmark and allocation by sector](docs/portfolio-v0.5.0.png)

> Educational tool. **Not investment advice.** Not affiliated with any company or platform.

---

## Built with Claude Code

M-O Terminal is designed and directed by **Mohammed Omer Khan (Mo)** and **written entirely by
[Claude Code](https://claude.com/claude-code)**. Mo owns the vision, the finance logic, the
product decisions and the quality bar. Claude Code writes the implementation. Every session's
decisions are recorded in [`BUILD_LOG.md`](BUILD_LOG.md).

---

## The website (v0.3.2)

You do not need to know finance to start. The [start page](https://mo-terminal.vercel.app) shows in plain
language what the example portfolio of nine companies and three funds did since 3 January 2022, what is in it,
why Mo built this, and what comes next.

- **What it answers:** nine questions every portfolio manager has to answer, from "Is it growing?" to "What is
  really driving it?" Each one opens in full, with a chart you can change.
- **Terms explained:** 36 terms, each with its everyday meaning, its weak spot and the calculation step by
  step with real numbers. Value at Risk has a slider to try.
- **Panels explained:** what every panel of the terminal shows.
- **How it works:** a map from the price source to the screen, and from an idea to a release.
- **Terminal:** the full working tool, at [/terminal](https://mo-terminal.vercel.app/terminal), with **Portfolio**, **What-if**,
  **Stress test**, **News** and **Risk drivers** next to it in the top row. Older links such as `/?go=VAR` still work.

---

## What the terminal does (v0.5)

Type a function code in the command bar and press Enter (`<GO>`). Each of the four panels can show
a different function. Most codes also accept a ticker, so `VAR NVDA` runs VaR on NVIDIA alone.

| Code | Function | What you see |
|---|---|---|
| `RISK` | Risk overview | KPI strip (return, vol, EWMA vol, beta, VaR, CVaR, max drawdown, Sharpe/Sortino), performance vs. benchmark, per-holding risk |
| `VAR` | Value at Risk | Historical, parametric, Cornish-Fisher and Monte Carlo (Student-t) VaR/CVaR at 95/99%, 1-day and 10-day, in % and EUR; return distribution; **Kupiec backtest with Basel traffic light** |
| `DD` | Drawdown | Underwater curve vs. benchmark, peak, trough, recovery, duration, Calmar |
| `ROLL` | Rolling metrics | 63-day vol vs. EWMA (λ = 0.94), rolling 250-day VaR, rolling 126-day beta |
| `CORR` | Correlation | Heatmap, average correlation, diversification ratio, most/least correlated pairs |
| `PAIR` | Pair analysis | `PAIR SAP.DE SIE.DE`: rolling 63-day correlation, return scatter with a fitted line, slope and R² (also opened by clicking a correlation cell) |
| `STRS` | Stress testing | Your portfolio through 2008, the COVID crash and the 2022 rate shock: loss, worst point, worst day vs. VaR, loss per holding. Or a crash of your own: shares, interest rates, the dollar. `STRS SAP.DE` for one security (opens `/stress-test`) |
| `NEWS` | News | Six big news stories since August 2024: the first trading day, the full period, the lowest point and the day the loss was made up, next to world stocks, with the loss per holding. `NEWS SAP.DE` for one security (opens `/news`) |
| `FCTR` | Risk drivers | Every holding's share of the money next to its share of the risk, its part of the VaR in EUR, and what buying more or selling it would change. Then the eight market forces behind the risk and the return. `FCTR SAP.DE` for one security (opens `/risk-drivers`) |
| `DATA` | Market data | Data source and quality log; `DATA AAPL` shows price history in local currency and EUR |
| `PORT` | Portfolio page | Buy-and-hold positions since inception, P&L, allocation donut and holdings table (opens `/portfolio`) |
| `WHIF` | What-if | A lump sum, a monthly savings plan or both, against the same plan in world stocks (opens `/what-if`) |
| `PF` | Holdings editor | Edit holdings, upload a `ticker,weight` CSV, set lookback, benchmark, notional, risk-free rate (€STR or manual) and the amount invested (on the Portfolio page) |
| `HELP` | Help | All codes and shortcuts |
| `ABOUT` | About | Who built it, links to the source code, methodology, build log and licence |

**Beta method toggle** (`DAILY` / `WEEKLY` / `DIMSON`, default weekly) on `RISK`, `ROLL` and `CORR`:
US stocks close hours after the European-listed benchmark, which biases daily betas and
correlations toward zero. Weekly and Dimson estimators correct it (SPY's beta to MSCI World:
0.53 daily → 1.05 weekly). See [METHODOLOGY.md §3](METHODOLOGY.md).

**Interactive (v0.2.3):**
- **Function tabs** under the command bar (`F1` … `F5`), and a **command palette** on `Ctrl+K` / `Cmd+K`
  for functions, tickers and settings.
- **Chips:** the VaR panel selects method, confidence and horizon; the status bar switches the
  lookback (1Y / 3Y / 5Y); every switch recomputes in the browser.
- **Linked views:** click a ticker to open it in the next panel (hovering highlights it in every
  panel); click a correlation cell for `PAIR`. Time-series charts share one crosshair.
- **Panels:** each keeps a history (`‹` or `Alt+B` goes back); drag a title bar, or press
  `Alt+Shift+←/→`, to reorder. Your changes stay while the browser tab is open; a new visit starts fresh.
- **Explanations:** hover or focus a KPI label for a one-line definition. Each KPI strip states its
  basis, e.g. `3Y · constant weights · €1.00M notional`.

**Design (v0.2.4):**
- **Colour has jobs, not decoration.** Amber marks only where you are: the prompt, the active
  panel, the selected tab or chip and the figure it selects, and keyboard focus. Green and red mean
  gain and loss. Chart series use a fixed order (blue, magenta, violet, aqua) checked for
  colour-blind separation; the portfolio is drawn in white, the benchmark in grey, dashed.
- **Type:** IBM Plex Sans for words, IBM Plex Mono for numbers, codes and tickers. Every
  text/background pair meets WCAG AA contrast (a unit test reads the stylesheet).
- **Any screen:** four panels on a desktop, two on a tablet, one on a phone with the function
  tabs. KPI tiles adapt to their panel's width. A value that changes flashes once; reduced-motion
  settings turn that off.

**Portfolio page (v0.2.5)** — `PORT` or `PORTFOLIO` in the top row:
- **Positions:** €1,000,000 (editable) bought at target weights on 3 January 2022 and
  held, so weights drift. The date is fixed; a list with a shorter history starts later, and the page says why. Value, P&L in € and %, today's change, CAGR against the
  benchmark bought the same day, best and worst holding. KPIs state their basis:
  `since <date> · buy-and-hold`.
- **Since launch, 30 November 2026:** the total return since the holdings were chosen, against the same
  benchmark. Results before that day include hindsight; these do not.
- **Allocation donut** by holding, sector, country, currency or asset class; click a slice or a
  legend row to filter the holdings table.
- **Holdings table:** shares, EUR price and value, drifted vs target weight and drift, P&L,
  today's move; sort by any column; click a row for its `DATA` view in the terminal.

**What-if (a page of its own since v0.3.3)** — `WHIF` or `WHAT-IF` in the top row:
- **A lump sum, a monthly savings plan (Sparplan) or both**, bought on the first trading day of each month,
  against the same payments into the benchmark. The result follows while you type; up to ten years back.
- Shows money-weighted (XIRR) and time-weighted returns, the deepest fall, the worst month and each holding's
  profit. See [METHODOLOGY.md §9](METHODOLOGY.md).

**Euro risk-free rate (v0.2.6):** Sharpe and Sortino are measured against the average **€STR**
(the ECB's euro overnight rate) over the selected lookback, not 0%. The Sharpe tooltip names the
rate and period, `DATA` shows its source, and `PF` lets you set a manual rate instead.

**Crisis replays (v0.3.0, a page of their own since v0.3.3)** — `STRS` or `STRESS TEST` in the top row:
- **Three crises**, from the US market's peak to its low, day by day in EUR: 2008, COVID 2020 and the
  2022 rate shock. On the demo portfolio: −44.3%, −31.4% and −19.3%.
- **Two sets of weights:** target weights, or what your holdings have drifted to today.
- **Honest about gaps:** a holding too young for a crisis is estimated from its home share index and
  labelled `ESTIMATED`, and the page shows how much of the portfolio that is. See
  [METHODOLOGY.md §10](METHODOLOGY.md).

**Your own crash (v0.3.1)** — the fourth box on the Stress test page:
- **Four markets:** US shares, European shares, interest rates and the dollar. Results change as you
  type, or start from an example such as "2008-sized". Only what you set moves.
- **Per holding:** how strongly it reacts to each market, measured over three years, and how much of
  its moves that explains.
- **Model check:** what the model would have said for each past crisis next to what really happened
  (2008: −50.5% against −44.3%). See [METHODOLOGY.md §10](METHODOLOGY.md).

**News (v0.5.0)** — `NEWS` in the top row:
- **Six stories**, newest first: Nvidia's November crisis, the first month of the Iran war, Trump's tariffs, Germany's
  spending plan, the DeepSeek shock and the August 2024 crash. On the example portfolio: −5.1%, −7.3%, −11.2%, +1.3%, −1.6% and −6.6%.
- **Bought at the last close before the news**, held without rebalancing. The chart starts five trading days earlier and
  runs until the loss was made up, or to the latest price.
- **It never says that the news caused a move.** Other things happened in the same weeks.
- The texts are written by hand and link to their sources; every number is calculated from the prices. It also works for your own
  holdings. See [METHODOLOGY.md §10](METHODOLOGY.md).

**Risk drivers (v0.4.0)** — `FCTR` or `RISK DRIVERS` in the top row:
- **Who adds the risk:** each holding's share of the money next to its share of the risk. On the demo portfolio
  NVIDIA starts with 7% of the money and 15% of the risk. Bought on 3 January 2022 and left alone, it grows to 17% and 42%.
- **Ordinary days or the worst days:** the second view assumes no bell curve.
- **What a change would do:** the VaR with €10,000 more of a holding, or without it. The parts add up to the parametric
  VaR in the `VAR` panel. See [METHODOLOGY.md §11](METHODOLOGY.md).

**What drives it (v0.4.2)** — the second half of the Risk drivers page:
- **Eight market forces:** the share market, value, size, profitability, investment and momentum (Fama-French five
  factors and momentum), US interest rates and the dollar. Each holding is measured against its home region.
- **Where the risk comes from:** 73% the market, 19% the companies themselves, the rest other forces
  (example portfolio at target weights, 156 weeks to 30 October 2026).
- **Where the return came from**, including the part nothing explains, with its range and a warning about hindsight.
- The factor data appears about a month late, so the page always says how far it reaches. The original files are neither
  stored here nor passed on; the page shows only our own results. See [METHODOLOGY.md §12](METHODOLOGY.md).

![What drives it: the eight market forces behind the risk and the return](docs/forces-v0.4.3.png)

**Keyboard:** `Tab` autocomplete · `↑/↓` history · `Alt+1…4` switch panel · `Alt+Enter` maximise ·
`Alt+L` cycle layout (4 / 2 / 1 panels) · `Esc` clear.

**Coming next:** `OPT` optimisation (v0.6) · `BTST` backtesting (v0.7) · `RPT` PDF
reports (v0.8) · `INTL` AI risk briefing (v0.9).

Every model, with formulas, assumptions and limitations, is in **[METHODOLOGY.md](METHODOLOGY.md)**.

---

## Architecture

```
engine/   Pure Python quant engine. Typed (mypy --strict), framework-free, fully tested
  data/   providers (live → offline fallback, cache), cleaning, FX → EUR, €STR, quality gates
  risk/   volatility, beta, VaR/CVaR + backtest, drawdown, rolling, correlation, risk per holding, report
  portfolio/  buy-and-hold positions, what-if savings plan, XIRR (Newton + bisection)
  scenarios/  crisis replays, custom shocks, stand-in indices for holdings without history
api/      FastAPI: pydantic schemas at the boundary, clear 422/503 errors, gzip, CORS
web/      Next.js + TypeScript website and Tailwind terminal UI, ECharts (Apache-2.0) for charts
  lib/quant/  browser port of the risk, position and replay maths, cross-checked against the engine at 1e-6
data/     demo portfolio, security classifications, bundled offline price, crisis, FX and €STR history
tests/    pytest (engine + api, 98% coverage) · Vitest cross-check · Playwright smoke tests
```

**Bad data is handled deliberately.** Missing tickers are retried, then filled from the offline
snapshot, then excluded with a logged reason, and the remaining weights are rescaled. Holidays
are bridged. A trading day the source skipped is found with the exchange's official calendar and
listed in `DATA`, and a change that covers several days is labelled (e.g. `4D`), not shown as "1D". Stale or delisted series and missing FX are excluded. The UI always shows
whether numbers come from `LIVE`, `SNAPSHOT` or `MIXED` data.

---

## Run it locally

These steps document how the project runs. Using the code needs written permission, see [Licence](#licence).

Prerequisites: Python 3.12, Node.js 22+.

```bash
# Engine + API
python -m venv .venv
.venv/Scripts/activate            # macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"
uvicorn api.main:app --port 8000  # http://localhost:8000/docs for the API explorer

# Web terminal (second shell)
cd web
npm install
npm run dev                       # http://localhost:3000
```

Set `MO_DATA_MODE=snapshot` to run fully offline. See [`.env.example`](.env.example).

### Quality checks

```bash
ruff check . && ruff format --check . && mypy && pytest      # engine + API
cd web && npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e
python -m tests.engine.crosscheck --update                     # after an engine change
python -m scripts.build_snapshot                              # refresh offline data
python -m scripts.build_snapshot --crises                     # refresh the saved crisis prices
python -m scripts.build_snapshot --json web/public/data/snapshot.json  # local nightly snapshot
```

CI (GitHub Actions) runs all of these on every push.

---

## Deployment

| Piece | Host | How |
|---|---|---|
| Risk engine (API) | Render, free plan, Frankfurt | `render.yaml` Blueprint; auto-deploys on push to `main` |
| Web terminal | Vercel, Hobby plan | Root directory `web`; env `NEXT_PUBLIC_API_URL` = the Render URL |
| Keep-warm | GitHub Actions | `.github/workflows/keep-warm.yml` pings `/api/health` every 10 min, Mon–Fri 08:30–22:30 Berlin time |
| Nightly snapshot | GitHub Actions | `.github/workflows/eod-snapshot.yml` builds `snapshot.json` at 22:15 Berlin on weekdays and publishes it to the data-only branch `snapshot-data` |

### Hosting: live in market hours, snapshot otherwise

Render's free plan sleeps after 15 idle minutes and takes ~30–60 s to wake. So the terminal only
uses the engine when live data is worth having:

| When | What the visitor gets | Engine |
|---|---|---|
| XETRA or NYSE open | The nightly snapshot instantly, then live data in the background (status bar switches `SNAPSHOT` → `LIVE`) | Kept warm by the keep-warm job |
| Both markets closed (evenings, weekends, exchange holidays) | The nightly snapshot only: `DATA SNAPSHOT · markets closed · as of …` | Left asleep (`STANDBY`) |
| Any time: one holding of the example, or the example with other weights | The nightly snapshot instantly; Monte Carlo VaR follows from the engine | Woken in the background |
| Any time: a security that is not in the example, single-ticker `DATA` | Computed live | Woken on demand; the status bar shows `WAKING ENGINE… 12s` |

The snapshot (≈ 350 KB) holds the demo portfolio's EUR prices since the start of the results (at least five years), the €STR rate for each
date, Monte Carlo VaR for 1Y/3Y/5Y, the crisis replays, and the next 30 days of XETRA and NYSE holidays. The site serves it at
`/data/snapshot.json` through a rewrite in `web/vercel.json` (same address, no CORS); Vercel
never builds the `snapshot-data` branch. If that file is missing (local runs, preview
deployments, before the first nightly run) the terminal uses the committed fallback
`web/public/data/snapshot.fallback.json`, built from the frozen test prices. Because the
fallback is old, the terminal then also fetches live data.

**Limitations.** GitHub starts scheduled jobs late (often 5–20 minutes) and pauses them after
60 days without repository activity. Scheduled jobs only run from `main`, so the first nightly
snapshot appears after the release that adds them (or a manual run). Market hours are regular
sessions only (no early closes such as Christmas Eve on NYSE). Measured engine memory is
~200 MB, within the free plan's 512 MB.

### Security

- **No secrets in the repo.** The full git history was scanned; configuration is environment
  variables only (see `.env.example`).
- **Rate limit:** 30 requests per minute per visitor IP across the API (health check exempt);
  the visitor IP comes from Cloudflare's `CF-Connecting-IP`, which clients cannot forge.
- **Input limits:** at most 50 holdings per portfolio, CSV uploads up to 100 KB, any request body
  over 256 KB refused before it is read.
- **CSV privacy:** uploads are parsed in memory and discarded; never written to disk or logged.
- **CORS:** browsers may call the API only from `https://mo-terminal.vercel.app`.
- **Web headers** (`web/vercel.json`): `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, HSTS (2 years), `Permissions-Policy`.

Configuration and rationale: [`api/security.py`](api/security.py).

---

## Data sources

Prices and FX from Yahoo Finance via `yfinance` (free; unofficial; for educational use). The
bundled snapshot covers the demo portfolio and common benchmarks over five years.

€STR (the risk-free rate) from the European Central Bank's Data Portal, series
`EST.B.EU000A2X2A25.WT` (free, no key). `python -m scripts.build_snapshot --rates` refreshes the
saved copy. ECB reference exchange rates fill holes in the crisis-year FX data.

Market forces (Fama-French five factors and momentum) from the Kenneth R. French Data Library. The engine downloads them
when needed. They are not stored in this repository or passed on; only our own results are shown.

## Licence

Copyright © 2026 Mohammed Omer Khan. All rights reserved. The code is public so that it can be viewed. Copying, changing,
distributing or using it needs written permission. Versions before v0.4.1 were released under the MIT License.
See [LICENSE](LICENSE).

Libraries, fonts and data remain under their own licences and terms: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
