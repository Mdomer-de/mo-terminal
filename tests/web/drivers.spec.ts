import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.4.0: Risk drivers (FCTR) splits the portfolio's risk over its holdings. Everything is
// calculated in the browser; the figures must equal the engine's on the same prices.
// v0.4.2: a second part splits risk and return over eight market forces.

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

async function open(page: Page, saved?: object, address = "/risk-drivers") {
  await page.clock.setFixedTime(NIGHT);
  await page.route("**/data/snapshot*.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: nightly }));
  // Stored before the app starts: a page still loading would save the example portfolio over it.
  if (saved) await page.addInitScript((s) => window.sessionStorage.setItem("mo-terminal.portfolio.v1", JSON.stringify(s)), saved);
  await page.goto(address);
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
  await expect(main(page)).toContainText("parametric VaR in the VAR panel");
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
  await page.getByRole("radiogroup", { name: "Lookback" }).getByRole("radio", { name: "5Y" }).click();
  await expect(table(page).locator("tfoot")).toContainText(euros(engine(5, 0.99, true).var));
  await choose(page, "Weights", "TARGET");
  await expect(table(page).locator("tfoot")).toContainText(euros(engine(5, 0.99).var));
});

test("the total is the parametric VaR of the terminal", async ({ page }) => {
  await open(page);
  const total = table(page).locator("tfoot td").nth(1);
  await expect(total).toHaveText(/^€[\d,]+$/, { timeout: 45_000 });
  const figure = await total.innerText();
  await page.goto("/terminal?go=VAR");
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

test("FCTR opens the page from the terminal; a phone shows all of it without errors", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(bars(page)).toHaveCount(12, { timeout: 45_000 });
  await page.goto("/terminal");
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

interface Model {
  drivers: string[];
  weeks: number;
  end: string;
  cash: number;
  holdings: { ticker: string; region: string; links: number[]; returns: number[]; unexplained: number; r_squared: number }[];
  driver_cov: Record<string, number[][]>;
  return_cov: number[][];
}
const snapshot = JSON.parse(nightly) as { factors: Model; demo: { holdings: { ticker: string; weight: number }[] } };
const model = snapshot.factors;

/** One force's share of the risk, written out on its own as the reference for the page. */
function riskOf(driver: string, weights: Record<string, number>): number {
  const all = Object.values(weights).reduce((a, b) => a + b, 0);
  const w = model.holdings.map((h) => (weights[h.ticker] ?? 0) / all);
  const k = model.drivers.indexOf(driver);
  let [variance, part] = [0, 0];
  model.holdings.forEach((h, i) =>
    w.forEach((wj, j) => {
      variance += w[i] * wj * model.return_cov[i][j];
      part += w[i] * h.links[k] * wj * model.driver_cov[h.region][k][j];
    }),
  );
  return part / variance;
}
const target = Object.fromEntries(snapshot.demo.holdings.map((h) => [h.ticker, h.weight]));
const holding = (ticker: string) => model.holdings.find((h) => h.ticker === ticker)!;

const forces = (page: Page) => page.getByTestId("market-drivers");
const riskBars = (page: Page) => forces(page).getByRole("list", { name: "Share of the risk by force" }).getByRole("listitem");
const returnBars = (page: Page) => forces(page).getByRole("list", { name: "Return by force" }).getByRole("listitem");
const figure = async (row: ReturnType<typeof riskBars>) => Number((await row.locator(".num").innerText()).replace("%", ""));

test("market forces: risk and return of the portfolio add up, from the saved results", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1040 });
  const calls: string[] = [];
  page.on("request", (r) => r.method() === "POST" && calls.push(r.url()));
  await open(page);
  await expect(riskBars(page)).toHaveCount(9, { timeout: 45_000 });
  await expect(riskBars(page).first()).toContainText(percent(riskOf("market", target)));
  let sum = 0;
  for (const row of await riskBars(page).all()) sum += await figure(row);
  expect(Math.abs(sum - 100)).toBeLessThan(0.5); // nine rounded figures
  const rows = await returnBars(page).all();
  const values = await Promise.all(rows.map(figure));
  expect(Math.abs(values.slice(0, -1).reduce((a, b) => a + b, 0) - values.at(-1)!)).toBeLessThan(0.5);
  await expect(forces(page).getByRole("note")).toContainText("This is not a measure of skill.");
  await expect(forces(page).getByRole("note")).toContainText("picked knowing they had done well");
  await expect(page.getByTestId("drivers-basis")).toContainText(`${model.weeks} weeks`);
  await expect(page.getByTestId("drivers-basis")).toContainText(model.end);
  await expect(forces(page)).toContainText("Kenneth R. French Data Library");
  await forces(page).evaluate((el) => el.scrollIntoView());
  await page.screenshot({ path: testInfo.outputPath("forces-1440.png") });
  expect(calls).toEqual([]);
});

