# M-O Terminal — Methodology

Every model in the terminal: what it computes, the formula, the assumptions, the known
limitations, and references. Conventions used throughout:

- **Base currency:** EUR. Every price is converted to EUR with that day's FX rate *before*
  returns are computed, so all risk numbers include currency risk as a EUR investor feels it.
- **Returns:** simple daily returns `r_t = P_t / P_{t-1} − 1` on adjusted closes (dividends and
  splits included).
- **Portfolio:** constant weights, rebalanced daily: `r_p,t = Σ w_i · r_i,t`.
- **Annualisation (v0.4.4, `engine/annual.py`):** by what the data really holds, not a fixed 252 days.
  - `P`, the return days per year: `n / (D / 365)`, with `n` daily returns over `D` calendar days. A return
    day is a day on which at least one market in the list traded, the currency market included. Germany and the
    US have different holidays, so the demo portfolio has about 260 a year. A list with German shares only has
    about 254.
  - Volatility, EWMA, Sharpe, Sortino and daily tracking error use `√P`. Weekly figures use √52.
  - Yearly returns use calendar time: `(1 + total)^(365 / D) − 1`.
- **Sign of VaR/CVaR:** reported as a *positive loss*. "VaR 99% = 2.35%" means a loss larger than
  2.35% of portfolio value should occur on about 1 day in 100.

---

## 1. Data management (`engine/data/`, code `DATA`)

| Step | What happens | Why |
|---|---|---|
| Fetch | yfinance adjusted closes for holdings, benchmark and FX pairs. Bulk download, then **one retry per missing ticker**. | Bulk downloads fail transiently; one retry recovers most gaps. |
| Fallback | Tickers still missing are filled from a bundled offline snapshot (`data/snapshot/prices.csv`). The status bar shows `LIVE`, `SNAPSHOT` or `MIXED`. | The terminal stays usable when the data source is down, and says so honestly. |
| Sanitise | Non-positive/non-finite prices → missing. Weekends dropped. Gaps of **≤ 5 days** forward-filled. | Exchange holidays differ (Frankfurt vs. New York), so every security needs a value on every date. |
| Gap check (v0.2.7) | Each day without a price is compared with the **official calendar of the security's exchange**. A trading day without a price is reported as a warning in `DATA`; a holiday is only noted. | Sources sometimes skip a trading day. The next price change then covers several days and must not be read as one. |
| FX | Quote currency inferred from the exchange suffix (`.DE` → EUR, none → USD, `.L` → GBp ÷ 100, …). `EUR/XXX` rates from `EURXXX=X`; `P_EUR = P_local / rate`. | Converts every asset to the investor's currency. |
| Quality gates | Excluded with an error: no data, last price > 10 days older than the panel (stale/delisted), < 60 prices, or no FX rates. Flagged: daily moves > 50%. | A bad series silently corrupts every downstream number. |
| Common window | The analysis starts when the **youngest** series starts; remaining weights are rescaled to 100% and a warning is logged. | Covariances need overlapping data. |

### One-day changes and missing prices (`engine/data/gaps.py`, v0.2.7)

"1D" and "Today" are the change between the last two dates. For each security the engine counts the
trading days that change really covers:

- **One:** a normal daily change.
- **More than one** (the source had no price on the days before): the change is labelled with the
  number of days, e.g. `+4.14% 4D`.
- **Unknown** (no price on the latest trading day): a dash instead of a change. Bridging would show
  0%, or only the currency move for a US share.

The Portfolio page names the affected holdings, because they distort its "Today" figure. A price for
today is expected one hour after the exchange opens, so a market that is still closed is not
reported. Risk numbers do not change: gaps are still bridged with zero returns followed by the whole
move, which leaves the total return exact and barely moves volatility or VaR.

**Limitations.** Holidays and gaps are bridged with a zero return, which slightly understates
volatility. Before New York opens, a US holding's "1D" shows only the overnight dollar move. Indices,
crypto and exchanges without a calendar are not checked for gaps. An unscheduled market closure
counts as a gap until the calendar library is updated.
Closing times differ (Frankfurt 17:30 CET vs. New York 16:00 ET), so a US move after Europe
closes shows up in European stocks the *next* day. This *asynchronous trading* biases
cross-region correlations and betas toward zero (see §3 for the estimators that correct it). Currency inference by suffix is a
heuristic. Market open/closed status uses regular session hours and the published XETRA and
NYSE holidays (from the nightly snapshot); early closes are not modelled.

### Days that are not over (`engine/data/gaps.py`, `market.py`, v0.4.4)

A day counts in the risk figures only when it is complete. The latest day is left out of every return
series (volatility, VaR and its backtest, drawdown, correlation, Monte Carlo, crisis comparison) while one of
these holds:

- a market in the list that trades that day has not been closed for at least 15 minutes, or
- a security whose market traded that day has no price for it yet.

A market that is closed all day (a holiday) does not hold the day up. The latest price still counts in the
portfolio's current value, "1D" and "Today", and `DATA` names the day that was left out.

Without this rule, an evening on which Frankfurt has closed and New York is still trading would enter the VaR
backtest as a full day.

**A known gap.** The source has no closing prices for the European-listed funds on 18 and 21 December 2026: IWDA.AS,
EXS1.DE, and also EUNL.DE, the same world fund on XETRA. So one cannot fill in for the other. The days are
bridged and labelled as described above. No price is made up.

### One dataset, sliced per lookback (v0.2)

The engine cleans and FX-converts a portfolio **once** over the longest lookback (5 years) and
builds the 1Y and 3Y views by slicing that panel from each window's start date
(`engine/data/dataset.py`). Lookback windows are `years × 365.25` calendar days back from
today. Only the data-quality notes depend on the window (for example, how many holiday gaps
were bridged), so they are recorded per lookback. A regression test proves that slicing gives
**exactly** the v0.1 per-lookback results on frozen data, for every output.

### Where each number is computed (v0.2)

| Computed in the browser (TypeScript, `web/lib/quant/`) | Computed on the server (Python engine) |
|---|---|
| Every metric in sections 2–8 except Monte Carlo VaR | Data download, cleaning and FX (`POST /api/dataset`) |
| Recomputed on every toggle with no network request | Monte Carlo VaR/CVaR, 50,000 scenarios (`POST /api/mc`), cached by a SHA-256 hash of its inputs |
| Average €STR per lookback, for Sharpe and Sortino (§8) | €STR download from the ECB, once a day in the background |
| Buy-and-hold positions, P&L and allocation (§9) | What-if plans that start before the loaded prices, up to ten years back (`POST /api/whatif`), cached the same way |
| What-if plans within the loaded prices (§9) | |

