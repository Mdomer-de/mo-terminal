import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.3.0: STRS replays past crises. The demo portfolio comes from the snapshot, other
// portfolios and tickers from the engine; weights are applied in the browser.

const root = path.join(__dirname, "../..");
/** The committed snapshot served as a fresh nightly one, on a night when markets are closed. */
const NIGHT = new Date("2026-12-01T03:00:00Z");
const nightly = JSON.stringify({ ...JSON.parse(readFileSync(path.join(root, "web/public/data/snapshot.fallback.json"), "utf8")), kind: "nightly" });
/** Engine results on the same prices: target weights first, then today's weights. */
const { outcomes } = JSON.parse(readFileSync(path.join(root, "tests/fixtures/crosscheck.json"), "utf8")).stress as {
  outcomes: { crisis: string; total_return: number }[];
};
const shown = (i: number) => `${(outcomes[i].total_return * 100).toFixed(1)}%`;
const REPLAYS = "**/api/stress/replays";

async function open(page: Page, snapshot = nightly) {
  await page.clock.setFixedTime(NIGHT);
  await page.route("**/data/snapshot*.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: snapshot }));
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.getByTestId("panel-1")).toContainText("VaR", { timeout: 45_000 });
}

async function run(page: Page, command: string) {
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill(command);
  await bar.press("Enter");
}

const panel = (page: Page) => page.getByTestId("panel-1");
const tile = (page: Page, name: RegExp) => panel(page).getByRole("group", { name: "Crisis" }).getByRole("button", { name });
const rows = (page: Page) => panel(page).getByRole("table", { name: "Result per holding" }).locator("tbody tr");

test("the demo portfolio replays three crises without the engine", async ({ page }, testInfo) => {
  let calls = 0;
  await page.route(REPLAYS, (route) => {
    calls += 1;
    return route.abort();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await run(page, "STRS");
  await expect(tile(page, /2008/)).toContainText("-44.3%");
  await expect(tile(page, /COVID/)).toContainText("-31.4%");
  await expect(tile(page, /2022/)).toContainText("-19.3%");
  await expect(tile(page, /2008/)).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page)).toHaveCount(12);
  await expect(rows(page).filter({ hasText: "ESTIMATED" })).toHaveCount(1); // the DAX fund
  await tile(page, /COVID/).click();
  await expect(panel(page)).toContainText("2020-03-18"); // the portfolio's own worst point
  await expect(rows(page).filter({ hasText: "ESTIMATED" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("stress-quarter.png") });
  await page.keyboard.press("Alt+Enter");
  await page.screenshot({ path: testInfo.outputPath("stress-1600.png") });
  expect(calls).toBe(0);
});

test("the weights switch recomputes with today's drifted holdings", async ({ page }) => {
  await open(page);
  await run(page, "STRS");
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
  await run(page, "STRS SAP.DE");
  await expect(tile(page, /2008/)).toContainText("-34.9%");
  await expect(rows(page)).toHaveCount(1);
  await expect(panel(page).getByRole("radiogroup", { name: "Weights" })).toHaveCount(0);
  const answered = page.waitForResponse(REPLAYS);
  await run(page, "STRS IWDA.AS");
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
  await open(page, JSON.stringify(older));
  await run(page, "STRS");
  await expect(rows(page)).toHaveCount(11);
  await expect(panel(page).getByRole("status")).toContainText("is left out");
  await expect(panel(page)).toContainText("download failed (Timeout)");
});

test("an unreachable engine gives a clear message and recovers by itself", async ({ page }) => {
  await open(page);
  await page.route(REPLAYS, (route) => route.abort());
  await run(page, "STRS IWDA.AS");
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
  await run(page, "STRS");
  await expect(tile(page, /2008/)).toContainText("-44.3%");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(rows(page).getByText("ESTIMATED")).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("stress-375.png") });
  expect(errors).toEqual([]);
});
