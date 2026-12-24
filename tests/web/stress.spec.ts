import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.3.3: the stress test has a page of its own (STRS opens it).
// v0.3.0: it replays past crises. The demo portfolio comes from the snapshot, other
// portfolios and tickers from the engine; weights are applied in the browser.
// v0.3.1: a custom shock of shares, rates and the dollar, computed while typing.

const root = path.join(__dirname, "../..");
/** The committed snapshot served as a fresh nightly one, on a night when markets are closed. */
const NIGHT = new Date("2026-12-01T03:00:00Z");
const nightly = JSON.stringify({ ...JSON.parse(readFileSync(path.join(root, "web/public/data/snapshot.fallback.json"), "utf8")), kind: "nightly" });
/** Engine results on the same prices: target weights first, then today's weights. */
const reference = JSON.parse(readFileSync(path.join(root, "tests/fixtures/crosscheck.json"), "utf8"));
const outcomes = reference.stress.outcomes as { crisis: string; total_return: number }[];
const shocks = reference.shocks.results as { total_return: number }[];
const percent = (v: number) => `${(v * 100).toFixed(1)}%`;
const shown = (i: number) => percent(outcomes[i].total_return);
const REPLAYS = "**/api/stress/replays";
const LINKS = "**/api/stress/sensitivities";

async function open(page: Page, address = "/stress-test", snapshot = nightly) {
  await page.clock.setFixedTime(NIGHT);
  await page.route("**/data/snapshot*.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: snapshot }));
  await page.goto(address);
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  await expect(panel(page).getByRole("group", { name: "Crash" })).toBeVisible({ timeout: 45_000 });
}

const panel = (page: Page) => page.getByRole("main");
const tile = (page: Page, name: RegExp) => panel(page).getByRole("group", { name: "Crash" }).getByRole("button", { name });
const rows = (page: Page) => panel(page).getByRole("table", { name: "Result per holding" }).locator("tbody tr");

test("the demo portfolio replays three crises without the engine", async ({ page }, testInfo) => {
  let calls = 0;
  await page.route(REPLAYS, (route) => {
    calls += 1;
    return route.abort();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(tile(page, /2008/)).toContainText("-44.3%");
  await expect(tile(page, /COVID/)).toContainText("-31.4%");
  await expect(tile(page, /2022/)).toContainText("-19.3%");
  await expect(tile(page, /2008/)).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page)).toHaveCount(12);
  await expect(rows(page).filter({ hasText: "ESTIMATED" })).toHaveCount(1); // the DAX fund
  await tile(page, /COVID/).click();
  await expect(panel(page)).toContainText("2020-03-18"); // the portfolio's own worst point
  await expect(rows(page).filter({ hasText: "ESTIMATED" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("stress-1600.png") });
  expect(calls).toBe(0);
});

test("the weights switch recomputes with today's drifted holdings", async ({ page }) => {
  await open(page);
  const weights = panel(page).getByRole("radiogroup", { name: "Weights" });
  await expect(weights.getByRole("radio", { name: "TARGET" })).toHaveAttribute("aria-checked", "true");
  await weights.getByRole("radio", { name: "TODAY'S HOLDINGS" }).click();
  await expect(tile(page, /2008/)).toContainText(shown(3));
  await expect(tile(page, /COVID/)).toContainText(shown(4));
  await expect(tile(page, /2022/)).toContainText(shown(5));
  await expect(panel(page).getByTestId("basis")).toContainText("today's weights");
});

test("a single holding, and one outside the demo portfolio from the engine", async ({ page }) => {
  await open(page);
  await panel(page).getByRole("combobox", { name: "What to test" }).selectOption({ label: "SAP" });
  await expect(page).toHaveURL(/\/stress-test\?ticker=SAP\.DE$/);
  await expect(tile(page, /2008/)).toContainText("-34.9%");
  await expect(rows(page)).toHaveCount(1);
  await expect(panel(page).getByRole("radiogroup", { name: "Weights" })).toHaveCount(0);
  const answered = page.waitForResponse(REPLAYS);
  await page.goto("/stress-test?ticker=IWDA.AS");
  expect((await answered).status()).toBe(200);
  await expect(rows(page).filter({ hasText: "ESTIMATED" })).toHaveCount(1);
});

test("a holding that failed to download is left out and says so", async ({ page }) => {
  const { stress, ...older } = JSON.parse(nightly); // a snapshot from before v0.3.0
  await page.route(REPLAYS, (route) => {
    const replays = stress.replays.map((r: { holdings: { ticker: string }[] }) => ({
      ...r,
      holdings: r.holdings.filter((h) => h.ticker !== "SAP.DE"),
      issues: [{ ticker: "SAP.DE", severity: "error", message: "download failed (Timeout); left out of this replay" }],
    }));
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ...stress, replays }) });
  });
  await open(page, "/stress-test", JSON.stringify(older));
  await expect(rows(page)).toHaveCount(11);
  await expect(panel(page).getByRole("status").filter({ hasText: "is left out" })).toBeVisible();
  await expect(panel(page)).toContainText("download failed (Timeout)");
});

test("an unreachable engine gives a clear message and recovers by itself", async ({ page }) => {
  await open(page);
  await page.route(REPLAYS, (route) => route.abort());
  await page.goto("/stress-test?ticker=IWDA.AS");
  await expect(panel(page)).toContainText("Risk engine unreachable");
  await page.unroute(REPLAYS);
  await expect(tile(page, /2008/)).toBeVisible({ timeout: 20_000 });
});

