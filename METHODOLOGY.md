# M-O Terminal — Methodology

Every model in the terminal: what it computes, the formula, the assumptions, the known
limitations, and references. Conventions used throughout:

- **Base currency:** EUR. Every price is converted to EUR with that day's FX rate *before*
  returns are computed, so all risk numbers include currency risk as a EUR investor feels it.
- **Returns:** simple daily returns `r_t = P_t / P_{t-1} − 1` on adjusted closes (dividends and
  splits included).
- **Portfolio:** constant weights, rebalanced daily: `r_p,t = Σ w_i · r_i,t`.
- **Annualisation:** 252 trading days.
- **Sign of VaR/CVaR:** reported as a *positive loss*. "VaR 99% = 2.35%" means a loss larger than
  2.35% of portfolio value should occur on about 1 day in 100.

---

## 1. Data management (`engine/data/`, code `DATA`)

| Step | What happens | Why |
|---|---|---|
| Fetch | yfinance adjusted closes for holdings, benchmark and FX pairs. Bulk download, then **one retry per missing ticker**. | Bulk downloads fail transiently; one retry recovers most gaps. |
| Fallback | Tickers still missing are filled from a bundled offline snapshot (`data/snapshot/prices.csv`). The status bar shows `LIVE`, `SNAPSHOT` or `MIXED`. | The terminal stays usable when the data source is down, and says so honestly. |
| Sanitise | Non-positive/non-finite prices → missing. Weekends dropped. Gaps of **≤ 5 days** forward-filled. | Exchange holidays differ (Frankfurt vs. New York); a short gap is a closed market, not a missing price. |
| FX | Quote currency inferred from the exchange suffix (`.DE` → EUR, none → USD, `.L` → GBp ÷ 100, …). `EUR/XXX` rates from `EURXXX=X`; `P_EUR = P_local / rate`. | Converts every asset to the investor's currency. |
| Quality gates | Excluded with an error: no data, last price > 10 days older than the panel (stale/delisted), < 60 prices, or no FX rates. Flagged: daily moves > 50%. | A bad series silently corrupts every downstream number. |
| Common window | The analysis starts when the **youngest** series starts; remaining weights are rescaled to 100% and a warning is logged. | Covariances need overlapping data. |

**Limitations.** Holidays are bridged with a zero return, which slightly understates volatility.
Closing times differ (Frankfurt 17:30 CET vs. New York 16:00 ET), so a US move after Europe
closes shows up in European stocks the *next* day. This *asynchronous trading* biases
cross-region correlations and betas downward (see §3). Currency inference by suffix is a
heuristic. Market open/closed status uses regular hours only, not public holidays.

---

## 2. Volatility (`engine/risk/volatility.py`)

**Sample volatility.** `σ_ann = stdev(r, ddof=1) · √252`. Every day in the window counts
equally.

**EWMA volatility (RiskMetrics 1996).**
`σ²_t = λ σ²_{t−1} + (1 − λ) r²_t`, with `λ = 0.94` and seed `σ²_0 = r²_0`; annualised as
`√(252 σ²_t)`. The weight on a day *k* days ago decays as `λ^k`, so about half of the weight sits
on the last ~11 days. It reacts quickly to new turbulence, which is why the terminal flags EWMA
vol above the long-run figure.

*Limitations:* the zero-mean assumption; λ is fixed, not estimated (a GARCH model fits it from
data — planned with the regime work in v0.7); the seed matters for the first few weeks.

*Test reference:* hand-computed recursion for `r = [1%, 2%, −1%]`, `λ = 0.9` →
`[1.0e-4, 1.3e-4, 1.27e-4]`.

---

## 3. Beta, correlation, tracking error (`engine/risk/market_sensitivity.py`)

- **Beta:** `β = Cov(r_p, r_b) / Var(r_b)` (OLS slope on the benchmark).
- **Correlation:** Pearson.
- **Tracking error:** `stdev(r_p − r_b) · √252`.

Default benchmark: `IWDA.AS`, a EUR-listed MSCI World tracker, chosen because the demo
portfolio is global and EUR-based.

