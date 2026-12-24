import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPositions } from "../quant/positions";
import { DEFAULTS } from "../settings";
import { EXAMPLE_SCOPE, EXAMPLE_START, deepestFall, fallLabel, growth, growthSummary, holdingGroups, laterStart, longDate, valueSentence, type Growth } from "../site/example";
import type { Snapshot } from "../types";

const snapshot = JSON.parse(readFileSync(path.join(__dirname, "../../public/data/snapshot.fallback.json"), "utf8")) as Snapshot;
const ds = snapshot.dataset;
const DAYS = ["2022-01-03", "2022-09-30", "2022-12-01", "2023-04-14", "2023-05-02"];

const story = (value: number[], benchmark: number[], dates = DAYS): Growth => ({
  dates,
  value,
  benchmark,
  invested: 1_000_000,
  fall: deepestFall(dates, value),
});

describe("the deepest fall", () => {
  it("runs from the peak to the lowest day, and ends when the old peak is reached", () => {
    const f = deepestFall(DAYS, [100, 80, 90, 101, 95]);
    expect(f).toMatchObject({ peak: "2022-01-03", trough: "2022-09-30", recovered: "2023-04-14" });
    expect(f?.depth).toBeCloseTo(-0.2, 12);
  });

  it("stays open while the old peak has not been reached", () => {
    expect(deepestFall(DAYS.slice(0, 3), [100, 80, 90])?.recovered).toBeNull();
  });

  it("measures a later, deeper fall from its own peak", () => {
    expect(deepestFall(DAYS, [100, 90, 200, 150, 160])).toMatchObject({ depth: -0.25, peak: "2022-12-01", trough: "2023-04-14", recovered: null });
  });

  it("is absent when the value never fell", () => {
    expect(deepestFall(DAYS.slice(0, 3), [1, 2, 3])).toBeNull();
  });
});

describe("chart labels", () => {
  const fall = { depth: -0.2, peak: "2022-01-03", trough: "2022-09-30", recovered: "2023-04-14" };

  it("names the year of a fall within one year", () => {
    expect(fallLabel(fall)).toEqual(["Down 20% in 2022", "Back by April 2023"]);
  });

  it("names the lowest month when the fall crosses a new year", () => {
    expect(fallLabel({ ...fall, peak: "2021-11-18", trough: "2023-03-01", recovered: null })).toEqual(["Down 20% by March 2023", "Not back yet"]);
  });
});

describe("sentences follow the data", () => {
  it("a portfolio that grew and beat the market", () => {
    const s = growthSummary(story([1e6, 8e5, 9e5, 1.1e6, 2.154e6], [1e6, 9e5, 1e6, 1.2e6, 1.673e6]));
    expect(s).toContain("is worth €2.15 million");
    expect(s).toContain("more than world stocks (€1.67 million)");
    expect(s).toContain("was back by April 2023");
    expect(s).not.toContain("less than");
  });

  it("a portfolio that lost money, trails the market and has not recovered", () => {
    const s = growthSummary(story([1e6, 7e5, 7.5e5, 7.8e5, 8e5], [1e6, 9e5, 1e6, 1.2e6, 1.4e6]));
    expect(s).toContain("is worth €0.80 million");
    expect(s).toContain("less than was put in");
    expect(s).toContain("less than world stocks (€1.40 million)");
    expect(s).toContain("has not recovered yet");
    expect(s).not.toContain("more than");
  });

  it("a portfolio level with the market that never fell", () => {
    const s = growthSummary(story([1e6, 1.1e6, 1.2e6, 1.3e6, 1.4e6], [1e6, 1.1e6, 1.2e6, 1.3e6, 1.401e6]));
    expect(s).toContain("the same as world stocks");
    expect(s).not.toContain("fell");
  });

  it("the slider invites on the first day and states the value on any other", () => {
    const g = story([1e6, 8e5, 9e5, 1.1e6, 2.154321e6], [1e6, 9e5, 1e6, 1.2e6, 1.673e6]);
    expect(valueSentence(g, 0)).toBe("€1,000,000 is invested on 3 January 2022. Drag to see what happens.");
    expect(valueSentence(g, 4)).toBe("€1,000,000 invested on 3 January 2022 was worth €2,154,321 on 2 May 2023.");
  });

  it("writes dates in full", () => expect(longDate("2026-12-23")).toBe("23 December 2026"));
});

