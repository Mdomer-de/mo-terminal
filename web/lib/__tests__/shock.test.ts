import { describe, expect, it } from "vitest";
import { crisisPresets, formOf, parseShock, PRESETS, type ShockForm } from "../shock";

const form = (f: Partial<ShockForm>): ShockForm => ({ us: "", europe: "", rates: "", dollar: "", ...f });

describe("parseShock", () => {
  it("reads percent for shares and the dollar, points for rates", () => {
    expect(parseShock(form({ us: "-30", europe: "12,5", rates: "+2", dollar: "−15" }))).toEqual({
      shock: { us: -0.3, europe: 0.125, rates: 2, dollar: -0.15 },
      problem: null,
    });
  });

  it("treats an empty or half-typed field as no move", () => {
    expect(parseShock(form({ us: "-", europe: " ", rates: "+" })).shock).toEqual({ us: 0, europe: 0, rates: 0, dollar: 0 });
  });

  it.each([
    [{ us: "-91" }, "US shares: between -90 and 100 %."],
    [{ europe: "101" }, "European shares: between -90 and 100 %."],
    [{ rates: "5.1" }, "Interest rates: between -5 and 5 points."],
    [{ dollar: "-51" }, "Dollar: between -50 and 50 %."],
    [{ us: "abc" }, "US shares: enter a number."],
  ])("refuses %o", (bad, problem) => {
    expect(parseShock(form(bad))).toEqual({ shock: null, problem });
  });
});

describe("presets", () => {
  it("are all valid shocks and survive a round trip through the form", () => {
    const crisis = { id: "gfc-2008", name: "2008 financial crisis", us: -0.567753, europe: -0.593, rates: -1.774, dollar: 0.1176 };
    for (const p of [...PRESETS, ...crisisPresets([crisis])]) {
      const { shock, problem } = parseShock(formOf(p.shock));
      expect(problem, p.label).toBeNull();
      expect(shock!.us).toBeCloseTo(p.shock.us, 3);
      expect(shock!.rates).toBeCloseTo(p.shock.rates, 2);
    }
    expect(crisisPresets([crisis])[0].label).toBe("2008-sized");
    expect(formOf(crisis)).toEqual({ us: "-56.8", europe: "-59.3", rates: "-1.77", dollar: "11.8" });
  });
});