The browser downloads the dataset once per portfolio, then recomputes the report for
any lookback, beta method, notional or risk-free rate locally (about 3–40 ms).

**The Python engine stays the reference.** The TypeScript code is a line-by-line port. A
cross-check test feeds it the same frozen dataset and requires every output to match the
engine's golden reports (all KPIs, VaR rows, backtests, holdings, correlations, drawdown,
histogram and every time series, for 1Y/3Y/5Y × daily/weekly/Dimson), and every field of the
buy-and-hold positions (§9), and the €STR averages with the Sharpe and Sortino ratios that use
them (§8). The statistical building
blocks (normal quantile and CDF, chi-square tail, binomial CDF, quantiles, moments, histogram)
are also checked against numpy/scipy reference values.

**Tolerance:** `|ts − py| ≤ max(10⁻⁶ · max(|ts|, |py|), 10⁻⁹)`, i.e. a relative difference of
one in a million, with an absolute floor of 10⁻⁹ for values close to zero, where a relative
test is meaningless. Remaining differences come from floating-point summation order and
from solving the small Dimson regression with normal equations instead of an SVD.

### Snapshot or live data (v0.2)

Outside market hours prices do not move, so the demo portfolio is served from a snapshot built
at 22:15 Berlin time each weekday, after both XETRA (17:30) and NYSE (22:00 Berlin) have closed.
It contains the same dataset the engine would return, plus the engine's Monte Carlo
results, so every number equals what a live request would have produced at that moment. While
either exchange is open the terminal fetches live data and labels it `LIVE`; a snapshot is
labelled `SNAPSHOT` with its timestamp. A snapshot whose last price is more than four days old
is treated as stale and live data is fetched instead.

---

## 2. Volatility (`engine/risk/volatility.py`)

**Sample volatility.** `σ_ann = stdev(r, ddof=1) · √P` (`P`: return days per year, see Conventions). Every day in the window counts
equally.

**EWMA volatility (RiskMetrics 1996).**
`σ²_t = λ σ²_{t−1} + (1 − λ) r²_t`, with `λ = 0.94` and seed `σ²_0 = r²_0`; annualised as
`√(P σ²_t)`. The weight on a day *k* days ago decays as `λ^k`, so about half of the weight sits
on the last ~11 days. It reacts quickly to new turbulence, which is why the terminal flags EWMA
vol above the long-run figure.

*Limitations:* the zero-mean assumption; λ is fixed, not estimated (a GARCH model fits it from
data — planned with the regime work in v0.9); the seed matters for the first few weeks.

*Test reference:* hand-computed recursion for `r = [1%, 2%, −1%]`, `λ = 0.9` →
`[1.0e-4, 1.3e-4, 1.27e-4]`.

---

## 3. Beta, correlation, tracking error (`engine/risk/market_sensitivity.py`)

- **Beta:** `β = Cov(r_p, r_b) / Var(r_b)` (OLS slope on the benchmark).
- **Correlation:** Pearson.
- **Tracking error:** `stdev(r_p − r_b) · √P`, with `P` = return days per year for daily and `52` for weekly returns.

Default benchmark: `IWDA.AS`, a EUR-listed MSCI World tracker, chosen because the demo
portfolio is global and EUR-based.

### The non-synchronous closing bias

Every daily return is measured from one close to the next, but markets close at different
times: Amsterdam (where the benchmark trades) at 17:30 CET, New York at 22:00 CET. Split each
day's market news into the part that arrives while both are open (`v`) and the part that arrives
after Amsterdam has closed (`u`). A US stock prices both parts the same day; the benchmark only
prices `u` the next morning:

```
r_US,t = β (v_t + u_t)          r_bench,t = v_t + u_{t−1}
```

The daily covariance only sees the shared `v_t`, so

```
β_daily = β · Var(v) / (Var(v) + Var(u))      (biased toward zero)
```

and correlation is biased toward zero in the same way. The news is not lost, it is *misdated*:
it shows up as a correlation between today's US return and *tomorrow's* benchmark return. This
is a measurement artefact, not a property of the stock. Getting it wrong understates the
portfolio's market risk (beta), overstates how independent the US holdings are, and overstates
tracking error.

On the demo data (live, 2023-12-01 to 2026-11-30, 778 trading days) the effect is large: SPY,
an S&P 500 fund, shows a daily beta of **0.53** to a world index that is about 70% US, and AAPL
shows 0.40. European holdings, which close at the same time as the benchmark, barely move.

### Three estimators (toggle: `DAILY` / `WEEKLY` / `DIMSON`, default weekly)

| Method | Estimate | Why it works | Cost |
|---|---|---|---|
| **Daily** | OLS on daily returns | Uses all the data; correct when assets and benchmark close together | Biased by non-synchronous closes |
| **Weekly** (default) | OLS on compounded Friday-to-Friday returns, `R_week = Π(1 + r_d) − 1`; tracking error annualised with √52 | A one-day misalignment is small relative to a five-day return: 4 of every 5 after-close shocks land in the same week | ~5× fewer observations (≈155 weeks over 3 years), so noisier; a small bias remains |
| **Dimson** (±1 day) | Regress `r_a,t = α + b₋₁ r_b,t−1 + b₀ r_b,t + b₊₁ r_b,t+1 + ε`; `β = b₋₁ + b₀ + b₊₁` | The lead term `b₊₁` picks up the US news the benchmark prices the next day; the lag term covers the reverse case (an asset that reacts late) | Two extra parameters estimated from the same data; small-sample noise |

For the Dimson method, correlation and tracking error use the matching lead/lag-adjusted
covariance `Cov* = Σ_{k=−1..1} Cov(r_a,t, r_b,t+k)`: correlation `= Cov* / (σ_a σ_b)` (capped to
[−1, 1]) and tracking error `= √(σ_a² + σ_b² − 2 Cov*) · √P`.

The toggle spans one lag *and* one lead. A lag alone (benchmark on day `t−1`) captures assets that
react late to the benchmark; for US stocks against a European-listed benchmark the missing
co-movement sits in the **lead** (benchmark on day `t+1`), so a lag-only regression would leave
the bias untouched. Dimson (1979) uses leads and lags together for this reason.

**Why weekly as the default?** It removes most of the bias, it is model-free (no extra
parameters) and is a common practitioner choice. Dimson recovers the full
effect in theory but its extra coefficients are noisier.

**Before and after (demo data, betas to IWDA.AS):**