describe("the example portfolio", () => {
  const positions = buildPositions(ds, DEFAULTS.investedEur);

  it("shows the value of the Portfolio page, and world stocks bought the same way", () => {
    const g = growth(ds, DEFAULTS.investedEur);
    expect(g.value.at(-1)).toBe(positions.value_eur);
    expect(g.value[0]).toBeCloseTo(1_000_000, 6);
    expect(g.benchmark[0]).toBe(1_000_000);
    const px = ds.prices[ds.benchmark].slice(ds.dates.indexOf("2022-01-03"));
    expect(g.benchmark.at(-1)).toBeCloseTo((1_000_000 * px[px.length - 1]) / px[0], 6);
  });

  it("groups the twelve holdings by today's share, largest first", () => {
    const groups = holdingGroups(ds, DEFAULTS.investedEur);
    expect(groups.map((g) => [g.title, g.blocks.length])).toEqual([
      ["German companies", 5],
      ["US companies", 4],
      ["Funds", 3],
    ]);
    expect(groups.reduce((s, g) => s + g.weight, 0)).toBeCloseTo(1, 12);
    for (const g of groups) {
      expect(g.blocks.reduce((s, b) => s + b.weight, 0)).toBeCloseTo(g.weight, 12);
      expect(g.blocks.map((b) => b.weight)).toEqual(g.blocks.map((b) => b.weight).sort((a, b) => b - a));
    }
    const sap = groups[0].blocks.find((b) => b.ticker === "SAP.DE");
    const position = positions.positions.find((p) => p.ticker === "SAP.DE");
    expect(sap?.weight).toBe(position?.weight);
    expect(sap?.note).toBe(`Technology. €100 became €${Math.round(100 * (1 + (position?.pnl_pct ?? 0)))}`);
    expect(groups[2].blocks.map((b) => b.name).sort()).toEqual(["German stocks fund", "US bonds fund", "US stocks fund"]);
  });

  it("shows a holding without details under its ticker", () => {
    const groups = holdingGroups({ ...ds, securities: undefined }, DEFAULTS.investedEur);
    expect(groups.map((g) => g.key)).toEqual(["other", "funds"]);
    expect(groups[0].blocks.map((b) => b.name)).toContain("SAP.DE");
  });

  it("matches the fixed wording on the pages", () => {
    const groups = holdingGroups(ds, DEFAULTS.investedEur);
    const funds = groups.find((g) => g.key === "funds")?.blocks.length ?? 0;
    const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
    expect(EXAMPLE_SCOPE).toBe(`${words[ds.tickers.length - funds]} companies and ${words[funds]} funds`);
    expect(ds.tickers).toHaveLength(12);
  });
});

describe("the start of the results", () => {
  it("is the engine's date in the fixed wording too", () => {
    expect(longDate(ds.holding_period?.intended_start ?? "")).toBe(EXAMPLE_START);
    expect(growth(ds, DEFAULTS.investedEur).dates[0]).toBe("2022-01-03");
  });

  it("is explained when it is later than usual, and only then", () => {
    const from = (start: string, limited_by: string[]) => ({ ...ds, holding_period: { start, intended_start: "2022-01-03", limited_by, launch: "2026-11-30" } });
    expect(laterStart(ds)).toBeNull();
    expect(laterStart({ ...ds, holding_period: undefined })).toBeNull();
    expect(laterStart(from("2023-09-14", ["ARM"]))).toBe("Starts on 14 September 2023 instead of 3 January 2022, because ARM has no earlier prices.");
    expect(laterStart(from("2023-09-14", ["ARM", "XYZ"]))).toContain("ARM and XYZ have no earlier prices");
    expect(laterStart(from("2022-01-10", []))).toContain("prices are missing before that");
  });
});
