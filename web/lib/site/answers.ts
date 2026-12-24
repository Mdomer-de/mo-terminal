// The nine questions every portfolio manager has to answer: one sentence for the overview, and
// the figure with its explanation for its own page. Every sentence has a wording for good
// and bad outcomes. Figures come from Facts, so they equal the terminal's.

import { eur, num, pct } from "../format";
import { annualise, daysBetween } from "../quant/positions";
import { splitByDriver } from "../quant/drivers";
import { storyOutcome, type StoryOutcome } from "../quant/news";
import type { Weights } from "../quant/report";
import { replayOutcome, type ReplayOutcome } from "../quant/stress";
import { STORIES, type Story } from "../news";
import type { FactorModel, StressReplay } from "../types";
import { holdingName, longDate, millions, monthOf, sectorName } from "./example";
import { benchmarkValue, extremePairs, holdingRisks, marketName, todaysWeights, worstDay, type Facts } from "./facts";

export type QuestionId = "growing" | "bad-day" | "falls" | "2008" | "news" | "together" | "inside" | "adds-risk" | "drives-it";

export interface Question {
  id: QuestionId;
  question: string;
  /** What to look for, or what the answer leaves out. */
  hint: [title: string, text: string];
  /** The professional name. */
  called: string;
  /** Its entry in Terms explained, and its panel in the terminal. */
  term: string;
  code: string;
}

export const QUESTIONS: readonly Question[] = [
  {
    id: "growing",
    question: "Is it growing?",
    hint: ["What to look for", "The gap between the two lines. It shows whether picking these holdings beat simply buying everything."],
    called: "CAGR against a benchmark",
    term: "cagr",
    code: "PORT",
  },
  {
    id: "bad-day",
    question: "How bad can a bad day get?",
    hint: ["What it can’t tell you", "How bad the worst days get."],
    called: "Value at Risk (VaR)",
    term: "value-at-risk",
    code: "VAR",
  },
  {
    id: "falls",
    question: "How far has it fallen?",
    hint: ["Why managers care", "People tend to sell near the bottom. Knowing what a normal fall looks like helps you sit through one."],
    called: "Maximum drawdown",
    term: "max-drawdown",
    code: "DD",
  },
  {
    id: "2008",
    question: "What if 2008 happened again?",
    hint: ["What it can’t tell you", "The next crisis will be different. These holdings also all survived 2008, which makes the result look kinder than it was."],
    called: "Stress testing",
    term: "crisis-replay",
    code: "STRS",
  },
  {
    id: "news",
    question: "How did big news hit it?",
    hint: ["What it can’t tell you", "What caused the move. Other news happened in the same weeks, and European prices close before US prices."],
    called: "Event analysis",
    term: "event-analysis",
    code: "NEWS",
  },
  {
    id: "together",
    question: "Do the holdings move together?",
    hint: ["What to look for", "Short bars are good news. They mean one holding can hold steady while another drops."],
    called: "Correlation of weekly returns",
    term: "correlation",
    code: "CORR",
  },
  {
    id: "inside",
    question: "Where is the money now?",
    hint: ["What to look for", "A holding that has grown far beyond its starting share. It now decides more of your result than you planned."],
    called: "Allocation and drift",
    term: "drift",
    code: "PORT",
  },
  {
    id: "adds-risk",
    question: "Which holding adds the most risk?",
    hint: ["What to look for", "A risk bar much longer than its money bar. That holding moves more of your result than its size suggests."],
    called: "Risk contribution",
    term: "risk-share",
    code: "FCTR",
  },
  {
    id: "drives-it",
    question: "What is really driving it?",
    hint: ["What it can’t tell you", "Whether the result was skill. These holdings were chosen knowing how they had done, and what is not explained can be luck."],
    called: "Factor analysis",
    term: "factor",
    code: "FCTR",
  },
];