*Limitation:* asynchronous closes (see §1) bias daily betas of US stocks against a European-listed
benchmark toward zero. A standard fix (Dimson betas or weekly returns) is a candidate for v0.3.

---

## 4. Value-at-Risk and Expected Shortfall (`engine/risk/var.py`, code `VAR`)

Four methods are shown side by side, at 95% and 99%, because **disagreement between methods is
itself information**.

| Method | Formula | Assumption | Main weakness |
|---|---|---|---|
| **Historical simulation** | `VaR = −q_{1−c}(r)` (empirical quantile, linear interpolation). `CVaR = −mean(r | r ≤ q_{1−c})` | The future looks like the sampled past | Blind to anything not in the window; noisy at 99% with ~750 points |
| **Parametric (normal)** | `VaR = −(μ + σ z_{1−c})`; `CVaR = σ φ(z_c)/(1−c) − μ` | Normal returns | Underestimates tail risk when returns have fat tails |
| **Cornish-Fisher (modified VaR)** | `z_cf = z + (z²−1)S/6 + (z³−3z)K/24 − (2z³−5z)S²/36`; `VaR = −(μ + σ z_cf)` | Normal corrected for skew `S` and excess kurtosis `K` | An approximation that can misbehave for extreme `S`/`K` |
| **Monte Carlo** | 50,000 draws of asset returns from a multivariate Student-t (5 df), mean = sample mean, covariance = **Ledoit-Wolf shrinkage**; t draws are rescaled so variance matches. VaR/CVaR taken from the simulated portfolio returns. | Joint t distribution, stable covariance | Model-dependent; the degrees of freedom are fixed, not fitted |

**Why Ledoit-Wolf?** With 12 assets and ~750 days the sample covariance is noisy. Shrinkage pulls
it toward a structured target, which gives a better-conditioned, more stable matrix (Ledoit &
Wolf, 2004).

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
- Rolling beta, 126 days (about six months).
- Rolling 95% historical VaR, 250 days (about a year).

The window lengths trade responsiveness against noise. Each point uses only past data, so there is
no look-ahead.

---

## 7. Correlation and diversification (`engine/risk/correlation.py`, code `CORR`)

- Pearson correlation matrix of daily EUR returns.
- Average pairwise correlation (off-diagonal mean).
- **Diversification ratio** (Choueifaty & Coignard, 2008): `DR = Σ w_i σ_i / σ_p ≥ 1`. It equals 1
  when all assets are perfectly correlated; higher values mean diversification is cutting risk.

*Limitation:* correlations are unstable and tend to rise in crises, exactly when
diversification is needed. Stress testing (v0.2) addresses this.

---

## 8. Performance (`engine/risk/performance.py`)

- Total return `Π(1 + r) − 1`; annualised return `(Π(1 + r))^{252/n} − 1` (geometric).
- Sharpe `= mean(r − r_f/252) / stdev(r − r_f/252) · √252`.
- Sortino `= mean(r − r_f/252) / DD · √252`, where `DD = √(mean(min(r − r_f/252, 0)²))`.
- The risk-free rate defaults to 0% and can be set in `PF`. A live €STR feed from the ECB is
  planned.

---

## References

- J.P. Morgan/Reuters (1996). *RiskMetrics — Technical Document*, 4th ed.
- Jorion, P. (2007). *Value at Risk: The New Benchmark for Managing Financial Risk*, 3rd ed.
- Kupiec, P. (1995). Techniques for verifying the accuracy of risk measurement models. *Journal of Derivatives*, 3(2).
- Basel Committee on Banking Supervision (1996). *Supervisory framework for the use of "backtesting" in conjunction with the internal models approach to market risk capital requirements.*
- Zangari, P. (1996). A VaR methodology for portfolios that include options. *RiskMetrics Monitor* (Cornish-Fisher VaR).
- Ledoit, O. & Wolf, M. (2004). A well-conditioned estimator for large-dimensional covariance matrices. *Journal of Multivariate Analysis*, 88(2).
- Choueifaty, Y. & Coignard, Y. (2008). Toward maximum diversification. *Journal of Portfolio Management*, 35(1).
- Acerbi, C. & Tasche, D. (2002). On the coherence of expected shortfall. *Journal of Banking & Finance*, 26(7).