test("375px: the page fits a phone without sideways scrolling or console errors", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(tile(page, /2008/)).toContainText("-44.3%");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await rows(page).getByText("ESTIMATED").scrollIntoViewIfNeeded(); // scrolls down, never sideways
  await expect(rows(page).getByText("ESTIMATED")).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("stress-375.png") });
  expect(errors).toEqual([]);
});

const custom = (page: Page) => panel(page).getByRole("button", { name: /Your own crash/ }).click();
const field = (page: Page, name: string) => panel(page).getByRole("group", { name: "Shock" }).getByRole("textbox", { name });
const preset = (page: Page, name: string) => panel(page).getByRole("button", { name, exact: true });
const total = (page: Page) => panel(page).getByRole("table", { name: "Result per holding" }).locator("tfoot");
const check = (page: Page) => panel(page).getByRole("table", { name: "Model check" }).locator("tbody tr");

test("a custom shock is computed while typing, without the engine", async ({ page }, testInfo) => {
  let calls = 0;
  await page.route("**/api/stress/**", (route) => {
    calls += 1;
    return route.abort();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await custom(page);
  await expect(preset(page, "Share crash")).toHaveAttribute("aria-pressed", "true");
  await expect(total(page)).toContainText(percent(shocks[0].total_return));
  await expect(rows(page)).toHaveCount(12);

  await field(page, "US shares").fill("-20");
  await field(page, "European shares").fill("10");
  await field(page, "Interest rates").fill("-1,5");
  await field(page, "Dollar").fill("25");
  await expect(total(page)).toContainText(`+${percent(shocks[3].total_return)}`);
  await expect(preset(page, "Share crash")).toHaveAttribute("aria-pressed", "false");

  await field(page, "US shares").fill("-95");
  await expect(panel(page).getByRole("alert")).toHaveText("US shares: between -90 and 100 %.");
  await expect(total(page)).toHaveCount(0);

  await preset(page, "Dollar slump").click();
  await expect(panel(page).getByRole("alert")).toHaveCount(0);
  await expect(total(page)).toContainText(percent(shocks[2].total_return));
  await tile(page, /COVID/).click();
  await custom(page);
  await expect(field(page, "Dollar")).toHaveValue("-15"); // the crash survives a look at COVID

  await preset(page, "2008-sized").click();
  await expect(check(page)).toHaveCount(3);
  await expect(check(page).first()).toContainText(shown(0)); // what really happened
  await expect(check(page).first()).toContainText((await total(page).locator("td").nth(2).innerText()).trim()); // the model
  await page.screenshot({ path: testInfo.outputPath("shock-1600.png") });
  expect(calls).toBe(0);
});

test("a custom shock for a ticker outside the demo portfolio uses the engine", async ({ page }) => {
  const answered = page.waitForResponse(LINKS);
  await open(page, "/stress-test?ticker=IWDA.AS");
  await custom(page);
  expect((await answered).status()).toBe(200);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("MEASURED");
  await expect(check(page)).toHaveCount(3);
});

test("a holding without links is left out of the shock and says so", async ({ page }) => {
  const { sensitivities, ...older } = JSON.parse(nightly); // a snapshot from before v0.3.1
  await page.route(LINKS, (route) => {
    const holdings = sensitivities.holdings.filter((h: { ticker: string }) => h.ticker !== "SAP.DE");
    const issues = [{ ticker: "SAP.DE", severity: "error", message: "download failed (Timeout); left out of the shock" }];
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ...sensitivities, holdings, issues }) });
  });
  await open(page, "/stress-test", JSON.stringify(older));
  await custom(page);
  await expect(rows(page)).toHaveCount(11);
  await expect(panel(page).getByRole("status")).toContainText("12.0% of the portfolio");
  await expect(panel(page)).toContainText("download failed (Timeout)");
});

test("375px: the custom shock fits a phone without sideways scrolling or console errors", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await custom(page);
  await expect(total(page)).toContainText(percent(shocks[0].total_return));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expect(panel(page).getByRole("radio", { name: "TODAY'S HOLDINGS" })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("shock-375-top.png") });
  await rows(page).first().getByRole("button").scrollIntoViewIfNeeded(); // the ticker: scrolls down, never sideways
  await expect(rows(page).first().getByText("MEASURED")).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("shock-375.png") });
  expect(errors).toEqual([]);
});

test("STRS and older links lead to the page; a holding there tests just it", async ({ page }) => {
  await open(page);
  await page.goto("/terminal");
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("STRS SAP.DE");
  await bar.press("Enter");
  await expect(page).toHaveURL(/\/stress-test\?ticker=SAP\.DE$/);
  await page.goto("/?go=STRS");
  await expect(page).toHaveURL(/\/stress-test$/, { timeout: 30_000 });
  await rows(page).getByRole("button", { name: "NVDA" }).click();
  await expect(page).toHaveURL(/\/stress-test\?ticker=NVDA$/);
  await expect(rows(page)).toHaveCount(1);
  await page.goBack();
  await expect(rows(page)).toHaveCount(12);
});

test("a made-up ticker in the address shows the whole portfolio", async ({ page }) => {
  await open(page, "/stress-test?ticker=<b>x");
  await expect(rows(page)).toHaveCount(12);
});

test("2008 says that its world index leaves out dividends; the other crises do not need to", async ({ page }) => {
  await open(page);
  const note = panel(page).getByText("The world index used here leaves out dividends.");
  await panel(page).getByRole("button", { name: /2008/ }).click();
  await expect(note).toBeVisible();
  await panel(page).getByRole("button", { name: /COVID/ }).click();
  await expect(note).toHaveCount(0);
});
