import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.3.3: the What-if page. Plans within the loaded prices are computed in the browser
// while typing; older ones run on the engine.

const root = path.join(__dirname, "../..");
/** The committed snapshot served as a fresh nightly one, on a night when markets are closed. */
const NIGHT = new Date("2026-12-01T03:00:00Z");
const nightly = JSON.stringify({ ...JSON.parse(readFileSync(path.join(root, "web/public/data/snapshot.fallback.json"), "utf8")), kind: "nightly" });
const ENGINE = "**/api/whatif";

async function open(page: Page) {
  await page.clock.setFixedTime(NIGHT);
  await page.route("**/data/snapshot*.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: nightly }));
  await page.goto("/what-if");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(result(page)).toBeVisible({ timeout: 45_000 });
}

const form = (page: Page) => page.getByRole("form", { name: "Savings plan" });
const result = (page: Page) => page.getByTestId("whatif-result");
/** The amount under a label of the result. */
const figure = (page: Page, label: string) => result(page).locator("dt", { hasText: label }).locator("xpath=following-sibling::dd[1]");
const amount = async (page: Page, label: string) => Number((await figure(page, label).innerText()).replace(/[€,+]/g, ""));

test("the result follows the amounts while typing, without the engine", async ({ page }, testInfo) => {
  let calls = 0;
  await page.route(ENGINE, (route) => {
    calls += 1;
    return route.abort();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(page.getByRole("link", { name: "WHAT-IF" })).toHaveAttribute("aria-current", "page");
  await expect(result(page)).toContainText(/€10,000 at the start \+ €500 × \d\d months/);
  await expect(result(page)).toContainText(/€[\d,]+ (more|less) than the same plan in world stocks/);
  await expect(result(page).getByRole("list", { name: "Profit by holding" }).getByRole("listitem")).toHaveCount(12);
  await page.screenshot({ path: testInfo.outputPath("whatif-1600.png") });

  // Twice the money on the same days: twice the value and the same yearly return.
  const [worth, rate] = [await amount(page, "Worth today"), await figure(page, "Return per year").innerText()];
  await form(page).getByLabel("At the start (€)").fill("20.000"); // a German thousands point
  await form(page).getByLabel("Every month (€)").fill("1,000");
  await expect.poll(async () => Math.abs((await amount(page, "Worth today")) - 2 * worth)).toBeLessThanOrEqual(1);
  await expect(figure(page, "Return per year")).toHaveText(rate);

  await form(page).getByRole("button", { name: "All at once" }).click();
  await expect(figure(page, "Paid in")).toHaveText("€40,000");
  await expect(result(page)).toContainText("€40,000 at the start");
  expect(calls).toBe(0);
});

test("the browser and the engine agree on the same plan", async ({ page, request }) => {
  await open(page);
  const { dataset, demo } = JSON.parse(nightly);
  const api = process.env.PW_API_PORT ?? "8100";
  const [start, end] = [dataset.holding_period.start, dataset.dates[dataset.dates.length - 1]];
  const answer = await request.post(`http://localhost:${api}/api/whatif`, { data: { holdings: demo.holdings, benchmark: dataset.benchmark, start, end, lump_sum_eur: 10_000, monthly_eur: 500 } });
  expect(answer.ok()).toBe(true);
  const engine = await answer.json();
  expect(engine.contributed_eur).toBe(await amount(page, "Paid in"));
  // The engine's test prices are a later download than the snapshot's: equal to about 1%.
  expect(Math.abs((await amount(page, "Worth today")) / engine.portfolio.final_value_eur - 1)).toBeLessThan(0.01);
});

test("invalid plans are explained and correct themselves", async ({ page }) => {
  await open(page);
  const alert = form(page).getByRole("alert");
  await form(page).getByLabel("At the start (€)").fill("0");
  await form(page).getByLabel("Every month (€)").fill("0");
  await expect(alert).toHaveText("Enter a lump sum, a monthly amount, or both.");
  await expect(result(page)).toHaveCount(0);
  await form(page).getByLabel("Every month (€)").fill("-50");
  await expect(alert).toContainText("monthly amount must be zero or a positive");
  await form(page).getByLabel("Every month (€)").fill("50");
  await expect(alert).toHaveCount(0);
  await expect(result(page)).toBeVisible();
  await form(page).getByLabel("Start", { exact: true }).fill("2026-11-20");
  await expect(page.getByText("The period is too short: choose at least one month.")).toBeVisible();
});

test("a start before the loaded prices runs on the engine, once", async ({ page }) => {
  await open(page);
  let calls = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/whatif")) calls += 1;
  });
  await form(page).getByLabel("Start", { exact: true }).fill("2021-06-01");
  for (const v of ["6", "60", "600"]) await form(page).getByLabel("Every month (€)").fill(v);
  await expect(result(page)).toContainText("€600 ×", { timeout: 45_000 });
  expect(calls).toBe(1);
});

test("WHIF opens the page; the whole top row fits a phone", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.screenshot({ path: testInfo.outputPath("whatif-375.png") });
  await page.goto("/terminal/panels");
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("WHIF");
  await bar.press("Enter");
  await expect(page).toHaveURL(/\/what-if$/);
  await expect(result(page)).toBeVisible();
  for (const name of ["HOME", "DASHBOARD", "PORTFOLIO", "WHAT-IF", "STRESS TEST", "RISK DRIVERS"])
    await expect(page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
