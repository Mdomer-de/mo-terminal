// News stories in the browser must reproduce engine/scenarios/news.py story_outcome() to 1e-6
// (tests/fixtures/crosscheck.json, written by the engine). The engine's own test holds the
// figures Mo checked by hand.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STORIES, type Story } from "../../news";
import type { Dataset } from "../../types";
import { storyFrom, storyOutcome } from "../news";
import type { Weights } from "../report";

interface Reference {
  story: string;
  start: string;
  end: string;
  weights: Weights;
  first_day: string;
  first_day_return: number;
  total_return: number;
  worst_return: number;
  worst_date: string;
  contributions: Record<string, number>;
  turned: string | null;
}
const file = path.resolve(__dirname, "../../../../tests/fixtures/crosscheck.json");
const { dataset, news } = JSON.parse(readFileSync(file, "utf-8")) as { dataset: Dataset; news: Reference[] };
const portfolio = news.filter((r) => !(dataset.benchmark in r.weights));
const world = news.filter((r) => dataset.benchmark in r.weights);
const storyOf = (ref: Reference): Story => STORIES.find((s) => s.id === ref.story)!;
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6 * Math.max(Math.abs(a), Math.abs(b)), 1e-9);

describe("the stories", () => {
  it("are six, newest first, with the days the engine's references use", () => {
    expect(STORIES.map((s) => [s.id, s.from, s.to])).toEqual(world.map((r) => [r.story, r.start, r.end]));
    expect(STORIES).toHaveLength(6);
    expect(STORIES.map((s) => s.to)).toEqual(STORIES.map((s) => s.to).toSorted().toReversed());
  });

  it("have two or three sentences, key dates in order and secure links", () => {
    for (const s of STORIES) {
      expect(s.text.match(/[.](\s|$)/g)!.length, s.id).toBeLessThanOrEqual(3);
      expect(s.dates.map((d) => d.date)).toEqual(s.dates.map((d) => d.date).toSorted());
      expect(s.sources.length, s.id).toBeGreaterThan(0);
      for (const { url } of s.sources) expect(url).toMatch(/^https:\/\//);
    }
  });

  it("never claim that the news caused a move, or that the Iran conflict ended", () => {
    const all = JSON.stringify(STORIES);
    expect(all).not.toMatch(/because of|due to|caused|led to|triggered/i);
    expect(JSON.stringify(STORIES.find((s) => s.id === "iran-2026"))).not.toMatch(/\bend(ed|s)?\b/i);
  });
});

describe("news stories match the engine", () => {
  it.each(portfolio.map((ref, i) => [`${ref.story} #${i}`, ref] as const))("%s", (_, ref) => {
    const got = storyOutcome(dataset, storyOf(ref), ref.weights)!;
    expect(got.first_day).toBe(ref.first_day);
    expect(close(got.first_day_return, ref.first_day_return)).toBe(true);
    expect(close(got.period.total_return, ref.total_return)).toBe(true);
    expect(close(got.period.worst_return, ref.worst_return)).toBe(true);
    expect(got.period.worst_date).toBe(ref.worst_date);
    expect(got.turned).toBe(ref.turned);
    for (const h of got.period.holdings) expect(close(h.contribution, ref.contributions[h.path.ticker]), h.path.ticker).toBe(true);
    const market = world.find((r) => r.story === ref.story)!;
    expect(close(got.market!.first_day_return, market.first_day_return)).toBe(true);
    expect(close(got.market!.total_return, market.total_return)).toBe(true);
  });
});

// Thursday to Thursday with a weekend, then five more days.
const DAYS = ["2026-01-01", "2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08"];
const small = (a: number[], b = a.map(() => 50), more: Partial<Dataset> = {}): Dataset =>
  ({ dates: DAYS, tickers: ["A", "B"], benchmark: "W", prices: { A: a, B: b, W: [10, 10, 9, 9, 10, 11] }, ...more }) as Dataset;
const story = (from: string, to: string, dates: string[] = []): Story => ({
  id: "x", name: "x", short: "x", text: "x", from, to, sources: [], dates: dates.map((date) => ({ date, text: "x" })),
});
const HALF = { A: 1, B: 1 };

describe("storyOutcome", () => {
  it("hand-checked: a loss and the way back", () => {
    const o = storyOutcome(small([100, 100, 80, 90, 95, 110], [50, 50, 50, 45, 50, 50]), story("2026-01-02", "2026-01-06"), HALF)!;
    expect([o.bought, o.first_day, o.end]).toEqual(["2026-01-02", "2026-01-05", "2026-01-06"]);
    expect(o.first_day_return).toBeCloseTo(-0.1, 12);
    expect(o.period.total_return).toBeCloseTo(-0.1, 12);
    expect(o.period.holdings.map((h) => +h.contribution.toFixed(10))).toEqual([-0.05, -0.05]);
    expect(o.market!.total_return).toBeCloseTo(-0.1, 12);
    expect([o.gain, o.one_day, o.turned, o.turned_after]).toEqual([false, false, "2026-01-08", 2]);
    expect(o.chart.dates).toEqual(DAYS); // the day before the start is there, the start is 1
    expect(o.chart.own.map((v) => +v.toFixed(10))).toEqual([1, 1, 0.9, 0.9, 0.975, 1.05]);
  });

  it("dates without trading: bought at the last close before, marked on the next trading day", () => {
    const o = storyOutcome(small([100, 100, 80, 90, 95, 110]), story("2026-01-04", "2026-01-06", ["2026-01-03", "2026-01-06", "2026-01-09"]), HALF)!;
    expect(o.bought).toBe("2026-01-02");
    expect(o.marks).toEqual([
      { number: 1, date: "2026-01-03", shown: "2026-01-05" },
      { number: 2, date: "2026-01-06", shown: "2026-01-06" },
      { number: 3, date: "2026-01-09", shown: null }, // no prices yet
    ]);
  });

  it("a one-day story has one figure, and its chart ends on the day of the recovery", () => {
    const o = storyOutcome(small([100, 100, 80, 101, 95, 110]), story("2026-01-02", "2026-01-05"), HALF)!;
    expect(o.one_day).toBe(true);
    expect(o.first_day_return).toBe(o.period.total_return);
    expect(o.chart.dates.at(-1)).toBe("2026-01-06");
  });

  it("not back yet: the chart runs to the latest price, and a day in progress does not count", () => {
    const prices = [100, 100, 80, 90, 95, 110];
    const waiting = storyOutcome(small([...prices.slice(0, 5), 99]), story("2026-01-02", "2026-01-06"), HALF)!;
    expect([waiting.turned, waiting.turned_after, waiting.chart.dates.at(-1)]).toEqual([null, null, "2026-01-08"]);
    expect(storyOutcome(small(prices, undefined, { risk_end: "2026-01-07" }), story("2026-01-02", "2026-01-06"), HALF)!.turned).toBeNull();
  });

  it("a gain: no recovery to wait for, but the day it was gone; the chart ends ten days later", () => {
    const o = storyOutcome(small([100, 100, 110, 108, 100, 90]), story("2026-01-02", "2026-01-05"), HALF)!;
    expect([o.gain, o.turned, o.turned_after]).toEqual([true, "2026-01-07", 2]);
    const germany = storyOutcome(dataset, STORIES.find((s) => s.id === "germany-2025")!, dataset.weights)!;
    expect(germany.gain).toBe(true);
    expect([germany.turned, germany.turned_after]).toEqual(["2025-03-07", 2]);
    expect(germany.chart.dates[5]).toBe("2025-03-04"); // five trading days before the start
    expect(germany.chart.dates).toHaveLength(5 + 1 + 1 + 10);
  });

  it("key dates of the example stories fall on the days Mo named", () => {
    const shown = (id: string) => storyOutcome(dataset, STORIES.find((s) => s.id === id)!, dataset.weights)!.marks.map((m) => m.shown);
    expect(shown("nvidia-2026")).toEqual(["2026-11-09", "2026-11-12", "2026-11-20", "2026-11-23"]); // the 8th was a Sunday
    expect(shown("iran-2026")).toEqual(["2026-03-02", "2026-04-07"]); // the 28th was a Saturday
  });

  it("no answer without prices for the days of the story", () => {
    const ds = small([100, 100, 100, 100, 100, 100]);
    for (const [from, to] of [["2025-12-31", "2026-01-05"], ["2026-01-07", "2026-01-09"], ["2026-01-03", "2026-01-04"]] as const) expect(storyOutcome(ds, story(from, to), HALF)).toBeNull();
    expect(storyOutcome(ds, story("2026-01-02", "2026-01-05"), { C: 1 })).toBeNull();
  });

  it("a young holding is left out of older stories, and the rest is scaled up", () => {
    const all = { ...small([100, 100, 80, 90, 95, 110]), tickers: ["A"] };
    const young = { ...all, tickers: ["A", "B"], dates: DAYS.slice(3), prices: { A: [90, 95, 110], B: [50, 50, 50], W: [9, 10, 11] } } as Dataset;
    const older = storyFrom([young, all], story("2026-01-02", "2026-01-05"), HALF)!;
    expect(older.period.total_return).toBeCloseTo(-0.2, 12);
    expect(older.period.left_out_share).toBeCloseTo(0.5, 12);
    expect(storyFrom([young, all], story("2026-01-06", "2026-01-07"), HALF)!.period.left_out_share).toBe(0);
    expect(storyFrom([young], story("2026-01-02", "2026-01-05"), HALF)).toBeNull();
  });
});