| | Daily | Weekly | Dimson |
|---|---|---|---|
| SPY | 0.53 | 1.05 | 1.21 |
| AAPL | 0.40 | 1.01 | 1.27 |
| SAP.DE (same close as benchmark) | 1.03 | 1.28 | 0.99 |
| Portfolio | 0.68 | 0.93 | 0.97 |
| Portfolio tracking error | 11.5% | 7.8% | 7.2% |

*Test references:* the closed-form model above with `Var(u) = Var(v)` and `β = 1.2` gives daily
`0.60`, weekly `1.2 · 9/10 = 1.08` (4 of 5 after-close shocks fall in the same Monday-to-Friday
week), Dimson `1.20`, daily correlation `0.5` and Dimson correlation `1.0`; all are checked
on 60,000 simulated days. An exact lead/lag relation `r_a,t = 0.5 r_b,t + 2 r_b,t+1 + 0.25 r_b,t−1`
gives a Dimson beta of exactly 2.75. Weekly compounding is checked by hand: five days at +1% give
`1.01⁵ − 1 = 5.101%`.

*Limitations:* weekly returns keep a residual bias (one day in five) and are noisier; the Dimson
estimate is noisier still and its lead term uses the next day's benchmark return, so the
latest day's beta waits one day for that data. Neither fixes differences in *holidays*. VaR,
volatility and drawdown are unaffected: they use the portfolio's own return series.

---

## 4. Value-at-Risk and Expected Shortfall (`engine/risk/var.py`, code `VAR`)

Four methods are shown side by side, at 95% and 99%, because **disagreement between methods is
itself information**.

| Method | Formula | Assumption | Main weakness |
|---|---|---|---|
| **Historical simulation** | `VaR = −q_{1−c}(r)` (empirical quantile, linear interpolation). `CVaR = −mean(r | r ≤ q_{1−c})` | The future looks like the sampled past | Blind to anything not in the window; noisy at 99% with ~750 points |
| **Parametric (normal)** | `VaR = −(μ + σ z_{1−c})`; `CVaR = σ φ(z_c)/(1−c) − μ` | Normal returns | Underestimates tail risk when returns have fat tails |
| **Cornish-Fisher (modified VaR)** | `z_cf = z + (z²−1)S/6 + (z³−3z)K/24 − (2z³−5z)S²/36`; `VaR = −(μ + σ z_cf)` | Normal corrected for skew `S` and excess kurtosis `K` | An approximation that can misbehave for extreme `S`/`K` |
| **Monte Carlo** | 50,000 draws of asset returns from a multivariate Student-t (5 df), mean = sample mean, covariance = **sample covariance** (see below); t draws are rescaled so variance matches. VaR/CVaR taken from the simulated portfolio returns. | Joint t distribution, past covariances | Model-dependent; the degrees of freedom are fixed, not fitted |

**Why the sample covariance (v0.4.4)?** With 12 holdings and 250 or more days it is reliable, and it gives
the simulation exactly the portfolio's own past volatility. Until v0.4.3 the covariance was always shrunk
(Ledoit & Wolf, 2004), which weakens the links between holdings. That lowered the simulated risk of the demo
portfolio by about 5% over one year and 1.4% over three.

**When shrinkage stays:** with fewer than **10 days per holding** (under 120 days for 12 holdings) the
sample covariance is mostly noise, and Ledoit-Wolf is used instead.