const minus = (s: string): string => s.replace("-", "−");
const size = (v: number, digits = 1): string => pct(Math.abs(v), digits);
const upper = (s: string): string => s[0].toUpperCase() + s.slice(1);
const YEARS: Record<number, string> = { 1: "one year", 3: "three years", 5: "five years" };
export const period = (years: number): string => YEARS[years] ?? `${years} years`;

export interface Answer {
  big: string;
  means: string;
  /** Extra line for the hint, when it depends on the numbers. */
  more?: string;
}

// --- Is it growing? ---------------------------------------------------------------------

/** Two changes that round to the same percentage are called the same. */
const same = (a: number, b: number): boolean => Math.round(a * 100) === Math.round(b * 100);

export function growingSentence(total: number, market: number, name = "the market"): string {
  const own = Math.round(total * 100);
  const start = own > 105 ? "It more than doubled" : own > 0 ? `It grew ${own}%` : own < 0 ? `It lost ${-own}%` : "It ended where it started";
  if (same(total, market)) return `${start}, the same as ${name}.`;
  if (total > market) return own < 0 ? `${start}, but ${name} lost more.` : `${start}, and beat ${name}.`;
  return own < 0 && market < 0 ? `${start}, and ${name} lost less.` : `${start}, but ${name} did better.`;
}

const yearly = (rate: number): string => (Math.round(rate * 1000) === 0 ? "stayed level" : `${rate > 0 ? "grew" : "lost"} ${size(rate)} a year`);

export function growing(f: Facts): Answer {
  const q = f.positions;
  const now = benchmarkValue(f).at(-1) ?? q.invested_eur;
  const market = annualise(now / q.invested_eur, daysBetween(q.inception, q.as_of));
  return {
    big: q.value_eur >= 1e6 ? millions(q.value_eur) : eur(q.value_eur),
    means: `That is what ${eur(q.invested_eur)} invested on ${longDate(q.inception)} is worth now. It ${yearly(q.cagr)}. ${upper(marketName(f.ds))} ${yearly(market)}.`,
  };
}

// --- How bad can a bad day get? ---------------------------------------------------------

export function badDay(f: Facts, confidence: 0.95 | 0.99): Answer {
  const v = confidence === 0.95 ? f.report.kpis.var_95 : f.report.kpis.var_99;
  const worst = worstDay(f);
  return {
    big: eur(v * f.amount),
    means: `On ${confidence === 0.95 ? "19 days out of 20" : "99 days out of 100"}, ${eur(f.amount)} in this portfolio lost less than this.`,
    more: `The worst one here, ${longDate(worst.date)}, lost ${eur(worst.loss)}.`,
  };
}

// --- How far has it fallen? -------------------------------------------------------------

export function falls(f: Facts): Answer {
  const d = f.report.drawdown;
  if (!d.trough_date) return { big: "0%", means: `It never fell below its starting value or an earlier high in ${period(f.years)}.` };
  return {
    big: minus(pct(d.max_drawdown, 1)),
    means: `Its biggest fall in ${period(f.years)}, ${d.peak_date ? `from ${longDate(d.peak_date)} to` : "down to its lowest point on"} ${longDate(d.trough_date)}. ${d.recovery_date ? `It was back at its old high by ${longDate(d.recovery_date)}.` : "It has not been back at its old high yet."}`,
  };
}

// --- What if 2008 happened again? -------------------------------------------------------

/** Everyday names of the replayed crises: on the button, and in the question. */
const CRISES: Record<string, [button: string, inQuestion: string]> = {
  "gfc-2008": ["2008 crisis", "2008"],
  "covid-2020": ["COVID 2020", "the COVID crash"],
  "rates-2022": ["2022 rate shock", "2022"],
};
export const crisisButton = (r: StressReplay): string => CRISES[r.id]?.[0] ?? r.name;
export const crisisQuestion = (r: StressReplay): string => `What if ${CRISES[r.id]?.[1] ?? r.name} happened again?`;

