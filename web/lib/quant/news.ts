// What the portfolio did during a news story, ported from engine/scenarios/news.py
// story_outcome() (the reference). A story is cut out of the prices the browser already has and
// goes through the crisis replays' own calculation (./stress.ts): bought at the given weights at
// the last close before the news, never rebalanced.

import type { Story } from "../news";
import type { Dataset, StressPath, StressReplay } from "../types";
import type { Weights } from "./report";
import { replayOutcome, type ReplayOutcome } from "./stress";

/** Trading days shown before the start, and after a story that ended with a gain. */
const DAYS_BEFORE = 5;
const DAYS_AFTER_GAIN = 10;

/** A key date on the chart: on its own day, or on the next trading day. */
export interface Mark {
  /** Position in the story's list of key dates, from 1. */
  number: number;
  date: string;
  /** Null while there is no price on or after that day. */
  shown: string | null;
}

export interface StoryOutcome {
  bought: string;
  end: string;
  first_day: string;
  first_day_return: number;
  /** One trading day only: day and period are the same figure. */
  one_day: boolean;
  period: ReplayOutcome;
  /** The benchmark on the first day and over the whole period; null without its prices. */
  market: { first_day_return: number; total_return: number } | null;
  gain: boolean;
  /** First close after the period on the other side of the start: a loss is back above it, or
   *  a gain is gone. Null while that has not happened. */
  turned: string | null;
  /** Trading days from the end of the story to `turned`. */
  turned_after: number | null;
  /** Values around the story; the start = 1. */
  chart: { dates: string[]; own: number[]; market: number[] | null };
  marks: Mark[];
}

/** The last position on or before `day`; -1 when the prices start later. */
const upTo = (dates: readonly string[], day: string): number => {
  const next = dates.findIndex((d) => d > day);
  return next < 0 ? dates.length - 1 : next - 1;
};

/** Null when the prices do not cover the story, or none of the weighted holdings has any. */
export function storyOutcome(ds: Dataset, story: Story, weights: Weights): StoryOutcome | null {
  const { dates } = ds;
  const last = dates.length - 1;
  const [first, end] = [upTo(dates, story.from), upTo(dates, story.to)];
  if (first < 0 || end <= first || dates[last] < story.to) return null;

  const from = Math.max(0, first - DAYS_BEFORE);
  const path = (ticker: string): StressPath => ({
    ticker,
    kind: "actual",
    stand_in: null,
    beta: null,
    growth: ds.prices[ticker].slice(from).map((v) => v / ds.prices[ticker][first]),
  });
  const cut = (p: StressPath): StressPath => ({ ...p, growth: p.growth.slice(first - from, end - from + 1) });
  const around: StressReplay = {
    id: story.id,
    name: story.name,
    description: story.text,
    dates: dates.slice(from),
    holdings: ds.tickers.map(path),
    benchmark: ds.prices[ds.benchmark] ? path(ds.benchmark) : null,
    issues: [],
  };
  const during: StressReplay = { ...around, dates: dates.slice(first, end + 1), holdings: around.holdings.map(cut), benchmark: around.benchmark && cut(around.benchmark) };
  const period = replayOutcome(during, weights);
  const whole = replayOutcome(around, weights);
  if (!period || !whole) return null;

  const gain = period.total_return > 0;
  const closed = ds.risk_end ?? dates[last]; // a day in progress cannot turn a result
  const turned = whole.path.findIndex((v, i) => from + i > end && dates[from + i] <= closed && (gain ? v <= 1 : v > 1));

  const marks = story.dates.map<Mark>(({ date }, i) => ({ number: i + 1, date, shown: dates.find((d) => d >= date) ?? null }));
  const until = gain ? Math.min(last, end + DAYS_AFTER_GAIN) : turned < 0 ? last : from + turned;
  const lastMark = marks.reduce((at, m) => (m.shown ? Math.max(at, dates.indexOf(m.shown)) : at), 0);
  const shown = Math.max(until, lastMark) - from + 1;
  const growth = during.benchmark?.growth;
  return {
    bought: dates[first],
    end: dates[end],
    first_day: dates[first + 1],
    first_day_return: period.path[1] - 1,
    one_day: end === first + 1,
    period,
    market: growth ? { first_day_return: growth[1] - 1, total_return: growth[growth.length - 1] - 1 } : null,
    gain,
    turned: turned < 0 ? null : dates[from + turned],
    turned_after: turned < 0 ? null : from + turned - end,
    chart: { dates: around.dates.slice(0, shown), own: whole.path.slice(0, shown), market: around.benchmark?.growth.slice(0, shown) ?? null },
    marks,
  };
}

/** The first dataset that covers the story: the one with the most holdings comes first. */
export function storyFrom(datasets: readonly Dataset[], story: Story, weights: Weights): StoryOutcome | null {
  for (const ds of datasets) {
    const outcome = storyOutcome(ds, story, weights);
    if (outcome) return outcome;
  }
  return null;
}