test("market forces: today's weights and one holding", async ({ page }) => {
  await open(page);
  await expect(riskBars(page).first()).toContainText(percent(riskOf("market", target)), { timeout: 45_000 });
  const own = percent(1 - model.drivers.reduce((sum, d) => sum + riskOf(d, target), 0));
  await expect(riskBars(page).last()).toContainText(own);
  await choose(page, "Weights", "TODAY'S HOLDINGS");
  await expect(riskBars(page).last()).not.toContainText(own); // the market's share happens to stay the same
  await forces(page).getByRole("combobox", { name: "What to look at" }).selectOption({ label: "Deutsche Telekom" });
  await expect(page).toHaveURL(/ticker=DTE\.DE$/);
  await expect(riskBars(page).first()).toContainText(percent(riskOf("market", { "DTE.DE": 1 })));
  await expect(riskBars(page).last()).toContainText("The company itself");
  await expect(riskBars(page).last()).toContainText(percent(1 - holding("DTE.DE").r_squared));
  await expect(forces(page).getByRole("table", { name: "Links to each force" }).locator("tbody tr")).toHaveCount(1);
  await expect(bars(page)).toHaveCount(12); // the first half keeps showing the portfolio
  await forces(page).getByRole("combobox", { name: "What to look at" }).selectOption({ label: "The whole portfolio" });
  await expect(page).toHaveURL(/\/risk-drivers$/);
  await expect(forces(page).getByRole("table", { name: "Links to each force" }).locator("tbody tr")).toHaveCount(12);
});

test("FCTR SAP.DE opens the forces behind SAP", async ({ page }) => {
  await open(page, undefined, "/terminal");
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("FCTR SAP.DE");
  await bar.press("Enter");
  await expect(page).toHaveURL(/\/risk-drivers\?ticker=SAP\.DE$/, { timeout: 45_000 });
  await expect(riskBars(page).first()).toContainText(percent(riskOf("market", { "SAP.DE": 1 })), { timeout: 45_000 });
  await expect(forces(page).getByRole("heading", { name: "What drives it?" })).toBeInViewport();
});

test("an address that names no real ticker shows the portfolio", async ({ page }) => {
  await open(page, undefined, "/risk-drivers?ticker=%3Cscript%3E");
  await expect(riskBars(page).first()).toContainText(percent(riskOf("market", target)), { timeout: 45_000 });
});

test("the factor source is offline: only that part says so, and trying again brings it back", async ({ page }) => {
  let down = true;
  await page.route("**/api/factors", (route) =>
    route.fulfill(
      down
        ? { status: 503, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ detail: "The data on market drivers is not available right now." }) }
        : { status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(model) },
    ),
  );
  const without = JSON.stringify({ ...JSON.parse(nightly), factors: null });
  await page.clock.setFixedTime(NIGHT);
  await page.route("**/data/snapshot*.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: without }));
  await page.goto("/risk-drivers");
  await expect(forces(page)).toContainText("not available right now", { timeout: 45_000 });
  await expect(bars(page)).toHaveCount(12);
  down = false;
  await forces(page).getByRole("button", { name: "Try again" }).click();
  await expect(riskBars(page).first()).toContainText(percent(riskOf("market", target)));
});

test("market forces fit a phone", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, undefined, "/risk-drivers?ticker=NVDA");
  await expect(riskBars(page)).toHaveCount(9, { timeout: 45_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  for (const row of await riskBars(page).all()) {
    await row.scrollIntoViewIfNeeded();
    await expect(row.locator(".num")).toBeInViewport({ ratio: 1 });
  }
  await page.screenshot({ path: testInfo.outputPath("forces-375.png") });
});