export interface CrisisAnswer extends Answer {
  outcome: ReplayOutcome;
  market: number | null;
  /** Names of the holdings estimated from an index, in a sentence; empty when none is. */
  estimated: string;
}

export function crisis(f: Facts, replay: StressReplay): CrisisAnswer | null {
  const outcome = replayOutcome(replay, f.ds.weights);
  if (!outcome) return null;
  const r = outcome.total_return;
  const guessed = outcome.holdings.filter((h) => h.path.kind === "estimated").map((h) => holdingName(f.ds, h.path.ticker));
  const g = replay.benchmark?.growth;
  const left = outcome.left_out_share > 0.0005 ? ` ${pct(outcome.left_out_share, 0)} of the portfolio has no prices for that time and is left out.` : "";
  return {
    outcome,
    market: g ? g[g.length - 1] - 1 : null,
    big: `${r < 0 ? "−" : "+"}${size(r)}`,
    means: `Holding this portfolio from ${longDate(replay.dates[0])} to ${longDate(replay.dates[replay.dates.length - 1])}, ${eur(f.amount)} would have ${r < 0 ? "lost" : "gained"} ${eur(Math.abs(r) * f.amount)}.`,
    estimated: `${guessed.length ? `Estimated from an index, because there are no prices that far back: ${guessed.join(", ")}.` : ""}${left}`.trim(),
  };
}

// --- How did big news hit it? ------------------------------------------------------------

const change = (r: number, amount: number): string => (r === 0 ? `${eur(amount)} would have stayed the same` : `${eur(amount)} would have ${r < 0 ? "lost" : "gained"} ${eur(Math.abs(r) * amount)}`);
const moved = (r: number): string => (Math.round(r * 1000) === 0 ? "stayed level" : `${r < 0 ? "lost" : "gained"} ${size(r)}`);

/** Whether a loss was made up, or a gain lasted. */
export function sinceThen(o: StoryOutcome): string {
  if (o.gain) return o.turned ? `The gain was gone by ${longDate(o.turned)}.` : "The gain has lasted so far.";
  return o.turned ? `It was back above its starting value on ${longDate(o.turned)}.` : "It is not back above its starting value yet.";
}

export function news(f: Facts, o: StoryOutcome): Answer {
  const r = o.period.total_return;
  const left = o.period.left_out_share > 0.0005 ? ` ${pct(o.period.left_out_share, 0)} of the portfolio has no prices for that time and is left out.` : "";
  return {
    big: `${r < 0 ? "−" : "+"}${size(r)}`,
    means: `From the close on ${longDate(o.bought)} to ${longDate(o.end)}, ${change(r, f.amount)}.${o.market ? ` ${upper(marketName(f.ds))} ${moved(o.market.total_return)}.` : ""} ${sinceThen(o)}${left}`,
  };
}

/** The newest stories with a result, for the overview's bars. */
export function newsBars(f: Facts, count: number): { story: Story; value: number }[] {
  return STORIES.flatMap((story) => {
    const o = storyOutcome(f.ds, story, f.ds.weights);
    return o ? [{ story, value: o.period.total_return }] : [];
  }).slice(0, count);
}

// --- Do the holdings move together? -----------------------------------------------------

export const alike = (c: number): string => (c >= 0.6 ? "very alike" : c >= 0.3 ? "somewhat" : c > -0.1 ? "hardly" : "opposite");

/** One holding against all others, most alike first. */
export function togetherWith({ ds, report }: Facts, ticker: string): { ticker: string; name: string; value: number }[] {
  const { labels, matrix } = report.correlation;
  const i = labels.indexOf(ticker);
  return labels
    .map((t, j) => ({ ticker: t, name: holdingName(ds, t), value: matrix[i]?.[j] ?? NaN }))
    .filter((x) => x.ticker !== ticker && Number.isFinite(x.value))
    .sort((a, b) => b.value - a.value);
}