**Why Student-t?** Daily equity returns have fatter tails than the normal distribution (the demo
portfolio's excess kurtosis is about 4). A t distribution with 5 df puts more probability on large
moves *while keeping the same variance*.

**10-day VaR** uses square-root-of-time: `VaR_10 = VaR_1 · √10`. This assumes i.i.d. returns and
ignores volatility clustering and the drift.

**Test references:** `z_0.95 = 1.6448536`, `z_0.99 = 2.3263479` (normal tables); normal ES at
95% for σ = 1% equals 2.0627%; Cornish-Fisher reduces exactly to the normal when `S = K = 0`;
Monte Carlo (normal) converges to the closed form within 2%.

### VaR backtesting

A model is only as good as its track record. The terminal re-estimates a 250-day historical VaR
every day and counts **exceptions**, days when the next day's loss exceeded the forecast.

- **Kupiec (1995) proportion-of-failures test:**
  `LR = −2 ln[(1−p)^{n−x} p^x] + 2 ln[(1−x/n)^{n−x} (x/n)^x] ~ χ²(1)`.
  A low p-value (< 0.05) means the exception count does not match the confidence level.
- **Basel traffic light:** zone from the binomial cumulative probability of the exception count:
  green < 95%, yellow < 99.99%, red otherwise. For 250 days at 99% this gives 0–4 green, 5–9
  yellow, 10+ red (Basel Committee, 1996).

*Test references:* `n = 250, x = 5, c = 99%` → `LR = 1.957`, `p = 0.162`; zone boundaries match the
Basel table.

*Limitation:* Kupiec tests only the *number* of exceptions, not whether they cluster (the
Christoffersen independence test is a natural next step).

---

## 5. Drawdown (`engine/risk/drawdown.py`, code `DD`)

Wealth index `W_t = Π(1 + r_s)`, starting at 1. Drawdown `DD_t = W_t / max(1, max_{s≤t} W_s) − 1`.
The initial capital counts as a peak, so a portfolio that only falls from day one shows the right
loss. Reported: maximum drawdown, peak, trough, recovery date (first time wealth regains the
peak), duration (peak → recovery, calendar days) and current drawdown. Calmar = annualised return
/ |max drawdown|.

*Test reference:* returns `[+10%, −20%, +10%, +20%]` → max drawdown −20%, peak day 1, trough day 2,
recovery day 4.

---

## 6. Rolling metrics (`engine/risk/rolling.py`, code `ROLL`)

- Rolling volatility, 63 days (about a quarter).
- Rolling beta, 126 days (about six months), using the selected beta method: weekly rolls over
  25 weekly returns and each value is carried from the Friday its week ends; Dimson runs the
  lead/lag regression inside each window.
- Rolling 95% historical VaR, 250 days (about a year).

The window lengths trade responsiveness against noise. Each point uses only past data, so there is
no look-ahead.

---

## 7. Correlation and diversification (`engine/risk/correlation.py`, code `CORR`)

- Pearson correlation matrix of EUR returns, following the beta-method toggle: daily returns,
  weekly returns, or the Dimson-style adjustment `C = Γ₀ + Γ₁ + Γ₁ᵀ` (contemporaneous covariance
  plus the lag-one cross-covariances in both directions), scaled by the standalone volatilities.
- Average pairwise correlation (off-diagonal mean).
- **Diversification ratio** (Choueifaty & Coignard, 2008): `DR = Σ w_i σ_i / σ_p ≥ 1`. It equals 1
  when all assets are perfectly correlated; higher values mean diversification is cutting risk.

*Limitation:* the diversification ratio uses the daily covariance, so it shares the closing-time
bias (it overstates diversification between US and European holdings). Correlations are unstable and tend to rise in crises, exactly when
diversification is needed. Stress testing (v0.3) addresses this.

---

## 7a. Pair analysis (`web/lib/quant/pair.ts`, code `PAIR`)

For two holdings A and B, on daily EUR returns over the selected lookback:

| Output | Formula | Reads as |
|---|---|---|
| Correlation | Pearson ρ(A, B) | How closely the two move together |
| Rolling correlation | ρ over each trailing 63-day window | Whether that relationship is stable or breaks down in stress |
| Slope (β) | Cov(A, B) / Var(B) | A's average daily move per 1% move in B |
| Intercept (α) | mean(A) − β · mean(B) | A's average daily return not explained by B |
| R² | ρ² | Share of A's daily variance explained by B |

Checked against numpy (`corrcoef`, `polyfit`) and pandas (`rolling().corr()`) at 1e-12.

**Limitations.** Uses daily returns, so a US/European pair shows the closing-time bias of §3. The
panel therefore also shows the correlation from the `CORR` matrix, which uses the selected
estimator (weekly by default). A fitted line describes the average relationship, not causation,
and 63 days is a short window (standard error of ρ ≈ 0.12 when ρ ≈ 0).

## 8. Performance (`engine/risk/performance.py`)

- Total return `Π(1 + r) − 1`; annualised return `(Π(1 + r))^{365/D} − 1` (compound, `D` calendar days).
- Sharpe `= mean(r − r_f/P) / stdev(r − r_f/P) · √P`.
- Sortino `= mean(r − r_f/P) / DD · √P`, where `DD = √(mean(min(r − r_f/P, 0)²))`.

### Risk-free rate (`engine/data/rates.py`, v0.2.6)

`r_f` is the average **€STR** (euro short-term rate) over the lookback. €STR is the volume-weighted
trimmed mean rate at which euro-area banks borrow unsecured overnight. The ECB publishes it every
TARGET business day (Data Portal series `EST.B.EU000A2X2A25.WT`). It fits a EUR-based portfolio:
it is what cash in euros earned over the same period.

- **Alignment:** each date takes the latest rate published for that day or before it, so weekends
  and TARGET holidays carry the previous rate. No later rate is ever used.
- **Average:** the simple mean over the lookback's *return* dates. 1Y, 3Y and 5Y therefore each get
  their own rate, and the 5Y average includes the negative rates of 2021–22.
- **Effect:** a constant rate lowers the mean return, not the volatility, so Sharpe falls by exactly
  `r_f / σ` (annual rate over annualised volatility). No other number uses the rate.

On the frozen 2026-11-30 data:

| Lookback | Average €STR | Sharpe at 0% → €STR | Sortino at 0% → €STR |
|---|---|---|---|
| 1Y | 2.10% | 0.96 → 0.82 | 1.48 → 1.24 |
| 3Y | 2.70% | 1.49 → 1.30 | 2.18 → 1.89 |
| 5Y | 2.18% | 1.14 → 1.00 | 1.71 → 1.49 |

- **Manual rate:** `PF` accepts a fixed rate from −5% to 20% instead (0% gives the ratios without a risk-free rate).
- **Availability:** the ECB's server can take 10 seconds or hang, so no request waits for it. The API
  answers from the rates it holds, first a copy saved in the repository
  (`data/snapshot/estr.csv`), and refreshes them once a day in the background. `DATA` shows the
  latest rate, the averages and whether the saved copy is in use. If no rate exists for the period,
  the ratios use 0% and the tooltip says so.

**Limitations.** €STR is quoted on a 360-day year; it is used as quoted, which understates the
yearly rate by a factor 365/360 (about 0.04 points at 2.7%). One average per lookback ignores that
the rate moved within it. €STR is an interbank rate, not what a private investor earns on cash. The
saved copy carries its last value forward until live rates arrive.

## 9. Portfolio monitoring (`engine/portfolio/`, code `PORT`, v0.2.5)

The Portfolio page answers a different question from the risk pages: *what would an investor who
bought this portfolio once own today?*

### Buy-and-hold positions (`positions.py`, browser port `web/lib/quant/positions.ts`)

- **Inception** is 3 January 2022, defined once in the engine (`engine/milestones.py`) and sent to the
  browser with the prices. On that day the amount invested
  (default €1,000,000, editable under *Edit holdings*) is split at the target weights `w_i` and
  turned into fractional shares at the EUR close: `shares_i = invested · w_i / P_i(0)`.
- **A later start.** If a holding or the benchmark has no prices back to that day, the result starts on
  the first day all of them have one. The page shows that date and names the holding.
- Nothing is rebalanced afterwards. Value `V(t) = Σ shares_i · P_i(t)`; the **drifted weight**
  `V_i(t) / V(t)` moves away from the target as prices move; **drift** is the difference in
  percentage points.
- P&L in € and % per holding and in total; **today** is the change from the previous close.
- **CAGR** `= (V(T) / invested)^{365/d} − 1` with `d` calendar days since inception (actual/365).
- The benchmark line and its CAGR buy the benchmark with the same amount on the same day.
- Prices are dividend-adjusted closes, so dividends count as reinvested in the same holding. The source
  adjusts old prices after each new dividend, so the number of **shares** includes the reinvested ones and
  rises slightly over time. Start date, cost and return do not change because of it.
- The browser computes positions from the same dataset as the risk pages; a cross-check test
  proves it matches the Python engine to 1e-6 on every field.

**Two portfolio definitions, on purpose.** The risk pages (`RISK`, `VAR`, `DD`, …) model a
**constant-weight** portfolio, rebalanced to target every day: that describes the *strategy* and
keeps risk comparable across lookbacks. The Portfolio page models **buy-and-hold**: that describes
*what an investor actually owns*. Over the years they diverge because winners grow into larger
weights (NVDA from 7% to about 17% in the demo). Every headline number states its basis:
`3Y · constant weights · €1.00M notional` on the risk pages, `since <date> · buy-and-hold` here.

**Why a fixed start, and why this day (v0.3.5).** Until v0.3.4 the result began on the first day of a
rolling five-year window. That day moved forward every day, so P&L and CAGR changed even when no price did.
The effect is large: at the close of 23 December 2026 the same portfolio shows about 16% a year from
3 January 2022, but 21% from 8 March 2022. The start is now the first trading day of 2022: a plain calendar date, not picked for a good result. It lies
one day before a peak, so the 2022 fall is fully included. The risk pages still use rolling 1Y, 3Y and 5Y
lookbacks, because risk should describe the recent past.

**Price history.** The engine loads prices from the start of the five-year lookback or from seven days
before inception, whichever is earlier. Without this, 3 January 2022 would leave the data in January 2027.
The seven days matter for exchanges that were closed on that day (London, Toronto, Tokyo, Sydney): their
previous close is carried onto it, as on any other holiday.

**Hindsight before launch.** The holdings were chosen in November 2026. Every result before then is a
backtest of a list picked with knowledge of what had done well, so it flatters the portfolio.
**Since launch** (`since_launch`) shows the part without that advantage: €1,000,000 at target weights at the
close of 30 November 2026, against the benchmark bought the same day. It is a total return and never annualised,
because a few weeks say nothing about a year. It is shown whether or not the portfolio is ahead. It is
hidden for a visitor's own list or benchmark, and until there is a price after the launch day.

### The same numbers on the website (`web/lib/site/`, v0.3.2)
Home and What's inside show these positions for the example portfolio with the standard settings:
€1,000,000 bought on 3 January 2022 and held, dividends reinvested. World
stocks are the benchmark, bought with the same amount on the same day. "Down 20% in 2022" is the
deepest fall of that buy-and-hold value below its previous high. It differs from the maximum drawdown
on the risk pages, which uses constant weights over the chosen lookback.

What it answers and Terms explained use the terminal's own report (three years, constant weights), so
Value at Risk, drawdown, Sharpe ratio and the rest are the terminal's figures, not a second
calculation. Only growth starts on 3 January 2022, buy-and-hold. Terms explained writes out each step with
these inputs. The Value at Risk slider applies the same historical method at 90% to 99%.

These pages always use the nightly snapshot and show its price date. The questions in full share one source
with the terminal, which may be newer, and follow the visitor's own list.

### Allocation

Today's value grouped by holding, sector, country, currency or asset class. Classifications come
from a curated table (`data/securities.csv`: the eleven standard equity sectors; funds as
Diversified, Fixed Income or Commodities; country of the issuer, or of the index for a fund).
Tickers outside the table are shown as **Unclassified**, never guessed. The donut colours the five
largest groups and folds the rest into a grey *Other* slice; the legend lists every group.

### What-if simulator (`whatif.py`, browser port `web/lib/quant/whatif.ts`, code `WHIF`)

Since v0.3.3 it has a page of its own. Plans within the loaded prices are computed in the browser and
cross-checked against the engine to 1e-6. Older plans run on the engine (`POST /api/whatif`).

- **Inputs:** a period of up to ten years ending no later than the latest close (at first: since
  3 January 2022), a lump sum and/or
  a monthly amount (a *Sparplan*).
- **Cash flows:** the lump sum buys at the first close of the period; the monthly amount buys at
  the close of the first trading day of every month, starting with the first month. Every purchase
  splits at today's target weights into fractional shares. No rebalancing, costs or taxes.
- **Benchmark:** the identical payments, on the identical days, buy the benchmark instead.
- **Profit by holding:** value today minus the cash that went into that holding; the contributions
  add up to the total profit.
- If a holding has no prices at the requested start, the plan starts at the first date with
  prices for every holding, and the result says so.

**Money-weighted vs time-weighted return.** With payments arriving over time, "the return" has two
honest answers:

- **Money-weighted (XIRR)** — the investor's experience. The rate `r` solving
  `Σ_k CF_k / (1 + r)^{(d_k − d_0)/365} = 0`, with payments in as negative flows and the final
  value as a positive one. It rewards good timing: money that arrived before a rally counts more.
  With a lump sum only it equals the CAGR. Solved by Newton's method from 10%, falling back to
  bisection on a bracketed interval when Newton leaves `r > −100%` or stalls; tested against the
  published spreadsheet XIRR example (37.336%) and an independent root-finder.
- **Time-weighted** — the portfolio's own performance, independent of the investor's deposits:
  each day's return `r_t = (V_t − CF_t) / V_{t−1} − 1` removes that day's payment, and the daily
  returns are chained and annualised. This is the standard used to compare managers (GIPS).

**Max drawdown and worst month** are measured on the time-weighted index, so a large deposit cannot
hide a fall, and the account's growth from new money is never mistaken for a gain.

**Limitations.** No transaction costs, taxes, FX spreads or cash drag; fractional shares are assumed
available. Dividends are reinvested in the paying holding (adjusted prices), not in the plan. One start
date is one path: another day would give another result, as the example above shows.
Today's weights apply to the whole past period, which is look-ahead: the simulator shows how
*this* portfolio would have done, not what an investor could have chosen then. History before a
security listed (or before the data starts) is unavailable, and survivorship bias applies: the
holdings are today's survivors.

---

## 10. Stress testing and news (`engine/scenarios/`, codes `STRS` and `NEWS`)

VaR describes a bad *ordinary* day. A crisis replay answers another question: what would these
holdings have lost if a past crisis happened to them again, day by day?

| Crisis | First day (US market peak) | Last day (US market low) |
|---|---|---|
| 2008 financial crisis | 2007-10-09 | 2009-03-09 |
| COVID crash 2020 | 2020-02-19 | 2020-03-23 |
| 2022 rate shock | 2022-01-03 | 2022-10-12 |

The dates are the closing high and low of the US large-cap index. They are the same for every
portfolio. A portfolio's own low can fall on another day, so the page shows that point too.

### Replay (`replay.py`)

- `g_i(t)` is the value on day `t` of €1 put into holding `i` on the first day: adjusted price in EUR
  on `t` divided by the one on the first day.
- Portfolio: `V(t) = Σ w_i · g_i(t)`. Bought once and held: **no rebalancing inside the crisis**.
- Worst point: `min V(t) − 1`. Worst day: the lowest `V(t) / V(t−1) − 1`.
- P&L per holding: `w_i · (g_i(T) − 1)`. These add up exactly to the portfolio's return; the "share of
  loss" is each part divided by the total.
- Weights are either the **target** weights (as on the risk pages) or **today's** drifted weights from
  the Portfolio page. The browser applies them (`web/lib/quant/stress.ts`), cross-checked against the
  engine to 1e-6.
- **Worst day / VaR** divides the worst day by today's 1-day historical VaR 99% of the same holdings
  at the same weights.

### Holdings without prices in a crisis (`stand_ins.py`)

A younger holding is **estimated and always labelled**, and the page shows the estimated share of the
portfolio.

- Its stand-in is the share index of its home exchange: `g(t) = (I_t / I_0)^β`, in the holding's own
  currency, then converted to EUR.
- `β` is the weekly beta to that index over the latest three years (1 with under a year of data).
- An index fund younger than its index (EXS1.DE, and IWDA.AS as the benchmark) follows the index
  one-for-one.
- **Why a power and not `β × return`:** in a trial on 2008, the straight line gave one share a loss of
  127%. The power form cannot pass −100%, and it cut the mean error per holding from 13.0 to 7.8
  percentage points.
- Without a home index (crypto, for example) the holding is left out, the others are scaled up to
  100%, and the page says how much is missing.
- **A failed download is never estimated.** It is reported as an error and tried again on the next
  request.

### Data

- Prices since 2007 come from the regular source. A saved copy of the three crises
  (`data/snapshot/crises.csv`) serves tests and offline use.
- The source has no euro exchange rates for most of August 2008. Those days are filled with the
  **ECB's official reference rates** (`data/snapshot/crises_fx.csv`).

**Checks.** Each demo crisis was recomputed in a separate script without engine code, from raw
closes, dividends added by hand and ECB rates: 2008 −44.37% (engine −44.34%), COVID −31.69%
(−31.41%), 2022 −19.37% (−19.29%). The differences come from the time of day of the exchange rate.

**Limitations.**
- **The world index of 2008 leaves out dividends** (v0.4.4). The world fund did not exist yet, so a price index stands
  in, while the portfolio's own prices include dividends. With dividends the world's loss would be about 1.3 to 1.5
  points smaller. The page says so. COVID and 2022 use the fund itself.
- History does not repeat: these are three past crises, not a forecast of the next one.
- **Survivorship bias:** today's holdings all survived 2008, so the replay looks kinder than reality was.
- A company in 2008 was a different business from today's, with other debts and products.
- Estimates know the market's fall, not the company's own news, and betas usually rise in a crisis.
- No trading costs, taxes, forced selling or recovery period.

### Custom shocks (`sensitivities.py`, `shock.py`, v0.3.1)

A replay is tied to one crisis. A custom shock asks "what if US shares fall 20% and the dollar drops
10%?". Four markets can be moved, and **only what the user sets moves**.

| Market | Series | Unit |
|---|---|---|
| US shares | US large-cap index | % |
| European shares | Euro-area large-cap index | % |
| Interest rates | US 10-year government bond yield | percentage points |
| Dollar | Dollar against the euro; minus = the dollar falls | % |

**Step 1: measure each holding's links.** One regression per holding, on Friday-to-Friday changes over
three years, in the holding's own currency:

`ln(1 + r_i) = a + b_us · ln(1 + r_us) + b_eu · ln(1 + r_eu) + b_r · Δyield + b_$ · ln(1 + r_$) + e`

- **A link counts only if it is statistically clear.** The weakest one is dropped and the rest measured
  again until every `|t| ≥ 2`. A dropped link is zero and shown as a dash.
- US and European shares move together, so a regression can give a share a false *negative* link to one
  of them. When the two signs disagree, only the stronger link stays.
- **US-listed holdings take the dollar in full** (`b_$ = 1`), through the conversion to EUR. For the
  others it is measured: a world fund listed in Amsterdam still holds US shares (0.60).
- With under a year of prices a holding borrows the links of its home index and is labelled
  `ESTIMATED`. A failed download is never estimated.

**Step 2: apply the shock.**

`R_i = (1 + US)^b_us × (1 + Europe)^b_eu × exp(b_r × points) × (1 + dollar)^b_$ − 1`

No loss can pass −100%. The portfolio return is `Σ w_i · R_i`. Returns multiply, so each holding's
return is split between the markets in proportion to its log terms; the parts add up exactly. The
browser does this step (`web/lib/quant/stress.ts`), cross-checked against the engine to 1e-6.

**Which rule for unclear links?** Tested on 54 large US and European securities, using today's links to
predict the three crises:

| Rule | Mean error per holding | Shares with a negative link to a share market |
|---|---|---|
| Keep every link | 15.8 points | 26 |
| Rates and dollar never count | 15.6 | not counted |
| Drop unclear links, step by step | 15.4 | 7 |
| **The same, and only the stronger of two opposite share links** | 15.6 | **0** |

The errors are the same within noise. The last rule was chosen because its links make sense: no share
gains when shares crash. "Never" would hide the bond fund's rate risk, its largest risk.

**Model check.** The page feeds each crisis's real market moves into the model and shows the result next
to the replay. Demo portfolio, target weights:

| Crisis | Model | Replay | Gap |
|---|---|---|---|
| 2008 | −50.5% | −44.3% | −6.1 points |
| COVID 2020 | −32.5% | −31.4% | −1.1 |
| 2022 | −18.1% | −19.3% | +1.2 |

A portfolio is predicted much better than a single holding (mean error about 15 points), because the
errors partly cancel.

**Checks.** The bond fund's rate link is −5.6% per point, in line with the duration of about six years
such funds publish. All links were recomputed in a separate script without engine code.

**Limitations.**
- **A rate shock alone looks harmless** (+2 points: −0.3% on the demo portfolio), because over the last
  three years most shares had no clear link to rates. In 2022 rates rose 2.3 points *and* shares fell by
  a quarter. To test that, move both: "Stagflation" or "2022-sized".
- Links come from the last three years. In a crisis shares fall together and links usually rise.
- A link close to the threshold can appear or vanish from one day to the next.
- `Explained` (R²) is often 20–60% for a single share. The rest is company news, which no market shock shows.
- Only US 10-year rates are used, not euro rates or credit spreads. The dollar is the only currency
  that moves: pounds, francs and Hong Kong dollars keep their value in euros.
- The shock is instant: no recovery, trading costs or forced selling.

### News stories (`news.py`, browser port `web/lib/quant/news.ts`, code `NEWS`, v0.5.0)

What did these holdings do while a big news story was fresh? It is the replay from above on a short stretch of recent prices,
so the same function calculates it.

- **Start:** the last close before markets could react ("from"). News after the European close on day `t` starts at the close of `t`.
  `V(t) = Σ w_i · P_i(t) / P_i(from)`, no rebalancing, dividends reinvested, in EUR.
- **First trading day** `V(from + 1) − 1`, **full period** `V(to) − 1` and **lowest point** `min V(t) − 1` from start to end. A story of
  one trading day has a single figure.
- **Back above the start:** the first close after the period with `V(t) > 1`. If there is none, the page says "Not yet". A day still in
  progress does not count.
- **A story that ended with a gain** (`V(to) > 1`) has nothing to recover. The page shows the first close with `V(t) ≤ 1`, when the gain was
  gone, and ranks the holdings by gain.
- **Per holding:** `w_i · (P_i(to) / P_i(from) − 1)`, times the notional. The parts add up to the portfolio's result.
- **Chart:** from five trading days before the start to the recovery or the latest price; ten trading days after the story for a gain;
  never shorter than the last key date. A key date without trading is marked on the next trading day.
- **Young holdings:** a holding without prices back then is left out, the rest is scaled up to 100%, and the page says how much is missing.

| Story | From | To | First day | World | Period | World | Lowest | Turned |
|---|---|---|---|---|---|---|---|---|
| Nvidia's November crisis | 2026-11-06 | 2026-11-20 | +1.55% | +0.93% | −5.10% | −3.63% | −5.10%, 20 Nov | not by 24 Dec 2026 |
| First month of the Iran war | 2026-02-27 | 2026-03-30 | −0.86% | +0.22% | −7.35% | −4.70% | −8.21%, 27 Mar | back 17 Apr 2026 |
| Trump's tariffs | 2025-04-02 | 2025-04-08 | −4.64% | −4.88% | −11.22% | −9.02% | −11.98%, 7 Apr | back 9 May 2025 |
| Germany's spending plan | 2025-03-04 | 2025-03-05 | +1.32% | −1.43% | one day | | | gone 7 Mar 2025 |
| The DeepSeek shock | 2025-01-24 | 2025-01-27 | −1.58% | −1.64% | one day | | | back 28 Jan 2025 |
| The August 2024 crash | 2024-07-31 | 2024-08-05 | −2.07% | −0.98% | −6.60% | −7.09% | −6.60%, 5 Aug | back 16 Aug 2024 |

Example portfolio at target weights. Mo worked these values out separately before the page was built; a test holds the engine to them
within 0.1 points, and the browser matches the engine to 1e-6.

**Limitations.**
- **It shows what happened during the news, not what the news caused.** Company results, interest rates and other news fell into the same
  weeks. A proper event study would subtract the move expected from the market; here world stocks stand beside the result instead.
- **European prices close before US prices.** The same evening's news can hit US shares today and European shares tomorrow, so a first day
  can look mild (August 2024).
- **The stories were picked because they were big.** They say nothing about how often such weeks happen.
- **The end of a story is a choice.** After 20 November 2026 the portfolio fell further, to −6.8% on 16 December. The chart shows that.
- Target weights are applied at each start, so it is not what a portfolio held since 2022 lost. The switch "today's holdings" does not
  change that: it uses the weights of today, not those of the day.

---

## 11. Risk drivers (`engine/risk/contribution.py`, code `FCTR`, v0.4.0)

**Question answered:** which holding causes the portfolio's risk? A holding's own volatility does not say.
What counts is how it moves together with everything else.

| Figure | Formula | Adds up to |
|---|---|---|
| **Share of the risk** | `s_i = w_i · cov(r_i, r_p) / var(r_p)` | 100% |
| **Its part of the VaR** (component VaR) | `s_i · VaR_parametric` | The parametric VaR of §4 |
| **€10,000 more** (marginal VaR) | `VaR(w + 1% in i) − VaR(w)`, paid with new money | – |
| **Sell it all** | `VaR(w without i, held as cash) − VaR(w)` | Not the total: each sale also changes how the rest cancel out |
| **The worst days** | `−w_i · mean(r_i | r_p ≤ −VaR_hist)`, as a share of CVaR | The historical CVaR of §4 |

Daily returns in EUR over the selected lookback, constant weights, the same data as `VAR`. "€10,000 more" is
1% of the notional, so it changes with it. Weights are the target weights or today's drifted ones.

**One choice worth knowing.** The parametric VaR contains the portfolio's average daily return. A pure split
would credit each holding with its own average, which makes past winners look less risky. The average is
therefore spread in proportion to the risk shares.

**Two views on purpose.** The share of the risk uses all days and assumes that ups and downs are alike. The
worst days assume no distribution but rest on few days: 39 at 95% over three years, 8 at 99%.

**On the demo portfolio** (three years to 30 November 2026, 95%; drifted since 3 January 2022):

| Holding | Money, target | Risk | Money, drifted | Risk |
|---|---|---|---|---|
| SAP | 12.0% | 16.5% | 9.5% | 8.9% |
| NVIDIA | 7.0% | 15.2% | 17.3% | 42.3% |
| US bond fund | 8.0% | 1.2% | 4.0% | 0.4% |

**Test references:** Jorion's two-currency example ($2M at 5%, $1M at 12%, unrelated: 41.0% and 59.0% of the
VaR), two equal unrelated holdings (50/50), cash (0%), a hedge (negative), the worst days by hand, and a full
recalculation of the VaR for every change. The browser matches the engine to 1e-6. The figures were also
recomputed in a separate script without engine code, from freshly downloaded prices.

