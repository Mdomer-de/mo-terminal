import { describe, expect, it } from "vitest";
import { pageFor, parseCommand, TABS, terminalLink } from "../commands";
import { back, current, DEFAULT_LAYOUT, move, nextPanel, parseLayout, show } from "../layout";

describe("panel history", () => {
  it("remembers views for BACK and ignores repeats", () => {
    let s = show(DEFAULT_LAYOUT, 0, { code: "DATA", ticker: "SAP.DE" });
    s = show(s, 0, { code: "DATA", ticker: "SAP.DE" });
    expect(s.panels[0]).toHaveLength(2);
    s = back(s, 0);
    expect(current(s, 0)).toEqual({ code: "RISK" });
    expect(back(s, 0)).toBe(s); // nothing left to go back to
  });
});

describe("moving panels", () => {
  it("moves a panel and keeps it active", () => {
    const s = move(DEFAULT_LAYOUT, 0, 2);
    expect(s.panels.map((p) => p[0].code)).toEqual(["VAR", "ROLL", "RISK", "CORR"]);
    expect(s.active).toBe(2);
    expect(move(DEFAULT_LAYOUT, 0, 4)).toBe(DEFAULT_LAYOUT);
  });

  it("opens linked views in the next visible panel", () => {
    expect(nextPanel({ ...DEFAULT_LAYOUT, active: 1 }, 4)).toBe(2);
    expect(nextPanel({ ...DEFAULT_LAYOUT, active: 3 }, 4)).toBe(0);
    expect(nextPanel({ ...DEFAULT_LAYOUT, active: 1 }, 2)).toBe(0);
    expect(nextPanel({ ...DEFAULT_LAYOUT, active: 0 }, 1)).toBe(0);
  });
});

describe("saved layout", () => {
  it("round-trips and rejects anything malformed", () => {
    const s = show(DEFAULT_LAYOUT, 1, { code: "PAIR", ticker: "SAP.DE", ticker2: "SIE.DE" });
    expect(parseLayout(JSON.stringify(s))).toEqual(s);
    expect(parseLayout(null)).toBe(DEFAULT_LAYOUT);
    expect(parseLayout("{not json")).toBe(DEFAULT_LAYOUT);
    expect(parseLayout(JSON.stringify({ ...s, size: 3 }))).toBe(DEFAULT_LAYOUT);
    expect(parseLayout(JSON.stringify({ ...s, panels: [[{ code: "NOPE" }], [], [], []] }))).toBe(DEFAULT_LAYOUT);
  });
});

describe("functions with a page of their own", () => {
  it("What-if, Stress test and Portfolio open pages, with the ticker where there is one", () => {
    expect(pageFor({ code: "WHIF" })).toBe("/what-if");
    expect(pageFor({ code: "STRS" })).toBe("/stress-test");
    expect(pageFor({ code: "STRS", ticker: "SAP.DE" })).toBe("/stress-test?ticker=SAP.DE");
    expect(pageFor({ code: "STRS", ticker: "^GDAXI" })).toBe("/stress-test?ticker=%5EGDAXI");
    expect(pageFor({ code: "FCTR" })).toBe("/risk-drivers");
    expect(pageFor({ code: "PF" })).toBe("/portfolio#holdings");
    expect(pageFor({ code: "VAR", ticker: "SAP.DE" })).toBeUndefined();
  });

  it("links from the website go straight to the page", () => {
    expect(terminalLink({ code: "STRS" })).toBe("/stress-test");
    expect(terminalLink({ code: "VAR", ticker: "SAP.DE" })).toBe("/terminal/panels?go=VAR%20SAP.DE");
  });

  it("the dashboard's tabs are its own panels only", () => {
    expect(TABS).toEqual(["RISK", "VAR", "DD", "ROLL", "CORR"]);
    expect(TABS.every((code) => !pageFor({ code }))).toBe(true);
  });

  it("a layout saved with the stress test in a panel shows the view before it, or the default", () => {
    const saved = {
      active: 2,
      size: 2,
      panels: [[{ code: "DD" }, { code: "STRS", ticker: "SAP.DE" }], [{ code: "STRS" }], [{ code: "PORT" }, { code: "DATA" }], [{ code: "CORR" }]],
    };
    expect(parseLayout(JSON.stringify(saved))).toEqual({
      active: 2,
      size: 2,
      panels: [[{ code: "DD" }], [{ code: "VAR" }], [{ code: "DATA" }], [{ code: "CORR" }]],
    });
  });
});

describe("PAIR command", () => {
  it("takes exactly two different tickers", () => {
    expect(parseCommand("PAIR SAP.DE SIE.DE")).toEqual({ ok: true, command: { code: "PAIR", ticker: "SAP.DE", ticker2: "SIE.DE" } });
    expect(parseCommand("PAIR SAP.DE").ok).toBe(false);
    expect(parseCommand("PAIR SAP.DE SAP.DE").ok).toBe(false);
    expect(parseCommand("RISK SAP.DE SIE.DE").ok).toBe(false);
  });
});
