import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.2.5: the Portfolio page — buy-and-hold positions, allocation filter, sortable holdings,
// links back to the terminal, and the what-if simulator on the engine.

const fallback = readFileSync(path.join(__dirname, "../../web/public/data/snapshot.fallback.json"), "utf8");

/** Serve the committed snapshot as the nightly one (locally there is no nightly file). */
async function serveSnapshot(page: Page) {
  await page.route("**/data/snapshot.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: fallback }));
}

async function openPortfolio(page: Page) {
  await serveSnapshot(page);
  await page.goto("/portfolio");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.getByRole("region", { name: "Holdings" })).toBeVisible({ timeout: 45_000 });
}

const rows = (page: Page) => page.getByRole("region", { name: "Holdings" }).locator("tbody tr");

test("positions since inception with a buy-and-hold basis", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // steady screenshot: no value flash
  await openPortfolio(page);
  await expect(page.getByRole("link", { name: "PORTFOLIO" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("basis").first()).toHaveText(/^since \d{4}-\d{2}-\d{2} · buy-and-hold · €1\.00M invested/);
  await expect(rows(page)).toHaveCount(12);
  // Drifted weights add up to 100%, target weights too.
  const total = page.getByRole("region", { name: "Holdings" }).locator("tfoot tr");
  await expect(total).toContainText("100.0%");
  await expect(page.getByText("Not investment advice")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("portfolio-1600.png") });
});

test("allocation filters the table and the chip clears it", async ({ page }) => {
  await openPortfolio(page);
  const allocation = page.getByRole("region", { name: "Allocation" });
  await allocation.getByRole("radio", { name: "CCY" }).click();
  await allocation.getByRole("button", { name: /^USD/ }).click();
  await expect(rows(page)).toHaveCount(6); // AAPL, MSFT, NVDA, JPM, SPY, AGG
  for (const t of ["AAPL", "MSFT", "NVDA", "JPM", "SPY", "AGG"]) await expect(rows(page).filter({ hasText: t })).toHaveCount(1);
  await page.getByRole("button", { name: "Currency: USD ×" }).click();
  await expect(rows(page)).toHaveCount(12);
});

test("holdings sort by any column", async ({ page }) => {
  await openPortfolio(page);
  const holdings = page.getByRole("region", { name: "Holdings" });
  const ticker = holdings.getByRole("columnheader", { name: /Ticker/ });
  await ticker.getByRole("button").click();
  await expect(ticker).toHaveAttribute("aria-sort", "ascending");
  await expect(rows(page).first()).toContainText("AAPL");
  await ticker.getByRole("button").click();
  await expect(ticker).toHaveAttribute("aria-sort", "descending");
  await expect(rows(page).first()).toContainText("SPY");
});

test("a holding opens its market data in the terminal; PORT and PF come back", async ({ page }) => {
  await openPortfolio(page);
  await rows(page).filter({ hasText: "SIE.DE" }).locator("td").nth(6).click();
  await expect(page).toHaveURL(/\/terminal\/panels$/);
  await expect(page.locator("[data-testid^=panel-]").locator("header").filter({ hasText: "SIE.DE" })).toContainText("DATA", { timeout: 30_000 });

  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("PORT");
  await bar.press("Enter");
  await expect(page).toHaveURL(/\/portfolio$/);
  await page.getByRole("link", { name: "DASHBOARD" }).click();
  await expect(page).toHaveURL(/\/terminal\/panels$/);
  // The address changes before the terminal listens for keys; a drawn chart means it is ready.
  await expect(page.locator("[data-testid^=panel-] canvas").first()).toBeVisible();
  await page.keyboard.press("F7");
  await expect(page).toHaveURL(/\/portfolio$/);
  await page.getByRole("link", { name: "DASHBOARD" }).click();
  await bar.fill("PF");
  await bar.press("Enter");
  await expect(page).toHaveURL(/\/portfolio#holdings$/);
  await expect(page.getByText("Edit holdings", { exact: true })).toBeVisible();
});

test("what-if: invalid plans are explained before any request", async ({ page }) => {
  await openPortfolio(page);
  const form = page.getByRole("form", { name: "Savings plan" });
  await form.getByLabel("Lump sum at start (€)").fill("0");
  await form.getByLabel("Every month (€)").fill("0");
  await form.getByRole("button", { name: "Run simulation" }).click();
  await expect(form.getByRole("alert")).toHaveText("Enter a lump sum, a monthly amount, or both.");
  await form.getByLabel("Every month (€)").fill("-50");
  await form.getByRole("button", { name: "Run simulation" }).click();
  await expect(form.getByRole("alert")).toContainText("monthly amount must be zero or a positive");
});

test("what-if: a savings plan runs on the engine against the benchmark", async ({ page }) => {
  await openPortfolio(page);
  const form = page.getByRole("form", { name: "Savings plan" });
  await form.getByLabel("Lump sum at start (€)").fill("10000");
  await form.getByLabel("Every month (€)").fill("500");
  await form.getByRole("button", { name: "Run simulation" }).click();
  const result = page.getByTestId("whatif-result");
  await expect(result).toBeVisible({ timeout: 45_000 });
  await expect(result).toContainText("XIRR p.a.");
  await expect(result).toContainText("IWDA.AS same plan");
  await expect(result.getByTestId("basis")).toContainText("€10,000 at start + €500 ×");
  await expect(result).toContainText("Profit by holding");
});

test("375px: the page fits a phone without sideways scrolling or console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await openPortfolio(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