**Limitations.**
- The shares describe the past. They move when volatilities or correlations change.
- Component and marginal VaR assume normal returns. Compare with the worst days.
- Marginal VaR holds for small amounts only.
- Frankfurt closes hours before New York. Daily returns miss part of the link between the two, which slightly
  understates how much German and US shares add to each other's risk.
- A share of the risk is not a recommendation to sell. It says nothing about the return a holding may bring.

---

## 12. Market drivers (`engine/factors/`, code `FCTR`, v0.4.2)

**Question answered:** which common forces move the portfolio, and how much of its return is theirs?

**Model.** One least-squares regression per holding, on weekly (Friday to Friday) EUR returns above €STR:

`r_i = a_i + Σ_k b_ik · f_k + e_i`

| Force | Measured by |
|---|---|
| The market | Fama-French market return of the home region, above €STR |
| Value or growth | HML: cheap minus expensive firms, by book value |
| Company size | SMB: small minus large firms |
| Profitability | RMW: high minus low profits |
| Investment | CMA: cautious minus fast-growing firms |
| Momentum | MOM (WML): recent winners minus recent losers |
| Interest rates | Weekly change of the US 10-year yield, in percentage points |
| The dollar | Change in the value of one US dollar in EUR |

- **All eight stay in** every regression. Leaving out weak ones holding by holding would make the parts impossible to add up. A link
  with a t-statistic below 2 in size is shown in grey.
