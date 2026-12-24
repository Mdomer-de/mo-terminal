import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FUNCTION_MAP } from "../commands";
import { STORIES } from "../news";
import { storyOutcome } from "../quant/news";
import { addsRisk, badDay, crisis, drivesIt, falls, growing, growingSentence, inside, news, newsBars, QUESTIONS, sectors, shortAnswer, together, togetherWith } from "../site/answers";
import { exampleFacts, type Facts } from "../site/facts";
import { findTerms, groupOf, TERM_GROUPS, TERMS, VAR_DEMO } from "../site/terms";
import type { Snapshot } from "../types";

const load = (): Snapshot => JSON.parse(readFileSync(path.join(__dirname, "../../public/data/snapshot.fallback.json"), "utf8")) as Snapshot;
const snapshot = load();
const f = exampleFacts(snapshot);

/** The same portfolio with its price history run backwards: it loses, trails and is not back. */
function backwards(): Facts {
  const s = load();
  for (const t of s.dataset.tickers) s.dataset.prices[t].reverse();
  return exampleFacts(s);
}

/** First number of a text: "€12,894" -> 12894, "−17.5%" -> -17.5. */
const number = (s: string): number => Number((/[−-]?[\d,]*\.?\d+/.exec(s)?.[0] ?? "").replace("−", "-").replaceAll(",", ""));
const worked = (id: string, facts = f) => {
  const w = TERMS.find((t) => t.id === id)?.worked(facts);
  if (!w) throw new Error(`no worked example for ${id}`);
  return w;
};

/** Recompute the left side of a formula exactly as printed: "(20.14% − 2.66%) / 14.15%". */
function evaluate(formula: string): number {
  const code = formula
    .split(" = ")[0]
    .replace(/^[A-Z][a-z]+: /, "")
    .replaceAll("€", "")
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replaceAll("−", "-")
    .replaceAll("×", "*")
    .replaceAll("^", "**")
    .replace(/√(\([^)]*\)|\d+)/g, "Math.sqrt($1)")
    .replace(/([\d.]+)%/g, "($1/100)");
  if (!/^[\d\s.()*/+-]|Math/.test(code)) throw new Error(`not arithmetic: ${code}`);
  return new Function(`return ${code}`)() as number;
}

describe("terms explained", () => {
  it("has 36 terms in ten groups, each with its own address", () => {
    expect(TERM_GROUPS).toHaveLength(10);
    expect(TERMS).toHaveLength(36);
    const ids = [...TERMS.map((t) => t.id), ...TERM_GROUPS.map((g) => g.id), VAR_DEMO];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z-]+$/);
  });

  it("points every term at an existing panel", () => {
    for (const t of TERMS) expect(FUNCTION_MAP.get(t.code)?.available, t.id).toBe(true);
  });

  it("works out every example, in good and in bad times", () => {
    for (const facts of [f, backwards()])
      for (const t of TERMS) {
        const w = worked(t.id, facts);
        const text = [w.value, ...w.steps, w.formula ?? "", w.note ?? ""].join(" ");
        expect(text, t.id).not.toMatch(/NaN|undefined|null|Infinity|—|--|−−/);
        expect(text, t.id).not.toMatch(/(^|[\s(€])-\d/); // minus signs, not hyphens
        expect(w.steps.length, t.id).toBeGreaterThanOrEqual(2);
      }
  });

  // The formula as printed, recalculated from its own rounded inputs, gives the printed result.
  const ARITHMETIC = ["return", "cagr", "benchmark", "sharpe", "sortino", "volatility", "var", "var-methods", "ten-day-var", "max-drawdown", "calmar", "diversification-ratio", "time-weighted-return", "risk-share", "component-var", "marginal-var", "factor", "factor-exposure", "r-squared", "alpha"];
  for (const id of ARITHMETIC)
    it(`${id}: the printed formula adds up`, () => {
      for (const facts of [f, backwards()]) {
        const formula = worked(id, facts).formula ?? "";
        const result = formula.split(" = ")[1];
        const printed = number(result) / (result.includes("%") ? 100 : 1);
        const tolerance = Math.max(Math.abs(printed) * 0.01, result.includes("%") ? 0.0011 : 0.011);
        expect(Math.abs(evaluate(formula) - printed), formula).toBeLessThanOrEqual(tolerance);
      }
    });

  it("savings plans: the made-up example is right", () => {
    expect(1000 * 1.1 * 0.9 + 1000 * 0.9).toBe(1890);
    const r = (-1 + Math.sqrt(1 + 4 * 1.89)) / 2 - 1; // x² + x = 1.89
    expect((r * 100).toFixed(1)).toBe("-3.7");
    expect(((Math.sqrt(1.1 * 0.9) - 1) * 100).toFixed(1)).toBe("-0.5");
  });

  it("shows the terminal's figures", () => {
    const k = f.report.kpis;
    expect(number(worked("var").value)).toBe(Math.round(k.var_95 * 1e6));
    expect(number(worked("cvar").value)).toBe(Math.round(k.cvar_95 * 1e6));
    expect(number(worked("max-drawdown").value)).toBeCloseTo(k.max_drawdown * 100, 1);
    expect(number(worked("beta").value)).toBeCloseTo(k.beta ?? NaN, 2);
  });

  it("finds terms by name or by everyday words", () => {
    expect(findTerms("VaR").map((t) => t.id)).toContain("var");
    expect(findTerms("bumpy").map((t) => t.id)).toEqual(["volatility", "ewma"]);
    expect(findTerms("sharpe")).toHaveLength(2);
    expect(findTerms("zzz")).toEqual([]);
  });

  it("finds the group of a group or a term", () => {
    expect(groupOf("bad-days")?.id).toBe("bad-days");
    expect(groupOf("beta")?.id).toBe("ups-and-downs");
    expect(groupOf("nonsense")).toBeUndefined();
  });
});