export function together(f: Facts, ticker: string): Answer {
  const others = togetherWith(f, ticker);
  const rule = "When everything moves together, everything falls together.";
  if (!others.length) return { big: holdingName(f.ds, ticker), means: "There is no second holding to compare it with." };
  return {
    big: holdingName(f.ds, ticker),
    means: others.length === 1 ? `Compared with ${others[0].name}. ${rule}` : `It moves most like ${others[0].name} and least like ${others[others.length - 1].name}. ${rule}`,
  };
}

// --- Where is the money now? ------------------------------------------------------------

export function inside(f: Facts): Answer {
  const { positions } = f.positions;
  const top = positions.reduce((a, b) => (b.weight > a.weight ? b : a));
  const name = holdingName(f.ds, top.ticker);
  const [then, now] = [pct(top.target_weight, 0), pct(top.weight, 0)];
  return {
    big: `${name}, ${now}`,
    means:
      positions.length === 1
        ? "It is the only holding, so all of the money is there."
        : `The largest holding. ${then === now ? "That is the share it started with." : `It started at ${then} of the portfolio.`} Nothing was bought or sold in between.`,
  };
}

/** Share of today's value per sector, largest first. */
export function sectors(f: Facts): { name: string; weight: number }[] {
  const sums = new Map<string, number>();
  for (const p of f.positions.positions) {
    const name = sectorName(f.ds.securities?.[p.ticker]?.sector ?? "Other");
    sums.set(name, (sums.get(name) ?? 0) + p.weight);
  }
  return [...sums].map(([name, weight]) => ({ name, weight })).sort((a, b) => b.weight - a.weight);
}

// --- Which holding adds the most risk? ---------------------------------------------------

export interface RiskAnswer extends Answer {
  /** Every holding's part of the money and of the risk, most risk first. */
  parts: { ticker: string; name: string; money: number; risk: number }[];
}

/** With the shares the example started with, or with what they have become today. */
export function addsRisk(f: Facts, today: boolean): RiskAnswer {
  const { holdings } = holdingRisks(f, today ? todaysWeights(f) : undefined);
  const parts = holdings.map((h) => ({ ticker: h.ticker, name: holdingName(f.ds, h.ticker), money: h.weight, risk: h.risk_share }));
  const [most, least] = [parts[0], parts[parts.length - 1]];
  const little = Math.round(least.risk * 100) === 0 ? "almost none" : pct(least.risk, 0);
  const other = least.risk < 0 ? `${least.name}, with ${pct(least.money, 0)} of the money, even lowers the risk.` : `At the other end: ${least.name}, with ${pct(least.money, 0)} of the money and ${little} of the risk.`;
  return {
    parts,
    big: most.name,
    means: parts.length === 1 ? "It is the only holding, so all of the risk is its own." : `It is ${pct(most.money, 0)} of the money and ${pct(most.risk, 0)} of the risk. ${other}`,
  };
}

// --- What is really driving it? ---------------------------------------------------------

export interface DriversAnswer extends Answer {
  parts: { key: string; label: string; value: number }[];
  /** Which weeks this was measured on. */
  basis: string;
}

const points = (v: number): string => minus((v * 100).toFixed(1));

