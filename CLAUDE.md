# M-O Terminal — Project Spec

## What this is
M-O Terminal is an institutional-style portfolio risk and analytics terminal:
one place for market data, risk, scenarios, factor analysis, portfolio construction,
reporting and AI-driven intelligence. It is a public, continuously updated project.

- Not affiliated with any company or platform. Never use third-party brand names or logos in the UI.
  One exception (Mo, 2026-12-23): his story on `/why` names Bloomberg and Aladdin in plain text, no logos.
  Second exception (Mo, 2026-12-23): "How it works" names the data sources (Yahoo Finance, ECB; since v0.4.2 also
  the Kenneth R. French Data Library, which the Risk drivers page credits too).
  Third exception (Mo, 2026-12-24): the contact section on `/why` links to his LinkedIn, no logo.
  Fourth exception (Mo, 2026-12-24): the News page names the companies, people and sources of its stories, no logos.
- **All rights reserved** (Mo, 2026-12-24; MIT before v0.4.1). The code is public on GitHub to be viewed. Never call it
  "open source". Notices of libraries and fonts stay in `THIRD_PARTY_NOTICES.md`.
- Educational tool. "Not investment advice" appears in the footer of every view.

## How this project is built — AI-native development
M-O Terminal is designed and directed by Mohammed Omer Khan (Mo) and **written entirely by
Claude Code**. Mo has no coding background; he owns the vision, the finance logic, the product
decisions and the quality bar. Claude Code owns the implementation.

This is stated openly and proudly in the README ("Built with Claude Code") — never hide it.

Implications for Claude Code:
- **Build the best version, not the simplest.** Use production-grade architecture, strong
  typing, proper abstractions and advanced quantitative methods wherever they add real value.
- **Mo decides, you build.** For any decision with real trade-offs (methodology, model choice,
  scope), present 2–3 options with a recommendation in plain English and let Mo choose.
- **Keep the build log.** After every session append to `BUILD_LOG.md`: date, what Mo asked
  for, the decisions he made, what was built, and problems solved. This is the evidence of
  Mo's role as the architect.
- **Explain the finance, not the syntax.** After each feature, give Mo a short plain-English
  summary of what it measures, why it matters to a portfolio manager, and its limitations —
  so he can discuss it in an interview.
- Never claim something works until tests pass and it has been run.
- **Effort follows the task.** At the start of each phase Claude Code sets its own effort level
  and says so in one line: High for new quantitative models (e.g. v0.2.5 Portfolio page) and
  hard-to-find bugs; Medium for features, hosting and design; Low–Medium for docs and small
  fixes. Mo can override at any time.

## Design principles (the platform model M-O follows)
Each principle maps to one engine module and one terminal function code.

| Principle | Engine module | Code | Version |
|---|---|---|---|
| Data management — aggregate, clean, normalize, FX-convert | `engine/data/` | `DATA` | v0.1 |
| Risk analytics — volatility, beta, VaR/CVaR, drawdown | `engine/risk/` | `RISK` | v0.1 |
| Portfolio monitoring — positions, P&L, allocation, what-if | `engine/portfolio/` | `PORT` | v0.2 |
| Stress testing & scenario analysis | `engine/scenarios/` | `STRS` | v0.3 |
| Event analysis: the portfolio during big news | `engine/scenarios/` | `NEWS` | v0.5 |
| Factor models & risk decomposition | `engine/factors/` | `FCTR` | v0.4 |
| Portfolio construction & optimization | `engine/optimize/` | `OPT` | v0.6 |
| Backtesting | `engine/backtest/` | `BTST` | v0.7 |
| Reporting | `engine/report/` | `RPT` | v0.8 |
| Intelligence — NLP sentiment, AI commentary | `engine/intel/` | `INTL` | v0.9 |

Trading/execution is out of scope (a paper-trade blotter may come later).

## Website look & feel (v0.3.2)
Design: `docs/superpowers/specs/2026-12-23-website-design.md`.
- A plain-language website a layman understands stands in front of the terminal: separate pages, no
  long scroll. White background, black text, amber as the one bold colour, red only for losses.
- It analyses one example portfolio and says so early. Never promise more than its twelve holdings.
- Page order: Home, What it answers (each question in full below it), What's inside, Terms explained,
  Panels explained, Why it exists, How it works, What's next. The full set of panels is called **Terminal**,
  never "Dashboard" (Mo, 2026-12-24).
- **Nothing is said twice** (Mo, 2026-12-24): one topic, one page. A test fails if a sentence stands on two pages.
- One product, called "Terminal". Never "Pro", "Simple" or anything that sounds like a paid version.
- Investment results start on 3 January 2022 and "since launch" on 30 November 2026 (Mo, 2026-12-24). Both
  dates are defined once, in `engine/milestones.py`; the browser gets them with the dataset.
- Website numbers come from the same snapshot and calculations as the terminal, never typed in.
  Sentences must stay true when the numbers turn bad.
- **Every new feature ships with a plain answer and its terms explained**, next to its panel.

## Terminal look & feel
The terminal (`/terminal`) and the pages next to it in the top row:
- Dark background, monospace typography, amber primary accent, green/red only for up/down.
- **Command bar** (always focused, keyboard-first): `<CODE> [TICKER] <GO>`, e.g. `RISK`,
  `STRS SAP.DE`, `PORT`. Autocomplete for codes and tickers. `HELP` lists all codes.
- Multi-panel layout: panels can show different functions side by side.
- Dense, information-first: KPI strip on top, charts and tables below, no decorative fluff.
- Status bar: data source, last update, market open/closed, app version.
- Fast: skeleton loaders, cached data, no full-page reloads.