- **Home region:** US, Europe or developed world. A security the terminal does not know, and that is not listed in the US, is
  measured against all three and keeps the best fit, because a fund on US shares can be listed in Frankfurt.
- **Window:** the latest 156 weeks up to the last complete week in the factor data, which appears about a month late. The lookback
  switch does not change it. All holdings share the same weeks; a younger holding (at least 52 weeks) shortens the window for
  all, and the page says so. A holding with less is left out and the others are scaled up.
- **Currency (a choice):** the US market is measured in dollars, so the exchange rate appears under "The dollar", as in the
  stress test. The European and world markets are converted to EUR. A world fund's currency effect therefore stays inside its
  market. The styles are differences between two groups of shares, in which the currency almost cancels out.

**Risk.** With `w` the weights and `r_p` the portfolio's return above cash, the share of force `k` is

`Σ_i w_i · b_ik · cov(f_k, r_p) / var(r_p)`

The share of the companies themselves is what is left to 100%. A share is negative when the force worked against the rest.

**Return.** Average weekly returns × 52: cash (average €STR) + `Σ_i w_i · b_ik · mean(f_k)` for each force + the unexplained part
`Σ_i w_i · a_i` (alpha). The range of the unexplained part is `± t(97.5%) · standard error`, with the errors of
the holdings and their correlation taken into account. The sum is an arithmetic average, so it is a little above the compound growth
rate in the `RISK` panel.