/** The market, all other forces together and the companies themselves; null if nothing was measured. */
export function drivesIt(model: FactorModel, weights: Weights, what: "risk" | "return"): DriversAnswer | null {
  const s = splitByDriver(model, weights);
  if (!s) return null;
  const others = (parts: Record<string, number>) => Object.entries(parts).reduce((sum, [name, v]) => (name === "market" ? sum : sum + v), 0);
  const basis = `${model.weeks} weeks up to ${longDate(model.end)}, the latest published data on these forces.`;
  if (what === "risk") {
    const rest = others(s.risk);
    const examples = "such as interest rates and the dollar";
    return {
      big: `${minus(pct(s.risk.market, 0))} the market`,
      means: `That much of the ups and downs comes from shares as a whole. ${pct(s.own_risk, 0)} comes from the companies themselves. ${rest < 0 ? `Seven other forces, ${examples}, worked against that and lowered the risk.` : `The rest comes from seven other forces, ${examples}.`}`,
      parts: [
        { key: "market", label: "The market", value: s.risk.market },
        { key: "others", label: "Other forces", value: rest },
        { key: "own", label: "Companies", value: s.own_risk },
      ],
      basis,
    };
  }
  const [low, high] = [s.unexplained - s.margin, s.unexplained + s.margin];
  return {
    big: `${minus(pct(s.total_return, 1, true))} a year`,
    means: `${points(s.returns.market)} points of it came from the market, and ${points(s.unexplained)} are not explained by any force. That last part is uncertain: it lies between ${points(low)} and ${points(high)}.`,
    parts: [
      { key: "cash", label: "Interest on cash", value: s.cash },
      { key: "market", label: "The market", value: s.returns.market },
      { key: "others", label: "Other forces", value: others(s.returns) },
      { key: "unexplained", label: "Not explained", value: s.unexplained },
    ],
    basis,
  };
}

// --- One sentence each, for the overview ------------------------------------------------

export function shortAnswer(id: QuestionId, f: Facts): string | null {
  switch (id) {
    case "growing": {
      const { invested_eur: put, pnl_pct } = f.positions;
      return growingSentence(pnl_pct, (benchmarkValue(f).at(-1) ?? put) / put - 1);
    }
    case "bad-day":
      return `On 19 days out of 20, it lost less than ${eur(f.report.kpis.var_95 * f.amount)}.`;
    case "falls": {
      const d = f.report.drawdown;
      if (!d.trough_date) return `Not at all in ${period(f.years)}.`;
      return `${size(d.max_drawdown)} by ${monthOf(d.trough_date)}. ${d.recovery_date ? `It was back by ${monthOf(d.recovery_date)}.` : "It is not back yet."}`;
    }
    case "2008": {
      const replay = f.stress?.replays.find((r) => r.id === "gfc-2008");
      const c = replay && crisis(f, replay);
      if (!c) return null;
      const verb = (v: number) => `${v < 0 ? "lost" : "gained"} ${size(v, 0)}`;
      return `It would have ${verb(c.outcome.total_return)}.${c.market === null ? "" : ` The market ${verb(c.market)}.`}`;
    }
    case "news": {
      const o = storyOutcome(f.ds, STORIES[0], f.ds.weights);
      if (!o) return null;
      const points = (r: number) => minus(pct(r, 1, true));
      return `${STORIES[0].name}: ${points(o.period.total_return)}.${o.market ? ` Market: ${points(o.market.total_return)}.` : ""}`;
    }
    case "together": {
      const c = f.report.kpis.average_correlation;
      if (c === null) return null;
      return c < 0.3 ? "Mostly not, and that is good. It softens the falls." : c < 0.6 ? "Partly. Some fall together, others hold steady." : "Mostly yes. When one falls, the others tend to fall too.";
    }
    case "inside": {
      const [top] = sectors(f);
      return `${top.name}: the biggest part, now ${pct(top.weight, 0)}.`;
    }
    case "adds-risk": {
      const [top] = addsRisk(f, false).parts;
      return `${top.name}: ${pct(top.money, 0)} of the money at the start, ${pct(top.risk, 0)} of the risk.`;
    }
    case "drives-it": {
      const split = f.factors && splitByDriver(f.factors, f.ds.weights);
      if (!split) return "The data on market forces is not available right now.";
      return `${minus(pct(split.risk.market, 0))} of the ups and downs come from the market, ${pct(split.own_risk, 0)} from the companies themselves.`;
    }
  }
}

/** The most and the least similar pair, for the overview's bars. */
export function pairBars(f: Facts): { label: string; value: number; text: string }[] {
  const pairs = extremePairs(f);
  return pairs ? [pairs.most, pairs.least].map((x) => ({ label: `${x.a} and ${x.b}`, value: x.value, text: `${alike(x.value)}, ${minus(num(x.value))}` })) : [];
}
