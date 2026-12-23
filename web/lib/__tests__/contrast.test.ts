import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** The design tokens, read from the stylesheet itself so the test can never drift from it. */
function tokens(file = "globals.css", selector = ":root"): Record<string, string> {
  const css = readFileSync(join(__dirname, "..", "..", "app", file), "utf-8");
  const root = css.slice(css.indexOf(`${selector} {`)).split("}")[0];
  return Object.fromEntries([...root.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
}

/** WCAG 2.x relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ["bg", "panel", "panel-2", "raised"];
const TEXT = ["fg", "muted", "dim", "amber", "up", "down", "info"];

describe("design tokens", () => {
  const t = tokens();

  it("reads every token from the stylesheet", () => {
    for (const name of [...SURFACES, ...TEXT]) expect(t[name], name).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("matches published WCAG reference values", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 10);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  // WCAG AA for normal-size text: 4.5:1. All UI text here is small, so no large-text relief.
  for (const surface of SURFACES)
    for (const text of TEXT)
      it(`${text} on ${surface} meets AA (4.5:1)`, () => {
        expect(contrast(t[text], t[surface])).toBeGreaterThanOrEqual(4.5);
      });

  it("chart series stay distinguishable from the panel (3:1 for graphics)", () => {
    for (const s of ["series-1", "series-2", "series-3", "series-4", "series-5"]) expect(contrast(t[s], t.panel), s).toBeGreaterThanOrEqual(3);
  });
});

describe("website tokens", () => {
  const t = tokens("(site)/site.css", ".site");
  const PAIRS = [
    ["ink", "paper"], // text on white
    ["soft", "paper"],
    ["ink", "hill"], // text on the amber chart and blocks
    ["ink", "fund"],
    ["soft", "fund"], // "Loading the holdings…"
    ["paper", "ink"], // buttons and US companies
    ["foot-text", "ink"], // footer
    ["hill", "ink"],
    ["ink", "tint"], // formulas and the current link
    ["soft", "tint"],
    ["loss", "paper"],
  ];
  for (const [text, surface] of PAIRS)
    it(`${text} on ${surface} meets AA (4.5:1)`, () => {
      expect(contrast(t[text], t[surface])).toBeGreaterThanOrEqual(4.5);
    });
});