**On the demo portfolio** (target weights, 156 weeks to 30 October 2026):

| | Share of the risk | Return a year |
|---|---|---|
| The market | 73.1% | +14.6% |
| Value or growth | 6.6% | −3.1% |
| Company size | 1.3% | +0.7% |
| Profitability, investment, momentum, interest rates | −2.7% | −1.0% |
| The dollar | 2.5% | −0.7% |
| Companies / not explained | 19.2% | +10.3% (+3.1% to +17.5%) |
| Interest on cash | – | +2.7% |
| **Total** | **100%** | **+23.4%** |

**Why three years.** Links measured on one window were used to explain the year after it, over 20 years:

| Window | Explained next year, holdings | Portfolio |
|---|---|---|
| 1 year | 54.0% | 84.1% |
| 2 years | 58.4% | 84.8% |
| 3 years | 60.0% | 85.3% |
| 4 years | 59.7% | 85.6% |
| 5 years | 60.3% | 85.6% |

Beyond three years little is gained, and older data hides that companies change.

**Test references:** made-up returns with known links give those links back; links, t-statistics and R² equal statsmodels' OLS;
the parts add up to 100% and to the total return; one holding alone gives its own R². Known facts hold: the US index
fund follows the US market at 0.97 (99% explained), JPMorgan leans to value (+1.06), NVIDIA to growth (−1.11), the US
bond fund falls when interest rates rise (−5.7% per point). The browser matches the engine to 1e-6. The published split was
recomputed in a separate script without engine code, from freshly downloaded prices, factors and €STR: every share of the risk
agrees within 0.15 percentage points, every return within 0.05.

