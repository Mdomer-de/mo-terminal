// Every term of the terminal in plain words. The explanations are fixed text; the worked
// examples are filled in with the example portfolio's own numbers, taken from the reports the
// terminal shows. The short tooltips are in ../glossary.ts and must agree with these.

import { eur, num, pct } from "../format";
import { ADD_STEP } from "../quant/contribution";
import { splitByDriver } from "../quant/drivers";
import { toWeekly, wealthIndex } from "../quant/risk";
import { mean, normPpf, std } from "../quant/stats";
import { storyOutcome } from "../quant/news";
import { replayOutcome, shockOutcome } from "../quant/stress";
import { STORIES } from "../news";
import { annualise, daysBetween } from "../quant/positions";
import { EXAMPLE_START, holdingName, longDate } from "./example";
import { benchmarkValue, extremePairs, holdingRisks, worstDay, type Facts } from "./facts";

export interface Worked {
  /** The term's figure for the example portfolio. */
  value: string;
  steps: string[];
  formula?: string;
  /** What the figure says about this portfolio. */
  note?: string;
}

export interface Term {
  id: string;
  name: string;
  plain: string;
  means: string;
  watch: string;
  /** Panel of the terminal that shows it. */
  code: "RISK" | "VAR" | "DD" | "CORR" | "STRS" | "NEWS" | "PORT" | "FCTR";
  /** Null when the data does not contain it. */
  worked: (f: Facts) => Worked | null;
}

export interface TermGroup {
  id: string;
  title: string;
  terms: Term[];
}

/** Address of the hands-on Value at Risk demonstration. */
export const VAR_DEMO = "value-at-risk";

const minus = (s: string): string => s.replace("-", "−");
const p = (v: number | null, digits = 1): string => minus(pct(v, digits));
const signed = (v: number, digits = 1): string => minus(pct(v, digits, true));
const n = (v: number | null, digits = 2): string => minus(num(v, digits));
const known = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const ordinal = (k: number): string => {
  const tail = k % 100 > 10 && k % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][k % 10] ?? "th");
  return `${k}${tail}`;
};

const kpi = (f: Facts) => f.report.kpis;
const varAt = (f: Facts, confidence: number) => f.report.var_table.filter((r) => r.confidence === confidence);
/** The split by market force, with the target weights of the risk pages. */
const forces = (f: Facts) => (f.factors ? splitByDriver(f.factors, f.ds.weights) : null);
/** Average return above cash, per year. */
const extra = (f: Facts): number => mean(f.returns.portfolio) * f.returns.perYear - f.report.settings.risk_free_annual;