## Architecture
```
mo-terminal/
├── engine/                # Python quant engine — pure, typed, fully tested
├── api/                   # FastAPI service exposing the engine as REST endpoints
├── web/                   # Next.js + TypeScript + Tailwind terminal frontend
├── data/                  # demo portfolio, scenario definitions
├── tests/                 # pytest (engine + api), Playwright (web smoke tests)
├── .github/workflows/     # CI: lint, type-check, tests on every push
├── README.md              # what it is, live link, screenshots, methodology, "Built with Claude Code"
├── METHODOLOGY.md         # every model: formula, assumptions, limitations, references
├── BUILD_LOG.md           # session-by-session log of Mo's decisions and what was built
├── CHANGELOG.md
└── CLAUDE.md
```

### Stack
- **Engine:** Python 3.12, pandas, numpy, scipy, statsmodels, arch (GARCH), scikit-learn
- **API:** FastAPI, pydantic models, response caching
- **Web:** Next.js, TypeScript, Tailwind, a charting library suited to financial data
  (check its license and attribution requirements before use)
- **Data:** yfinance (prices), FRED / ECB (rates, FX), Kenneth French data library (factors),
  a free news API for v0.9 — keys only via environment variables
- **Quality:** ruff, mypy, pytest with coverage, ESLint, GitHub Actions CI
- **Hosting:** web on Vercel; API on a free-tier Python host (check current free-tier
  limits and sleep behaviour before choosing). Every push to `main` auto-deploys.

## Engineering rules
- Engine is framework-free: no FastAPI or web imports inside `engine/`.
- Full type hints; pydantic schemas at the API boundary.
- Every quantitative function is tested against a hand-checked or published reference value.
- Handle bad data deliberately: missing prices, holidays, delisted tickers, FX gaps, failed
  downloads. Degrade gracefully with a clear message — never crash.
- Base currency EUR; non-EUR holdings converted with daily FX.
- Default demo portfolio: DAX stocks, US large caps, broad ETFs. Users can edit it or upload
  a CSV (`ticker,weight`).
- No secrets in the repo. No dead code. Consistent naming.

## Roadmap
- [x] **v0.1 — Foundation & core risk:** monorepo, CI, deployed skeleton, command bar, data
      layer with FX; annualized & EWMA volatility, beta, historical / parametric /
      Monte Carlo VaR (95/99%), CVaR, max drawdown, rolling metrics, correlation heatmap.
- [x] **v0.2 — Speed, interactivity & Portfolio page:** client-side risk maths (cross-checked
      against the engine), market-clock hosting with nightly snapshots, clickable tabs,
      command palette, linked views; Portfolio page (allocation, P&L, what-if simulator with
      Sparplan); €STR risk-free rate; premium design pass. Ships phase by phase:
      v0.2.1 data & speed · v0.2.2 hosting · v0.2.3 interactivity · v0.2.4 design ·
      v0.2.5 Portfolio page · v0.2.6 €STR (completes v0.2). Design moved ahead of the Portfolio page (Mo, 2026-12-19).
- [x] **v0.3 — Stress testing:** historical replays (2008 GFC, COVID crash 2020, 2022 rate
      shock) and custom multi-factor shocks (equities, rates, FX).
      Shipped as v0.3.0 crisis replays · v0.3.1 custom shocks.
- [x] **v0.3.2 — Website (before v0.4, Mo, 2026-12-23):** the website, every term explained, six plain
      questions, and the terminal explained.
- [x] **v0.3.3 — What-if and Stress test pages (Mo, 2026-12-23):** both left the Portfolio page and the
      terminal's panels for pages of their own in the top row.
- [x] **v0.4 — Factor models:** Fama-French 5-factor + momentum regressions, risk
      decomposition (systematic vs. idiosyncratic), marginal & component VaR per holding.
      Page "Risk drivers" in the top row (Mo, 2026-12-23). Ships as v0.4.0 who adds the risk ·
      v0.4.2 what drives it. (v0.4.1: licence and contact.)
- [x] **v0.5 — News page (Mo, 2026-12-24):** what the portfolio did during six big news stories. Stories are written
      by hand in `web/lib/news.ts` with checked sources; no AI text. Later phases moved back by one.
- [ ] **v0.6 — Portfolio construction:** min-variance, max-Sharpe, risk parity,
      Black-Litterman with user views; constraints (weight caps, sector limits, turnover);
      efficient frontier; current vs. optimized comparison.
- [ ] **v0.7 — Backtesting:** rebalancing strategies with transaction costs, performance
      attribution, benchmark comparison.
- [ ] **v0.8 — Reporting:** one-click PDF risk report.
- [ ] **v0.9 — Intelligence:** headline sentiment per holding, volatility regime detection,
      AI-written daily risk briefing.

## Release routine (every version)
Each roadmap phase ships to production on its own (e.g. v0.2.1, v0.2.2, …), never half-built:
unfinished features stay hidden (feature flags if needed).
1. Build on a branch. CI green: lint, types, tests.
2. Bump the version in `engine/__init__.py`, `pyproject.toml` and `web/package.json`
   (a test keeps them in step; the status bar shows it).
3. Update `CHANGELOG.md`, `METHODOLOGY.md` and README (features, screenshots).
4. Append the session summary to `BUILD_LOG.md`, labelled e.g. "v0.2.1 (V2·P1)".
5. Show Mo a summary and a preview, and **wait for his OK** before merging.
6. Merge to `main`, tag `vX.Y.Z` and push. Confirm the Vercel and Render deploys are green.
7. LinkedIn: no post per release. Mo asks for one project-summary post at milestones.