**Data source.** Kenneth R. French Data Library, daily files for the US, Europe and developed markets. No licence to pass them on was
found, so they are downloaded into the engine's memory, never stored in this repository and never sent to a visitor. Tests use
generated numbers. If the source is down, the example shows the last published result with its date; for other lists the page
says that the data is not available.

**Limitations.**
- **The unexplained return is not skill.** The example's shares were chosen knowing they had done well. It also holds luck and
  everything the model leaves out, such as industries.
- It describes the past. A force's return over three years says little about the next three.
- Several forces move together (value and investment above all). Single links are uncertain; their total is reliable.
- A single company is hard to explain: only 24% of Deutsche Telekom's ups and downs are.
- US and world funds listed in Europe close hours before New York, which hides about a fifth of their link. The page marks them.
- The European and world files are in dollars and are converted with Friday's exchange rate.

---

## References

- Fama, E. & French, K. (2015). A five-factor asset pricing model. *Journal of Financial Economics*, 116(1).
- Fama, E. & French, K. (2012). Size, value, and momentum in international stock returns. *Journal of Financial Economics*, 105(3).
- Carhart, M. (1997). On persistence in mutual fund performance. *Journal of Finance*, 52(1) (momentum).
- French, K. *Data Library*. Tuck School of Business, Dartmouth College.
- J.P. Morgan/Reuters (1996). *RiskMetrics — Technical Document*, 4th ed.
- Jorion, P. (2007). *Value at Risk: The New Benchmark for Managing Financial Risk*, 3rd ed.
- Litterman, R. (1996). Hot Spots™ and Hedges. *Journal of Portfolio Management*, 23(5) (splitting risk over positions).
- Tasche, D. (2000). *Risk contributions and performance measurement*. TU München (Euler allocation, CVaR contributions).
- Kupiec, P. (1995). Techniques for verifying the accuracy of risk measurement models. *Journal of Derivatives*, 3(2).
- Basel Committee on Banking Supervision (1996). *Supervisory framework for the use of "backtesting" in conjunction with the internal models approach to market risk capital requirements.*
- Zangari, P. (1996). A VaR methodology for portfolios that include options. *RiskMetrics Monitor* (Cornish-Fisher VaR).
- Ledoit, O. & Wolf, M. (2004). A well-conditioned estimator for large-dimensional covariance matrices. *Journal of Multivariate Analysis*, 88(2).
- Choueifaty, Y. & Coignard, Y. (2008). Toward maximum diversification. *Journal of Portfolio Management*, 35(1).
- Dimson, E. (1979). Risk measurement when shares are subject to infrequent trading. *Journal of Financial Economics*, 7(2).
- Scholes, M. & Williams, J. (1977). Estimating betas from nonsynchronous data. *Journal of Financial Economics*, 5(3).
- Acerbi, C. & Tasche, D. (2002). On the coherence of expected shortfall. *Journal of Banking & Finance*, 26(7).
- Bacon, C. (2008). *Practical Portfolio Performance Measurement and Attribution*, 2nd ed. (time- and money-weighted returns).
- European Central Bank (2019). *The euro short-term rate (€STR) methodology and policies.*
- Sharpe, W. (1994). The Sharpe ratio. *Journal of Portfolio Management*, 21(1).
- CFA Institute (2020). *Global Investment Performance Standards (GIPS) for Firms* (time-weighted returns).