export const TERM_GROUPS: readonly TermGroup[] = [
  {
    id: "growth",
    title: "Growth",
    terms: [
      {
        id: "return",
        name: "Annualised return",
        plain: "How much it grew per year, on average",
        means: "One steady yearly rate that gives the same end result as all the real ups and downs.",
        watch: "It assumes the mix is reset to its starting shares every day. And it only describes the past.",
        code: "RISK",
        worked: (f) => {
          const { total_return: total, annualized_return: yearly } = kpi(f);
          const { days } = f.returns;
          return {
            value: signed(yearly),
            steps: [
              `Chain the gains and losses of all ${f.report.observations} trading days. €100 became ${eur(100 * (1 + total), 2)}.`,
              `From the first day to the last, that took ${days.toLocaleString("en-US")} calendar days.`,
              `The steady yearly rate that gets you there is ${p(yearly)}.`,
            ],
            formula: `${n(1 + total, 3)} ^ (365 / ${days}) − 1 = ${p(yearly)}`,
          };
        },
      },
      {
        id: "cagr",
        name: "CAGR",
        plain: "Yearly growth if you buy once and hold",
        means: "Compound annual growth rate. The same idea as annualised return, but for someone who bought once and never touched it.",
        watch: `It differs from the annualised return because it starts on ${EXAMPLE_START} instead of three years ago, and lets the winners grow into a bigger share.`,
        code: "PORT",
        worked: ({ positions: q }) => {
          const days = daysBetween(q.inception, q.as_of);
          return {
            value: p(q.cagr),
            steps: [
              `${eur(q.invested_eur)} on ${longDate(q.inception)} became ${eur(q.value_eur)}.`,
              `That took ${days.toLocaleString("en-US")} days.`,
              `The steady yearly rate that links the two is ${p(q.cagr)}.`,
            ],
            formula: `(${eur(q.value_eur)} / ${eur(q.invested_eur)}) ^ (365 / ${days}) − 1 = ${p(q.cagr)}`,
          };
        },
      },
      {
        id: "benchmark",
        name: "Benchmark",
        plain: "What you compare yourself with",
        means: "A simple alternative you could have bought instead. Here it is a fund that holds the world’s large stocks.",
        watch: "Beating a benchmark can come from skill, luck or simply taking more risk.",
        code: "RISK",
        worked: (f) => {
          const { invested_eur: put, inception, as_of, cagr } = f.positions;
          const now = benchmarkValue(f).at(-1) ?? put;
          const days = daysBetween(inception, as_of);
          const rate = annualise(now / put, days);
          return {
            value: `${p(rate)} a year`,
            steps: [
              `Put the same ${eur(put)} in the world fund on the same day.`,
              `It became ${eur(now)}.`,
              `That is ${p(rate)} a year, against ${p(cagr)} for this portfolio.`,
            ],
            formula: `(${eur(now)} / ${eur(put)}) ^ (365 / ${days}) − 1 = ${p(rate)}`,
          };
        },
      },
      {
        id: "rf",
        name: "Risk-free rate (€STR)",
        plain: "What your cash would have earned",
        means: "The rate banks pay each other overnight in euros, published by the European Central Bank. It is the bar any risky investment should clear.",
        watch: "You would not get exactly this rate at your own bank.",
        code: "RISK",
        worked: (f) => {
          const rate = f.report.settings.risk_free_annual;
          return { value: p(rate), steps: [`Take the €STR rate for each of the ${f.report.observations} days.`, `Average them: ${p(rate)} a year.`] };
        },
      },
      {
        id: "sharpe",
        name: "Sharpe ratio",
        plain: "Was the ride worth it?",
        means: "How much extra return you got for each unit of ups and downs. Higher is better, and above 1 is usually seen as good.",
        watch: "It punishes big gains as much as big losses, and a few good years flatter it.",
        code: "RISK",
        worked: (f) => {
          const { sharpe, annualized_volatility: vol } = kpi(f);
          const rf = f.report.settings.risk_free_annual;
          if (!known(sharpe)) return null;
          return {
            value: n(sharpe),
            steps: [
              `Average daily return, scaled to a year: ${p(extra(f) + rf)}.`,
              `Take off what cash earned, ${p(rf)}. That leaves ${p(extra(f))}.`,
              `Divide by the volatility, ${p(vol)}.`,
            ],
            formula: `(${p(extra(f) + rf, 2)} − ${p(rf, 2)}) / ${p(vol, 2)} = ${n(sharpe)}`,
          };
        },
      },
      {
        id: "sortino",
        name: "Sortino ratio",
        plain: "Sharpe, but only counting the bad days",
        means: "Nobody complains about sudden gains. Sortino measures the ride using the days below target only.",
        watch: "It is always worth asking how few bad days it was built on.",
        code: "RISK",
        worked: (f) => {
          const { sortino } = kpi(f);
          if (!known(sortino) || sortino === 0) return null;
          const downside = extra(f) / sortino;
          return {
            value: n(sortino),
            steps: [`Start from the same ${p(extra(f))} extra return.`, `Measure the ups and downs of below-target days only: ${p(downside)}.`, "Divide one by the other."],
            formula: `${p(extra(f), 2)} / ${p(downside, 2)} = ${n(sortino)}`,
          };
        },
      },
    ],
  },
  {
    id: "savings-plans",
    title: "Savings plans",
    terms: [
      {
        id: "time-weighted-return",
        name: "Time-weighted return",
        plain: "How good was the portfolio?",
        means: "The portfolio’s own growth, ignoring when you paid money in. Used to compare fund managers fairly. The number here is a small made-up example.",
        watch: "It can look fine while you personally lost money.",
        code: "PORT",
        worked: () => ({
          value: "−0.5% a year",
          steps: ["Year 1: you put in €1,000 and it grows 10%.", "Year 2: you add another €1,000, then everything falls 10%.", "Chain the two years: up 10%, down 10% leaves you 1% lower, or 0.5% a year."],
          formula: "√(1.10 × 0.90) − 1 = −0.5%",
        }),
      },
      {
        id: "money-weighted-return",
        name: "Money-weighted return (XIRR)",
        plain: "How well did your own money do?",
        means: "Your personal result, including the timing of every payment. The number here uses the same small made-up example.",
        watch: "Good timing can hide a weak portfolio, and bad timing can hide a good one.",
        code: "PORT",
        worked: () => ({
          value: "−3.7% a year",
          steps: ["You paid in €1,000 twice and ended with €1,890.", "Most of your money was there for the bad year only.", "Find the yearly rate that turns those payments into €1,890: −3.7%."],
          formula: "1,000 × (1 + r)² + 1,000 × (1 + r) = 1,890, so r = −3.7%",
        }),
      },
    ],
  },
  {
    id: "ups-and-downs",
    title: "Ups and downs",
    terms: [
      {
        id: "volatility",
        name: "Volatility",
        plain: "How bumpy the ride is",
        means: "How far returns usually land from their average. If returns followed a bell curve, about two years in three would land within this distance.",
        watch: "Real returns are not a perfect bell curve. Extreme days happen more often than it suggests.",
        code: "RISK",
        worked: (f) => {
          const daily = std(f.returns.portfolio);
          const year = n(f.returns.perYear, 0);
          const vol = kpi(f).annualized_volatility;
          return {
            value: p(vol),
            steps: [
              `On a typical day the portfolio lands ${p(daily, 2)} away from its average day.`,
              `A year had ${year} trading days here: every day on which at least one of the markets was open.`,
              `Scale one day to a year by multiplying by √${year}, which is ${n(Math.sqrt(f.returns.perYear), 1)}.`,
              `That gives ${p(vol)}.`,
            ],
            formula: `${p(daily, 3)} × √${year} = ${p(vol)}`,
          };
        },
      },
      {
        id: "ewma",
        name: "EWMA volatility",
        plain: "How bumpy it is right now",
        means: "Volatility with a short memory. Recent days count more, so it reacts quickly when markets get nervous.",
        watch: "It can calm down just as quickly as it rises.",
        code: "RISK",
        worked: (f) => {
          const { ewma_volatility: now, annualized_volatility: usual } = kpi(f);
          const feel = now > usual * 1.1 ? "rougher than usual" : now < usual * 0.9 ? "calmer than usual" : "about as bumpy as usual";
          return {
            value: p(now),
            steps: [
              "Start from yesterday’s estimate and give it 94% of the weight.",
              "Give today’s move the other 6%.",
              "Repeat every day. About half the weight ends up on the last 11 days.",
            ],
            formula: "today² = 94% × yesterday² + 6% × today’s move²",
            note: `At ${p(now)} against ${p(usual)} over the whole period, the last few weeks were ${feel}.`,
          };
        },
      },
      {
        id: "beta",
        name: "Beta",
        plain: "How much it follows the market",
        means: "How far the portfolio tends to move when the world market moves 1%. Above 1 it swings more than the market, below 1 it swings less.",
        watch: "Wall Street closes hours after Europe, so daily data misses part of the link. That is why weekly returns are the standard here. A third method, Dimson, corrects for the time gap.",
        code: "RISK",
        worked: (f) => {
          const { weekly = null, daily = null, dimson = null } = kpi(f).beta_by_method ?? {};
          if (!known(weekly)) return null;
          const weeks = toWeekly(f.returns.dates, [f.returns.portfolio]).labels.length;
          return {
            value: n(weekly),
            steps: [
              `Take ${weeks} weekly returns of the portfolio and of the world fund.`,
              "Measure how much they move together.",
              "Divide by how much the market moves on its own.",
            ],
            formula: `covariance (portfolio, market) / variance (market) = ${n(weekly)}`,
            note: `When the market moves 1%, this portfolio tends to move ${n(weekly)}%. Measured on daily returns beta is ${n(daily)}, and with the Dimson method ${n(dimson)}.`,
          };
        },
      },
      {
        id: "tracking-error",
        name: "Tracking error",
        plain: "How far it strays from the benchmark",
        means: "A low number means it behaves like the world fund. A high number means it goes its own way.",
        watch: "Straying is neither good nor bad. It only tells you how different you are.",
        code: "CORR",
        worked: (f) => {
          const te = kpi(f).tracking_error;
          return known(te)
            ? {
                value: p(te),
                steps: ["Each week, take the portfolio’s return minus the world fund’s.", "Measure how much that difference jumps around.", "Scale it to a year with √52."],
                formula: `spread of weekly differences × √52 = ${p(te)}`,
              }
            : null;
        },
      },
    ],
  },
  {
    id: "bad-days",
    title: "Bad days",
    terms: [
      {
        id: "var",
        name: "Value at Risk (VaR)",
        plain: "How bad can a normal bad day get?",
        means: "On 19 days out of 20, you would lose less than this. It is the number banks and fund managers quote most.",
        watch: "It says nothing about how bad the other days get.",
        code: "VAR",
        worked: (f) => {
          const v = kpi(f).var_95;
          const days = f.returns.portfolio.length;
          const at = (days - 1) * 0.05;
          const k = Math.floor(at + 1e-9) + 1;
          const where = at - (k - 1) < 1e-9 ? `at the ${ordinal(k)} worst day` : `between the ${ordinal(k)} and ${ordinal(k + 1)} worst day`;
          const worst = worstDay(f);
          return {
            value: eur(v * f.amount),
            steps: [
              `Line up the last ${days} days, from the worst to the best.`,
              `Step past the worst 5%. You stop ${where}, at a loss of ${p(v, 2)}.`,
            ],
            formula: `${p(v, 3)} × ${eur(f.amount)} = ${eur(v * f.amount)}`,
            note: `The worst day here, ${longDate(worst.date)}, lost ${eur(worst.loss)}.`,
          };
        },
      },
      {
        id: "var-methods",
        name: "The four ways to get VaR",
        plain: "Four methods, four different answers",
        means: "Nobody knows the future, so the terminal shows four estimates side by side. When they disagree, that is information too.",
        watch: "The rarer the event, the further the methods drift apart, and the less anyone knows.",
        code: "VAR",
        worked: (f) => {
          const euros = (confidence: number) => varAt(f, confidence).map((r) => r.var_1d_eur);
          const [historical, normal, cornish, monteCarlo] = euros(0.95);
          const range = (xs: (number | null)[]) => {
            const seen = xs.filter(known);
            return `${eur(Math.min(...seen))} to ${eur(Math.max(...seen))}`;
          };
          const mu = mean(f.returns.portfolio);
          const sigma = std(f.returns.portfolio);
          return {
            value: range(euros(0.95)),
            steps: [
              `Historical: replay the real past days. ${eur(historical)}.`,
              `Normal: assume a bell curve with the same average and spread. ${eur(normal)}.`,
              `Cornish-Fisher: the bell curve, corrected for lopsided and extreme days. ${eur(cornish)}.`,
              ...(known(monteCarlo) ? [`Monte Carlo: let a computer invent 50,000 possible days with fatter extremes than a bell curve. ${eur(monteCarlo)}.`] : []),
            ],
            formula: `Normal: ${n(-normPpf(0.05), 3)} × ${p(sigma, 3)} ${mu < 0 ? "+" : "−"} ${p(Math.abs(mu), 3)} = ${p((normal ?? NaN) / f.amount, 2)}`,
            note: `For the worst day in 100 instead of 20, they range from ${range(euros(0.99))}.`,
          };
        },
      },
      {
        id: "cvar",
        name: "CVaR, or expected shortfall",
        plain: "How bad are the worst days on average?",
        means: "VaR tells you where the bad days begin. CVaR tells you what they cost on average.",
        watch: "It rests on a small number of days, so one extreme day can move it a lot.",
        code: "VAR",
        worked: (f) => {
          const { cvar_95: c, var_95: v } = kpi(f);
          const count = f.returns.portfolio.filter((x) => x <= -v).length;
          return {
            value: eur(c * f.amount),
            steps: [`Take the days that were worse than the VaR line. There are ${count}.`, "Average their losses."],
            formula: `average of the ${count} worst days = ${p(c, 2)} = ${eur(c * f.amount)}`,
          };
        },
      },
      {
        id: "ten-day-var",
        name: "10-day VaR",
        plain: "The same question for two weeks",
        means: "How much you could lose over ten trading days, 19 times out of 20.",
        watch: "It assumes each day is independent. In a crisis, bad days come in groups.",
        code: "VAR",
        worked: (f) => {
          const [row] = varAt(f, 0.95);
          const ten = (row.var_10d ?? NaN) * f.amount;
          return {
            value: eur(ten),
            steps: [
              `Take the one-day VaR, ${eur(row.var_1d_eur)}.`,
              "Multiply by √10, which is 3.16. Risk grows with the square root of time, because good and bad days partly cancel out.",
            ],
            formula: `${eur(row.var_1d_eur)} × √10 = ${eur(ten)}`,
          };
        },
      },
      {
        id: "skewness",
        name: "Skewness",
        plain: "Are the surprises good or bad ones?",
        means: "Zero means gains and losses are balanced. Below zero means the big surprises tend to be losses, above zero that they tend to be gains.",
        watch: "A few extreme days decide the result.",
        code: "VAR",
        worked: (f) => {
          const s = kpi(f).skewness;
          return {
            value: n(s),
            steps: ["Measure how far each day is from the average.", "Cube those distances, so big moves dominate but keep their plus or minus sign.", "Average them and scale by the volatility."],
            formula: `average (distance³) / spread³ = ${n(s)}`,
          };
        },
      },
      {
        id: "kurtosis",
        name: "Excess kurtosis",
        plain: "How often do extreme days happen?",
        means: "Zero matches a bell curve. Above zero means more extreme days than the bell curve expects, which people call fat tails.",
        watch: "With fat tails, methods built on the bell curve underestimate the worst days.",
        code: "VAR",
        worked: (f) => {
          const k = kpi(f).excess_kurtosis;
          return {
            value: n(k),
            steps: [
              "Measure how far each day is from the average.",
              "Raise it to the fourth power, so extreme days dominate.",
              "Average, scale by the volatility and subtract 3, the bell curve’s own score.",
            ],
            formula: `average (distance⁴) / spread⁴ − 3 = ${n(k)}`,
          };
        },
      },
    ],
  },
  {
    id: "checking-the-model",
    title: "Checking the model",
    terms: [
      {
        id: "kupiec",
        name: "Kupiec test",
        plain: "Was VaR right as often as it promised?",
        means: "A VaR at 95% should be broken on about 1 day in 20. This test checks whether it really was.",
        watch: "It counts the breaks, but does not notice if they all came in the same week.",
        code: "VAR",
        worked: (f) => {
          const b = f.report.backtests.find((x) => x.confidence === 0.95);
          if (!b) return null;
          return {
            value: b.p_value >= 0.05 ? "Passed" : "Failed",
            steps: [
              `For each of ${b.observations} days, forecast VaR using only the 250 days before it.`,
              `Count the days that lost more than forecast: ${b.exceptions}. We expected ${num(b.expected, 1)}.`,
              `Ask how likely a gap like that is by pure luck: ${pct(b.p_value, 0)}. Below 5%, the model fails.`,
            ],
            formula: `${b.exceptions} breaks against ${num(b.expected, 1)} expected, p-value ${num(b.p_value)}`,
          };
        },
      },
      {
        id: "basel",
        name: "Basel traffic light",
        plain: "A simple green, yellow or red for the model",
        means: "Banking supervisors grade a bank’s VaR model by how often it was broken.",
        watch: "Green means “no sign of a problem”. It is not proof that the model is right.",
        code: "VAR",
        worked: (f) => {
          const b = f.report.backtests.find((x) => x.confidence === 0.99);
          if (!b) return null;
          const verdict = { green: "Not unusual, so the light is green.", yellow: "Unusual enough for a warning, so the light is yellow.", red: "Very unusual, so the light is red." };
          return {
            value: b.zone[0].toUpperCase() + b.zone.slice(1),
            steps: [
              `Count the days that broke the 99% VaR: ${b.exceptions} out of ${b.observations}. We expected ${num(b.expected, 1)}.`,
              "Work out how unusual that count would be for a correct model.",
              verdict[b.zone],
            ],
            formula: "for 250 days at 99%: 0–4 green, 5–9 yellow, 10 or more red",
          };
        },
      },
    ],
  },
  {
    id: "moving-together",
    title: "Moving together",
    terms: [
      {
        id: "correlation",
        name: "Correlation",
        plain: "Do two holdings move together?",
        means: "A score from −1 to +1. Plus one means always in step, zero means unrelated, minus one means always opposite.",
        watch: "In a crisis, correlations tend to rise just when you need them low.",
        code: "CORR",
        worked: (f) => {
          const average = kpi(f).average_correlation;
          const pairs = extremePairs(f);
          if (!known(average) || !pairs) return null;
          return {
            value: `${n(average)} on average`,
            steps: ["Take the weekly returns of two holdings.", "Check how often, and how strongly, they move the same way.", "Scale the result so it always lands between −1 and +1."],
            formula: "covariance (A, B) / (spread of A × spread of B)",
            note: `Highest here: ${pairs.most.a} and ${pairs.most.b}, ${n(pairs.most.value)}. Lowest: ${pairs.least.a} and ${pairs.least.b}, ${n(pairs.least.value)}.`,
          };
        },
      },
      {
        id: "diversification-ratio",
        name: "Diversification ratio",
        plain: "How much does mixing help?",
        means: "Compares how bumpy the holdings are on their own with how bumpy they are together. One means mixing does nothing. Higher means it calms the ride.",
        watch: "It uses daily data, so the different closing times make it look slightly too good.",
        code: "CORR",
        worked: (f) => {
          const { diversification_ratio: ratio, annualized_volatility: vol } = kpi(f);
          return known(ratio)
            ? {
                value: n(ratio),
                steps: [`Average the volatility of the ${f.ds.tickers.length} holdings, weighted by their share: ${p(ratio * vol)}.`, `Divide by the volatility of the whole portfolio: ${p(vol)}.`],
                formula: `${p(ratio * vol, 2)} / ${p(vol, 2)} = ${n(ratio)}`,
              }
            : null;
        },
      },
      {
        id: "drift",
        name: "Drift",
        plain: "How far a holding has moved from its plan",
        means: "Winners grow into a bigger share of the portfolio without you doing anything. Losers shrink.",
        watch: "More drift means more of your result depends on fewer names.",
        code: "PORT",
        worked: ({ ds, positions: q }) => {
          const gap = (x: (typeof q.positions)[number]) => x.weight - x.target_weight;
          const far = q.positions.reduce((a, b) => (Math.abs(gap(b)) > Math.abs(gap(a)) ? b : a));
          const name = holdingName(ds, far.ticker);
          const points = `${gap(far) < 0 ? "−" : "+"}${num(Math.abs(gap(far)) * 100, 1)} points`;
          return {
            value: `${name} ${points}`,
            steps: [
              `${name} started at ${p(far.target_weight)} of the portfolio.`,
              `€100 in it became ${eur(100 * (1 + far.pnl_pct))}. €100 in the whole portfolio became ${eur(100 * (1 + q.pnl_pct))}.`,
              `Today it is ${p(far.weight)}.`,
            ],
            formula: `${p(far.weight)} − ${p(far.target_weight)} = ${points}`,
          };
        },
      },
    ],
  },
  {
    id: "big-falls",
    title: "Big falls",
    terms: [
      {
        id: "max-drawdown",
        name: "Maximum drawdown",
        plain: "The worst fall from a high to a low",
        means: "What the unluckiest investor lived through: buying at the very top and watching until the very bottom.",
        watch: "A bigger fall than the worst in your history is always possible.",
        code: "DD",
        worked: (f) => {
          const dd = f.report.drawdown;
          if (!dd.trough_date) return null;
          const wealth = wealthIndex(f.returns.portfolio);
          const low = wealth[f.returns.dates.indexOf(dd.trough_date)] * f.amount;
          const high = low / (1 + dd.max_drawdown);
          return {
            value: p(dd.max_drawdown),
            steps: [
              `Follow the value of ${eur(f.amount)} and always remember the highest point so far.`,
              `It peaked at ${eur(high)}${dd.peak_date ? ` on ${longDate(dd.peak_date)}` : ""} and fell to ${eur(low)} on ${longDate(dd.trough_date)}.`,
              dd.recovery_date ? `It was back at its high on ${longDate(dd.recovery_date)}, ${dd.duration_days} days after the peak.` : "It has not been back at its high yet.",
            ],
            formula: `${eur(low)} / ${eur(high)} − 1 = ${p(dd.max_drawdown)}`,
          };
        },
      },
      {
        id: "calmar",
        name: "Calmar ratio",
        plain: "Growth compared with the worst fall",
        means: "How much yearly return you got for each point of the worst fall. Higher is better.",
        watch: "It hangs on a single event, so it changes a lot with the period you pick.",
        code: "DD",
        worked: (f) => {
          const { annualized_return: r, max_drawdown: d } = kpi(f);
          return d < 0
            ? {
                value: n(r / -d),
                steps: [`Take the annualised return, ${p(r)}.`, `Divide by the size of the worst fall, ${p(-d)}.`],
                formula: `${p(r, 2)} / ${p(-d, 2)} = ${n(r / -d)}`,
              }
            : null;
        },
      },
    ],
  },
  {
    id: "crises",
    title: "Crises and big news",
    terms: [
      {
        id: "crisis-replay",
        name: "Crisis replay",
        plain: "What if a past crash hit this portfolio?",
        means: "Takes today’s twelve holdings back to a real crisis and lives through it day by day.",
        watch: "All twelve survived, so the replay looks kinder than reality. And the next crisis will be different.",
        code: "STRS",
        worked: (f) => {
          const crisis = f.stress?.replays[0];
          const o = crisis && replayOutcome(crisis, f.ds.weights);
          if (!o) return null;
          const market = crisis.benchmark ? crisis.benchmark.growth[crisis.benchmark.growth.length - 1] - 1 : null;
          const guessed = o.holdings.filter((h) => h.path.kind === "estimated").map((h) => holdingName(f.ds, h.path.ticker));
          return {
            value: `${p(o.total_return)} in ${crisis.name.slice(0, 4)}`,
            steps: [
              `Buy the portfolio on the day the US market peaked, ${longDate(crisis.dates[0])}.`,
              `Follow every holding’s real prices, in euros, until the low on ${longDate(crisis.dates[crisis.dates.length - 1])}.`,
              `Add them up. ${eur(f.amount)} became ${eur(f.amount * (1 + o.total_return))}.`,
            ],
            formula: `sum of (share × price at the end / price at the start) − 1 = ${p(o.total_return)}`,
            note: [
              market === null ? "" : `The world stock market: ${p(market)}.`,
              guessed.length ? `No prices exist that far back for the ${guessed.join(" and the ")}, so it is estimated from its index.` : "",
            ]
              .filter(Boolean)
              .join(" "),
          };
        },
      },
      {
        id: "custom-shock",
        name: "Custom shock",
        plain: "What if I choose the crash myself?",
        means: "You decide how far US shares, European shares, interest rates and the dollar move. The terminal estimates what that does to each holding.",
        watch: "Links usually get stronger in a real crisis, so the true loss can be larger.",
        code: "STRS",
        worked: (f) => {
          const o = f.links && shockOutcome(f.links.holdings, { us: -0.3, europe: -0.3, rates: 0, dollar: 0 }, f.ds.weights);
          return o
            ? {
                value: `${p(o.total_return)} if shares fall 30%`,
                steps: [
                  "For each holding, measure how strongly it followed each of the four markets over three years.",
                  "Keep only the links that are statistically clear.",
                  "Apply your shock to every holding and add up the results.",
                ],
                formula: "for each holding: (1 + US move) ^ link × (1 + Europe move) ^ link × … − 1",
              }
            : null;
        },
      },
      {
        id: "event-analysis",
        name: "Event analysis",
        plain: "What did it do while the news was fresh?",
        means: "You look at one news story and follow the portfolio from the last close before it to the story’s last day. World stocks over the same days show whether it did better or worse than the rest.",
        watch: "Many things happen in the same weeks. The result shows what happened during the news, not what the news caused.",
        code: "NEWS",
        worked: (f) => {
          const o = storyOutcome(f.ds, STORIES[0], f.ds.weights);
          if (!o) return null;
          const r = o.period.total_return;
          const end = (1 + r) * f.amount;
          return {
            value: signed(r),
            steps: [`Take the last close before ${STORIES[0].name}, on ${longDate(o.bought)}, and invest ${eur(f.amount)} at the starting shares.`, `Hold everything until ${longDate(o.end)}: it is worth ${eur(end)}.`, "Compare the two values."],
            formula: `${eur(end)} / ${eur(f.amount)} − 1 = ${signed(r)}`,
            note: o.market ? `World stocks: ${signed(o.market.total_return)} on the same days.` : undefined,
          };
        },
      },
      {
        id: "recovery",
        name: "Time to recover",
        plain: "How long until the loss was made up?",
        means: "The number of trading days until the portfolio closed above the value it had before the news.",
        watch: "Back above the start does not mean it stays there. A new fall can follow the next day.",
        code: "NEWS",
        worked: (f) => {
          for (const story of STORIES) {
            const o = storyOutcome(f.ds, story, f.ds.weights);
            if (o && !o.gain && o.turned && o.turned_after)
              return {
                value: `${o.turned_after} trading ${o.turned_after === 1 ? "day" : "days"}`,
                steps: [`${story.name}: take the last close before it, on ${longDate(o.bought)}.`, `The story’s last day is ${longDate(o.end)}. From there, look for the first close above that value.`, `That was on ${longDate(o.turned)}. Count the trading days in between.`],
                note: "This is the newest story in the terminal whose loss has been made up.",
              };
          }
          return null;
        },
      },
    ],
  },
  {
    id: "who-adds-the-risk",
    title: "Who adds the risk",
    terms: [
      {
        id: "risk-share",
        name: "Share of the risk",
        plain: "Whose ups and downs are these?",
        means: "How much of the portfolio’s ups and downs one holding causes. A holding gets a large share if it is big, moves a lot, and moves together with the rest.",
        watch: "It describes the past years. When holdings start to move together differently, the shares change.",
        code: "FCTR",
        worked: (f) => {
          const [top] = holdingRisks(f).holdings;
          const name = holdingName(f.ds, top.ticker);
          const follows = top.risk_share / top.weight;
          return {
            value: `${name} ${p(top.risk_share)}`,
            steps: [
              `${name} is ${p(top.weight)} of the portfolio.`,
              `When the whole portfolio moves 1%, ${name} tends to move ${n(follows)}%.`,
              "Multiply the two. Done for every holding, the results add up to 100%.",
            ],
            formula: `${p(top.weight)} × ${n(follows)} = ${p(top.risk_share)}`,
          };
        },
      },
      {
        id: "component-var",
        name: "Component VaR",
        plain: "One holding’s part of a bad day",
        means: "Value at Risk is one number for the whole portfolio. This splits it into one part per holding, and the parts add up to the total again.",
        watch: "It splits the VaR that assumes a bell curve. For the worst days, switch the Risk drivers page to “The worst days”.",
        code: "FCTR",
        worked: (f) => {
          const risks = holdingRisks(f);
          const [top] = risks.holdings;
          const name = holdingName(f.ds, top.ticker);
          return {
            value: `${name} ${eur(top.var * f.amount)}`,
            steps: [`Take the VaR of the whole portfolio by the normal method: ${eur(risks.var * f.amount)}.`, `Take ${name}’s share of the risk: ${p(top.risk_share, 2)}.`, "Multiply the two."],
            formula: `${p(top.risk_share, 2)} × ${eur(risks.var * f.amount)} = ${eur(top.var * f.amount)}`,
          };
        },
      },
      {
        id: "marginal-var",
        name: "Marginal VaR",
        plain: "What would a little more of it do?",
        means: "How much a bad day would cost more, or less, if you put a little extra money into one holding.",
        watch: "It only works for small amounts. Buy a lot more, and the holding’s own swings take over.",
        code: "FCTR",
        worked: (f) => {
          const risks = holdingRisks(f);
          const most = risks.holdings.reduce((a, b) => (b.var_if_added > a.var_if_added ? b : a));
          const name = holdingName(f.ds, most.ticker);
          const [before, after] = [risks.var * f.amount, (risks.var + most.var_if_added) * f.amount];
          return {
            value: `${name} ${most.var_if_added < 0 ? "−" : "+"}${eur(Math.abs(most.var_if_added) * f.amount)}`,
            steps: [
              `Work out the VaR of the portfolio as it is: ${eur(before)}.`,
              `Put ${eur(ADD_STEP * f.amount)} of new money into ${name}, and work it out again: ${eur(after)}.`,
              "Take the difference.",
            ],
            formula: `${eur(after)} − ${eur(before)} = ${minus(eur(most.var_if_added * f.amount))}`,
            note: `Of all holdings, a little more ${name} would add the most here.`,
          };
        },
      },
    ],
  },
  {
    id: "what-drives-it",
    title: "What drives it",
    terms: [
      {
        id: "factor",
        name: "Factor",
        plain: "A force that moves many shares at once",
        means: "Shares rise and fall together for common reasons: the market as a whole, the size of a company, interest rates. The terminal measures eight of them, and how much of the ups and downs each one causes.",
        watch: "Several forces often move together. Their total is more reliable than any single one.",
        code: "FCTR",
        worked: (f) => {
          const s = forces(f);
          if (!s) return null;
          const { market } = s.risk;
          const others = 1 - s.own_risk - market;
          return {
            value: `The market ${p(market)}`,
            steps: [
              "Measure how strongly every holding follows each force.",
              "Weigh the results by each holding’s share of the money.",
              `The market causes ${p(market)} of the ups and downs, the seven other forces ${p(others)} and the companies themselves ${p(s.own_risk)}.`,
            ],
            formula: `${p(market)} ${others < 0 ? "−" : "+"} ${p(Math.abs(others))} + ${p(s.own_risk)} = 100.0%`,
          };
        },
      },
      {
        id: "factor-exposure",
        name: "Factor exposure",
        plain: "How strongly a holding follows a force",
        means: "1 means one to one. With an exposure of 1.3 to the market, a holding tends to rise 1.3% when the market rises 1% and the other forces stand still.",
        watch: "It is measured on past weeks and can be chance. The terminal shows uncertain numbers in grey.",
        code: "FCTR",
        worked: ({ ds, factors: m }) => {
          if (!m?.holdings.length) return null;
          const k = m.drivers.indexOf("market");
          const top = m.holdings.reduce((a, b) => (b.links[k] > a.links[k] ? b : a));
          const name = holdingName(ds, top.ticker);
          return {
            value: `${name} ${n(top.links[k])}`,
            steps: [`Compare ${m.weeks} weekly returns of ${name} with those of its home market and the other forces.`, `The line that fits best gives an exposure of ${n(top.links[k])} to the market.`, "So in a week when the market rises 2%:"],
            formula: `${n(top.links[k])} × 2.0% = ${p(Number(top.links[k].toFixed(2)) * 0.02)}`,
            note: `Of all holdings, ${name} follows its market most strongly.`,
          };
        },
      },
      {
        id: "r-squared",
        name: "R-squared (R²)",
        plain: "How much of it can the forces explain?",
        means: "The share of a holding’s ups and downs that the forces explain. The rest is news about the company itself.",
        watch: "A low number is normal for a single company. It does not mean the company is risky.",
        code: "FCTR",
        worked: ({ ds, factors: m }) => {
          if (!m?.holdings.length) return null;
          const by = [...m.holdings].sort((a, b) => b.r_squared - a.r_squared);
          const [most, least] = [by[0], by[by.length - 1]];
          return {
            value: `${holdingName(ds, least.ticker)} ${p(least.r_squared, 0)}`,
            steps: [
              `${holdingName(ds, most.ticker)}: the forces explain ${p(most.r_squared, 0)} of its ups and downs.`,
              `${holdingName(ds, least.ticker)}: they explain ${p(least.r_squared, 0)}, the least of all holdings.`,
              "The rest is its own:",
            ],
            formula: `100% − ${p(least.r_squared, 0)} = ${p(1 - least.r_squared, 0)}`,
          };
        },
      },
      {
        id: "alpha",
        name: "Alpha (return not explained)",
        plain: "What is left after all the forces",
        means: "The part of the return that neither cash nor any force accounts for. Managers hope it is skill. It is also luck, hindsight and everything the model leaves out.",
        watch: "These holdings were chosen knowing how they had done. So a high number proves nothing here.",
        code: "FCTR",
        worked: (f) => {
          const s = forces(f);
          if (!s) return null;
          const fromForces = Object.values(s.returns).reduce((a, b) => a + b, 0);
          return {
            value: `${signed(s.unexplained)} a year`,
            steps: [`Take the average return per year: ${p(s.total_return)}.`, `Take away the interest on cash, ${p(s.cash)}, and what the forces brought, ${p(fromForces)}.`],
            formula: `${p(s.total_return)} − ${p(s.cash)} ${fromForces < 0 ? "+" : "−"} ${p(Math.abs(fromForces))} = ${p(s.unexplained)}`,
            note: `With three years of data this is uncertain: the true number probably lies between ${signed(s.unexplained - s.margin)} and ${signed(s.unexplained + s.margin)}.`,
          };
        },
      },
    ],
  },
];

export const TERMS: readonly Term[] = TERM_GROUPS.flatMap((g) => g.terms);

/** The group an address belongs to: a group itself or one of its terms. */
export const groupOf = (topic: string): TermGroup | undefined => TERM_GROUPS.find((g) => g.id === topic || g.terms.some((t) => t.id === topic));

/** Terms whose name or plain name contains every word typed. */
export function findTerms(query: string): Term[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return TERMS.filter((t) => words.every((w) => `${t.name} ${t.plain} ${t.id}`.toLowerCase().includes(w)));
}