describe("the nine questions", () => {
  it("each lead to an existing term and panel", () => {
    expect(QUESTIONS).toHaveLength(9);
    for (const q of QUESTIONS) {
      expect(q.term === VAR_DEMO || TERMS.some((t) => t.id === q.term), q.id).toBe(true);
      expect(FUNCTION_MAP.get(q.code)?.available, q.id).toBe(true);
    }
  });

  it("growth: every case has its own true wording", () => {
    expect(growingSentence(1.2, 0.69)).toBe("It more than doubled, and beat the market.");
    expect(growingSentence(0.4, 0.69)).toBe("It grew 40%, but the market did better.");
    expect(growingSentence(-0.2, 0.1)).toBe("It lost 20%, but the market did better.");
    expect(growingSentence(-0.2, -0.1)).toBe("It lost 20%, and the market lost less.");
    expect(growingSentence(-0.1, -0.3)).toBe("It lost 10%, but the market lost more.");
    expect(growingSentence(0.3, 0.301)).toBe("It grew 30%, the same as the market.");
    expect(growingSentence(0, -0.1)).toBe("It ended where it started, and beat the market.");
  });

  it("good times", () => {
    expect(growing(f).means).toMatch(/It grew [\d.]+% a year\. The world stock market grew [\d.]+% a year\.$/);
    expect(falls(f).means).toMatch(/It was back at its old high by /);
    expect(number(badDay(f, 0.95).big)).toBe(Math.round(f.report.kpis.var_95 * 1e6));
    expect(number(badDay(f, 0.99).big)).toBeGreaterThan(number(badDay(f, 0.95).big));
    expect(shortAnswer("growing", f)).toBe("It more than doubled, and beat the market.");
  });

  it("bad times: nothing cheerful, nothing broken", () => {
    const bad = backwards();
    expect(growing(bad).means).toMatch(/It lost [\d.]+% a year\. The world stock market grew/);
    expect(falls(bad).means).toContain("It has not been back at its old high yet.");
    expect(shortAnswer("growing", bad)).toMatch(/^It lost \d+%, but the market did better\.$/);
    expect(shortAnswer("falls", bad)).toContain("It is not back yet.");
    for (const q of QUESTIONS) expect(shortAnswer(q.id, bad), q.id).not.toMatch(/NaN|undefined|null|—/);
  });

  it("big news: a loss, a recovery and a gain each have their own true wording", () => {
    const answer = (id: string) => news(f, storyOutcome(f.ds, STORIES.find((s) => s.id === id)!, f.ds.weights)!);
    expect(answer("nvidia-2026").means).toMatch(/^From the close on 6 November 2026 to 20 November 2026, €1,000,000 would have lost €5\d,\d{3}\. The world stock market lost 3\.\d%\. It is not back above its starting value yet\.$/);
    expect(answer("iran-2026").means).toContain("It was back above its starting value on 17 April 2026.");
    expect(answer("germany-2025")).toMatchObject({ big: expect.stringMatching(/^\+1\.\d%$/), means: expect.stringMatching(/would have gained €13,\d{3}\. The world stock market lost 1\.\d%\. The gain was gone by 7 March 2025\.$/) });
    expect(newsBars(f, 3).map((b) => b.story.short)).toEqual(["Nvidia", "Iran war", "Tariffs"]);
    expect(shortAnswer("news", f)).toMatch(/^Nvidia’s November crisis: −5\.\d%\. Market: −3\.\d%\.$/);
  });

  it("who adds the risk: at the start, today, and with a holding that lowers it", () => {
    const start = addsRisk(f, false);
    expect(start.parts).toHaveLength(12);
    expect(start.parts.reduce((s, x) => s + x.risk, 0)).toBeCloseTo(1, 10);
    expect(start.means).toMatch(/^It is \d+% of the money and \d+% of the risk\. At the other end: US bond fund, with 8% of the money and 1% of the risk\.$/);
    expect(addsRisk(f, true).big).toBe("NVIDIA");
    expect(addsRisk(f, true).means).toContain("US bond fund, with 4% of the money and almost none of the risk.");
    const s = load();
    const px = s.dataset.prices["AGG"]; // turned into a perfect hedge: up when SAP is down
    s.dataset.prices["SAP.DE"].forEach((v, i, all) => (px[i] = 100 * (all[0] / v)));
    const hedged = addsRisk(exampleFacts(s), false);
    expect(hedged.parts.at(-1)?.risk).toBeLessThan(0);
    expect(hedged.means).toContain("US bond fund, with 8% of the money, even lowers the risk.");
  });

  it("what drives it: the parts of the risk and of the return add up", () => {
    const m = f.factors!;
    const risk = drivesIt(m, f.ds.weights, "risk")!;
    expect(risk.big).toMatch(/^\d+% the market$/);
    expect(risk.parts.reduce((s, x) => s + x.value, 0)).toBeCloseTo(1, 10);
    const back = drivesIt(m, f.ds.weights, "return")!;
    expect(number(back.big)).toBeCloseTo(back.parts.reduce((s, x) => s + x.value, 0) * 100, 1);
    expect(back.means).toMatch(/points of it came from the market, and .* are not explained by any force\. That last part is uncertain: it lies between/);
    expect(shortAnswer("drives-it", f)).toMatch(/^\d+% of the ups and downs come from the market, \d+% from the companies themselves\.$/);
  });

  it("what drives it: missing data is said, never guessed", () => {
    expect(shortAnswer("drives-it", { ...f, factors: null })).toBe("The data on market forces is not available right now.");
    expect(drivesIt(f.factors!, { "OTHER.DE": 1 }, "risk")).toBeNull();
    for (const id of ["factor", "factor-exposure", "r-squared", "alpha"]) expect(TERMS.find((t) => t.id === id)?.worked({ ...f, factors: null }), id).toBeNull();
  });

  it("crises: the loss, the market and what is estimated", () => {
    const [first, second] = f.stress?.replays ?? [];
    const c = crisis(f, first);
    expect(c?.big).toBe("−44.3%");
    expect(c?.estimated).toBe("Estimated from an index, because there are no prices that far back: German stock fund.");
    expect(crisis(f, second)?.estimated).toBe("");
    expect(shortAnswer("2008", f)).toBe("It would have lost 44%. The market lost 54%.");
    expect(shortAnswer("2008", { ...f, stress: undefined })).toBeNull();
  });

  it("moving together: every other holding once, most alike first", () => {
    const others = togetherWith(f, "SAP.DE");
    expect(others).toHaveLength(11);
    expect(others[0].value).toBeGreaterThanOrEqual(others[10].value);
    expect(together(f, "SAP.DE").means).toContain(`most like ${others[0].name} and least like ${others[10].name}`);
  });

  it("what's in it: sectors add up to the whole", () => {
    expect(sectors(f).reduce((s, x) => s + x.weight, 0)).toBeCloseTo(1, 10);
    expect(inside(f).big).toMatch(/^NVIDIA, \d+%$/);
    expect(inside(f).means).toBe("The largest holding. It started at 7% of the portfolio. Nothing was bought or sold in between.");
  });
});
