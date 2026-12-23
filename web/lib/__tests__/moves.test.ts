import { describe, expect, it } from "vitest";
import { moveNote, todayNote } from "../moves";

const day = { price_date: "2026-12-23", sessions: 1 };
const gap = { price_date: "2026-12-23", sessions: 4 };
const stale = { price_date: "2026-12-17", sessions: 0 };

describe("price changes that are not one-day moves", () => {
  it("says nothing about a normal day or data from before v0.2.7", () => {
    expect(moveNote(day)).toBeNull();
    expect(moveNote(undefined)).toBeNull();
    expect(todayNote(["SAP.DE"], { "SAP.DE": day })).toBeNull();
    expect(todayNote(["SAP.DE"])).toBeNull();
  });
  it("names the trading days covered, or the last price date", () => {
    expect(moveNote(gap)).toBe("Covers 4 trading days: the data source had no prices in between.");
    expect(moveNote(stale)).toBe("No price since 2026-12-17, so the latest daily change is unknown.");
  });
  it("lists only the holdings that distort the portfolio's change", () => {
    const moves = { "SAP.DE": day, "EXS1.DE": gap, "DBXD.DE": stale, "SPY": stale, "IWDA.AS": gap };
    expect(todayNote(["SAP.DE", "EXS1.DE", "DBXD.DE", "SPY"], moves)).toBe(
      "Today is not a clean one-day change: EXS1.DE (change covers 4 trading days); DBXD.DE, SPY (no price since 2026-12-17).",
    );
  });
});
