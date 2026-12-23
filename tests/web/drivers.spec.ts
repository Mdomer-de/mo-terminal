import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.4.0: Risk drivers (FCTR) splits the portfolio's risk over its holdings. Everything is
// calculated in the browser; the figures must equal the engine's on the same prices.

const root = path.join(__dirname, "../..");
/** The committed snapshot served as a fresh nightly one, on a night when markets are closed. */
const NIGHT = new Date("2026-12-01T03:00:00Z");
const nightly = JSON.stringify({ ...JSON.parse(readFileSync(path.join(root, "web/public/data/snapshot.fallback.json"), "utf8")), kind: "nightly" });

interface Holding {
  ticker: string;
  weight: number;
  risk_share: number;
  var: number;
  var_if_added: number;
  var_if_sold: number;
  tail_share: number;
}
interface Reference {
  years: number;
  weights: Record<string, number>;
  result: { confidence: number; var: number; tail_days: number; holdings: Holding[] };
}
/** Per lookback: target weights at 95% and 99%, then today's weights at 95% and 99%. */
const references = JSON.parse(readFileSync(path.join(root, "tests/fixtures/crosscheck.json"), "utf8")).contributions as Reference[];
const engine = (years: number, confidence: number, today = false): Reference["result"] =>
  references.filter((r) => r.years === years && r.result.confidence === confidence)[today ? 1 : 0].result;
const most = (r: Reference["result"], key: "risk_share" | "tail_share") => [...r.holdings].sort((a, b) => b[key] - a[key])[0];

const percent = (v: number) => `${(v * 100).toFixed(1)}%`;
const euros = (v: number) => `${v < 0 ? "-" : ""}€${Math.abs(Math.round(v * 1e6)).toLocaleString("en-US")}`;

async function open(page: Page, saved?: object) {
  await page.clock.setFixedTime(NIGHT);
  await page.route("**/data/snapshot*.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: nightly }));
  // Stored before the app starts: a page still loading would save the example portfolio over it.
  if (saved) await page.addInitScript((s) => window.localStorage.setItem("mo-terminal.portfolio.v1", JSON.stringify(s)), saved);
  await page.goto("/risk-drivers");
}

const main = (page: Page) => page.getByRole("main");
const bars = (page: Page) => main(page).getByRole("list", { name: "Share of the risk by holding" }).getByRole("listitem");
const table = (page: Page) => main(page).getByRole("table", { name: "VaR per holding" });
const choose = (page: Page, group: string, name: string) => main(page).getByRole("radiogroup", { name: group }).getByRole("radio", { name }).click();

test("the engine's figures, without asking the engine", async ({ page }, testInfo) => {
  const calls: string[] = [];
  page.on("request", (r) => r.method() === "POST" && calls.push(r.url()));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const ref = engine(3, 0.95);
  const top = most(ref, "risk_share");
  await expect(bars(page)).toHaveCount(12, { timeout: 45_000 });
  await expect(bars(page).first()).toContainText("SAP");
  await expect(bars(page).first()).toContainText(percent(top.risk_share));
  const first = table(page).locator("tbody tr").first().locator("td");
  await expect(first).toHaveText(["SAP", euros(top.var), `+${euros(top.var_if_added)}`, euros(top.var_if_sold)]);
  await expect(table(page).locator("tfoot")).toContainText(euros(ref.var));
  await expect(main(page).getByRole("group", { name: "Most risk for its size" })).toContainText("NVIDIA: 7% of the money");
  await expect(main(page)).toContainText("parametric VaR on the dashboard");
  await page.screenshot({ path: testInfo.outputPath("drivers-1600.png") });
  expect(calls).toEqual([]);
});

test("every switch follows: today's weights, the worst days, confidence and lookback", async ({ page }) => {
  await open(page);
  await expect(bars(page)).toHaveCount(12, { timeout: 45_000 });
  await choose(page, "Weights", "TODAY'S HOLDINGS");
  await expect(bars(page).first()).toContainText("NVIDIA");
  await expect(bars(page).first()).toContainText(percent(most(engine(3, 0.95, true), "risk_share").risk_share));
  await expect(main(page)).toContainText("parametric VaR at today's weights");
  await choose(page, "Risk on", "THE WORST DAYS");
  await expect(bars(page).first()).toContainText(percent(most(engine(3, 0.95, true), "tail_share").tail_share));
  await expect(main(page)).toContainText(`the ${engine(3, 0.95, true).tail_days} worst days`);
  await choose(page, "Confidence", "99%");
  await expect(main(page)).toContainText(`the ${engine(3, 0.99, true).tail_days} worst days`);
  await expect(table(page).locator("tfoot")).toContainText(euros(engine(3, 0.99, true).var));
  await choose(page, "Lookback", "5Y");
  await expect(table(page).locator("tfoot")).toContainText(euros(engine(5, 0.99, true).var));
  await choose(page, "Weights", "TARGET");
  await expect(table(page).locator("tfoot")).toContainText(euros(engine(5, 0.99).var));
});

test("the total is the parametric VaR of the dashboard", async ({ page }) => {
  await open(page);
  const total = table(page).locator("tfoot td").nth(1);
  await expect(total).toHaveText(/^€[\d,]+$/, { timeout: 45_000 });
  const figure = await total.innerText();
  await page.goto("/terminal/panels?go=VAR");
  await expect(page.getByTestId("panel-1").getByRole("row", { name: /Parametric/ }).first()).toContainText(figure, { timeout: 30_000 });
});

test("one single holding is all of the risk", async ({ page }) => {
  const one = JSON.parse(nightly);
  one.dataset.tickers = ["SAP.DE"];
  one.dataset.weights = { "SAP.DE": 1 };
  await page.route("**/api/dataset", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(one.dataset) }),
  );
  await open(page, { holdings: [{ ticker: "SAP.DE", weight: 0.5 }, { ticker: "GONE.DE", weight: 0.5 }] });
  await expect(bars(page)).toHaveCount(1, { timeout: 45_000 });
  await expect(bars(page).first()).toContainText("100.0%");
  await expect(main(page).getByRole("group", { name: "All holdings together" })).toContainText("100%");
  await expect(main(page).getByRole("status").filter({ hasText: "GONE.DE" })).toContainText("scaled up to 100%");
});

test("FCTR opens the page from the dashboard; a phone shows all of it without errors", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(bars(page)).toHaveCount(12, { timeout: 45_000 });
  await page.goto("/terminal/panels");
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("FCTR");
  await bar.press("Enter");
  await expect(page).toHaveURL(/\/risk-drivers$/);
  await expect(bars(page)).toHaveCount(12);
  await page.screenshot({ path: testInfo.outputPath("drivers-375.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const sold = table(page).locator("tbody tr").first().locator("td").last();
  await sold.scrollIntoViewIfNeeded(); // scrolls down, never sideways
  await expect(sold).toBeInViewport({ ratio: 1 });
  await expect(table(page).locator("tbody td").first()).toBeInViewport({ ratio: 1 });
  expect(errors).toEqual([]);
});
