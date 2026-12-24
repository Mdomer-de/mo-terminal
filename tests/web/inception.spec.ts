import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.3.5: the investment result starts on 3 January 2022, and the example shows what happened
// since its holdings were fixed.

const saved = JSON.parse(readFileSync(path.join(__dirname, "../../web/public/data/snapshot.fallback.json"), "utf8"));
/** A night when markets are closed, so the pages keep the saved prices. */
const NIGHT = new Date("2026-12-01T03:00:00Z");
/** A list for the engine: its benchmark is not among the saved prices. */
const OWN = { holdings: [{ ticker: "SAP.DE", weight: 0.5 }, { ticker: "AAPL", weight: 0.5 }], benchmark: "^GDAXI" };

/** The saved prices end on the launch day, so a day a month earlier stands in for it. */
const withDates = (dates: object) => ({ ...saved, kind: "nightly", dataset: { ...saved.dataset, holding_period: { ...saved.dataset.holding_period, ...dates } } });

async function serve(page: Page, dates: object = {}) {
  await page.clock.setFixedTime(NIGHT);
  const body = JSON.stringify(withDates(dates));
  await page.route("**/data/snapshot*.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body }));
}

const launch = (page: Page) => page.getByRole("region", { name: "Since launch" });
const sentence = "The holdings were chosen in November 2026, so results before launch include hindsight. Results after launch do not.";

test("every page starts the result on 3 January 2022", async ({ page }) => {
  await serve(page);
  await page.goto("/");
  await expect(page.locator("output")).toContainText("€1,000,000 invested on 3 January 2022 was worth", { timeout: 30_000 });
  await expect(page.locator(".hill svg")).toHaveAttribute("aria-label", /invested on 3 January 2022\. It fell 20 percent to its lowest point in September 2022/);
  await page.goto("/holdings");
  await expect(page.getByText("Growth since 3 January 2022, with dividends.")).toBeVisible({ timeout: 30_000 });
  await page.goto("/answers");
  await expect(page.getByText("Growth since 3 January 2022")).toBeVisible();
  await page.goto("/answers/growing");
  await expect(page.locator(".pane .means")).toContainText("invested on 3 January 2022 is worth now", { timeout: 30_000 });
  await page.goto("/portfolio");
  await expect(page.getByTestId("basis").first()).toHaveText(/^since 2022-01-03 · buy-and-hold/, { timeout: 45_000 });
  await page.goto("/what-if");
  await expect(page.getByRole("form", { name: "Savings plan" }).getByLabel("Start", { exact: true })).toHaveValue("2022-01-03", { timeout: 45_000 });
});

for (const address of ["/portfolio", "/answers/growing"]) {
  test(`${address} shows the result since launch, also behind the benchmark`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await serve(page, { launch: "2026-10-30" });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(address);
    await expect(launch(page)).toBeVisible({ timeout: 45_000 });
    await expect(launch(page).getByRole("heading")).toHaveText("Since launch, 30 October 2026");
    await expect(launch(page)).toContainText(/[-−]2\.2%/); // the engine's figure: tests/fixtures/crosscheck.json
    await expect(launch(page)).toContainText(/[-−]0\.8%/);
    await expect(launch(page)).toContainText(sentence);
    await expect(launch(page)).not.toContainText(/year|CAGR/i);
    await page.screenshot({ path: testInfo.outputPath("launch-1366.png") });
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test(`${address} has no result since launch before there is a later price, or for an own list`, async ({ page }) => {
    await serve(page); // ends on the launch day
    const ready = address === "/portfolio" ? page.getByTestId("basis").first() : page.locator(".pane .big");
    await page.goto(address);
    await expect(ready).toHaveText(/\S/, { timeout: 45_000 });
    await expect(launch(page)).toHaveCount(0);

    const { dataset } = withDates({ start: "2023-09-14", limited_by: ["AAPL"], launch: "2026-10-30" });
    await page.route("**/api/dataset", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...dataset, tickers: ["SAP.DE", "AAPL"], weights: { "SAP.DE": 0.5, AAPL: 0.5 } }) }));
    await page.evaluate((own) => window.sessionStorage.setItem("mo-terminal.portfolio.v1", JSON.stringify(own)), OWN);
    await page.reload();
    await expect(page.getByText("Starts on 14 September 2023 instead of 3 January 2022, because Apple has no earlier prices.")).toBeVisible({ timeout: 45_000 });
    await expect(launch(page)).toHaveCount(0);
  });
}
