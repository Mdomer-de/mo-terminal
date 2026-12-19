import { describe, expect, it } from "vitest";
import { anyMarketOpen, marketSessions } from "../marketClock";

const at = (iso: string) => new Date(iso);
const open = (iso: string, holidays = {}) =>
  Object.fromEntries(marketSessions(at(iso), holidays).map((s) => [s.code, s.open]));

describe("market clock", () => {
  it("winter: XETRA 09:00-17:30 CET, NYSE 09:30-16:00 EST", () => {
    expect(open("2026-12-01T07:59:00Z")).toEqual({ XETRA: false, NYSE: false }); // 08:59 Berlin
    expect(open("2026-12-01T08:00:00Z")).toEqual({ XETRA: true, NYSE: false }); // 09:00 Berlin
    expect(open("2026-12-01T14:30:00Z")).toEqual({ XETRA: true, NYSE: true }); // 09:30 New York
    expect(open("2026-12-01T16:30:00Z")).toEqual({ XETRA: false, NYSE: true }); // 17:30 Berlin
    expect(open("2026-12-01T21:00:00Z")).toEqual({ XETRA: false, NYSE: false }); // 16:00 New York
  });

  it("summer time shifts the UTC window by one hour", () => {
    expect(open("2026-07-01T07:00:00Z").XETRA).toBe(true); // 09:00 CEST
    expect(open("2026-07-01T13:30:00Z").NYSE).toBe(true); // 09:30 EDT
    expect(open("2026-07-01T20:00:00Z").NYSE).toBe(false); // 16:00 EDT
  });

  it("handles the weeks when US and European clocks differ (US switches first)", () => {
    // 2026-03-09: New York already on EDT, Berlin still on CET -> NYSE opens 13:30 UTC
    expect(open("2026-03-09T13:30:00Z").NYSE).toBe(true);
    expect(open("2026-03-09T13:29:00Z").NYSE).toBe(false);
  });

  it("weekends and published holidays are closed", () => {
    expect(anyMarketOpen(at("2026-12-05T12:00:00Z"))).toBe(false); // Saturday
    const holidays = { XETRA: ["2026-12-24"], NYSE: ["2026-12-25"] };
    const s = marketSessions(at("2026-12-24T10:00:00Z"), holidays);
    expect(s.find((x) => x.code === "XETRA")).toMatchObject({ open: false, holiday: true, localTime: "11:00" });
    expect(open("2026-12-24T15:00:00Z", holidays).NYSE).toBe(true); // NYSE trades on 24 Dec
  });
});
