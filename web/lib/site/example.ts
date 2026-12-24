// What the website says about the example portfolio: figures and the sentences built from
// them. The figures are the Portfolio page's (same dataset, same buildPositions); every
// sentence has a wording for good and bad outcomes. Kept free of React for direct tests.

import { eur } from "../format";
import { benchmarkHistory, buildPositions } from "../quant/positions";
import type { Dataset } from "../types";

/** Fixed wording of the example's size; a test keeps it in step with the demo portfolio. */
export const EXAMPLE_SCOPE = "nine companies and three funds";
/** The start of the results, for text that is there before the numbers. A test keeps it in step
 *  with the engine's date; everything else uses the date in the dataset. */
export const EXAMPLE_START = "3 January 2022";
export const HINDSIGHT = "The holdings were chosen in November 2026, so results before launch include hindsight. Results after launch do not.";

const inMonth = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const onDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const longDate = (iso: string): string => onDay.format(new Date(iso));
export const monthOf = (iso: string): string => inMonth.format(new Date(iso));
const yearOf = (iso: string): string => iso.slice(0, 4);

/** €2.15 million: the precision used wherever two amounts are compared in words. */
export const millions = (v: number): string => `€${(v / 1e6).toFixed(2)} million`;

// --- Growth since the start ---------------------------------------------------------

/** The largest drop below an earlier high. Dates are ISO; `depth` is negative. */
export interface Fall {
  depth: number;
  peak: string;
  trough: string;
  /** First day at or above the old high again; null while it is still below. */
  recovered: string | null;
}

export interface Growth {
  dates: string[];
  value: number[];
  /** The same amount put into the benchmark on the same day. */
  benchmark: number[];
  invested: number;
  fall: Fall | null;
}

export function deepestFall(dates: string[], value: number[]): Fall | null {
  let high = 0;
  let depth = 0;
  let peak = 0;
  let trough = 0;
  for (let i = 1; i < value.length; i++) {
    if (value[i] > value[high]) high = i;
    const d = value[i] / value[high] - 1;
    if (d < depth) [depth, peak, trough] = [d, high, i];
  }
  if (depth === 0) return null;
  const back = value.findIndex((v, i) => i > trough && v >= value[peak]);
  return { depth, peak: dates[peak], trough: dates[trough], recovered: back < 0 ? null : dates[back] };
}

export function growth(ds: Dataset, investedEur: number): Growth {
  const positions = buildPositions(ds, investedEur);
  const { dates, history } = positions;
  return {
    dates,
    value: history,
    benchmark: benchmarkHistory(ds, positions),
    invested: investedEur,
    fall: deepestFall(dates, history),
  };
}

const fallen = (f: Fall): string => `${Math.round(-f.depth * 100)}`;

/** Two short lines beside the lowest point of the chart. */
export function fallLabel(f: Fall): [string, string] {
  const when = yearOf(f.peak) === yearOf(f.trough) ? `in ${yearOf(f.trough)}` : `by ${monthOf(f.trough)}`;
  return [`Down ${fallen(f)}% ${when}`, f.recovered ? `Back by ${monthOf(f.recovered)}` : "Not back yet"];
}

const listed = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** Why the results start later than usual, or null when they start on the usual day. */
export function laterStart(ds: Dataset): string | null {
  const h = ds.holding_period;
  if (!h || h.start <= h.intended_start) return null;
  const names = h.limited_by.map((t) => holdingName(ds, t));
  const why = names.length ? `${listed(names)} ${names.length === 1 ? "has" : "have"} no earlier prices` : "prices are missing before that";
  return `Starts on ${longDate(h.start)} instead of ${longDate(h.intended_start)}, because ${why}.`;
}

/** The chart in words, for screen readers. */
export function growthSummary(g: Growth): string {
  const last = g.dates.length - 1;
  const [now, market, start] = [g.value[last], g.benchmark[last], g.invested].map(millions);
  const [v, m] = [now, market].map((s) => Number(s.replace(/[^\d.]/g, "")));
  const against = v === m ? "the same as" : v > m ? "more than" : "less than";
  const loss = now !== start && g.value[last] < g.invested ? "less than was put in and " : "";
  const fell = g.fall
    ? ` It fell ${fallen(g.fall)} percent to its lowest point in ${monthOf(g.fall.trough)} and ${g.fall.recovered ? `was back by ${monthOf(g.fall.recovered)}` : "has not recovered yet"}.`
    : "";
  return `Value of ${eur(g.invested)} invested on ${longDate(g.dates[0])}.${fell} On ${longDate(g.dates[last])} it is worth ${now}, ${loss}${against} world stocks (${market}).`;
}

/** The sentence under the slider for day `i`. */
export function valueSentence(g: Growth, i: number): string {
  const start = `${eur(g.invested)} ${i === 0 ? "is " : ""}invested on ${longDate(g.dates[0])}`;
  return i === 0 ? `${start}. Drag to see what happens.` : `${start} was worth ${eur(g.value[i])} on ${longDate(g.dates[i])}.`;
}

// --- The twelve holdings ----------------------------------------------------------------

export interface Block {
  ticker: string;
  name: string;
  note: string;
  /** Share of today's value. */
  weight: number;
}

export interface BlockGroup {
  key: "german" | "us" | "other" | "funds";
  title: string;
  weight: number;
  blocks: Block[];
}

const TITLES: Record<BlockGroup["key"], string> = {
  german: "German companies",
  us: "US companies",
  other: "Other companies",
  funds: "Funds",
};

/** What the example's funds hold, in words a visitor without finance training knows. */
const FUND_NAMES: Record<string, string> = {
  "EXS1.DE": "German stocks fund",
  SPY: "US stocks fund",
  AGG: "US bonds fund",
};

/** Sector names in everyday words; the others already are. */
const SECTORS: Record<string, string> = {
  "Information Technology": "Technology",
  Financials: "Banks and insurers",
  Industrials: "Industry",
  "Communication Services": "Telecom",
  Diversified: "Stock funds",
  "Fixed Income": "Bonds",
};

export const sectorName = (sector: string): string => SECTORS[sector] ?? sector;

/** The everyday name of a holding; its ticker when nothing better is known. */
export const holdingName = (ds: Dataset, ticker: string): string => FUND_NAMES[ticker] ?? ds.securities?.[ticker]?.name ?? ticker;

export function holdingGroups(ds: Dataset, investedEur: number): BlockGroup[] {
  const groups = new Map<BlockGroup["key"], BlockGroup>();
  for (const p of buildPositions(ds, investedEur).positions) {
    const s = ds.securities?.[p.ticker];
    const fund = FUND_NAMES[p.ticker] ?? (s && s.asset_class !== "Equity" ? s.name : undefined);
    const key = fund ? "funds" : s?.country === "Germany" ? "german" : s?.country === "United States" ? "us" : "other";
    const grew = `€100 became €${Math.round(100 * (1 + p.pnl_pct))}`;
    const group = groups.get(key) ?? { key, title: TITLES[key], weight: 0, blocks: [] };
    group.weight += p.weight;
    group.blocks.push({
      ticker: p.ticker,
      name: holdingName(ds, p.ticker),
      note: fund || !s ? grew : `${sectorName(s.sector)}. ${grew}`,
      weight: p.weight,
    });
    groups.set(key, group);
  }
  return (Object.keys(TITLES) as BlockGroup["key"][]).flatMap((key) => {
    const g = groups.get(key);
    return g ? [{ ...g, blocks: g.blocks.sort((a, b) => b.weight - a.weight) }] : [];
  });
}
