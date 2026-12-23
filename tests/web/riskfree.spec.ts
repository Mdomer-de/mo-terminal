import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.2.6: Sharpe and Sortino use the average €STR over the lookback, or a manual rate.

const fallback = readFileSync(path.join(__dirname, "../../web/public/data/snapshot.fallback.json"), "utf8");
const STORAGE_KEY = "mo-terminal.portfolio.v1";

/** Open the terminal on the committed snapshot with the clock on a closed market (a Sunday). */
async function open(page: Page, url = "/terminal/panels", snapshot = fallback) {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
  await page.route("**/data/snapshot.json", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: snapshot.replace('"kind":"fallback"', '"kind":"nightly"') }),
  );
  await page.goto(url);
}

const sharpe = (page: Page) => page.getByTestId("panel-1").locator("div.bg-panel-2").filter({ hasText: /^Sharpe/ });

test("Sharpe uses the average €STR of the lookback and says so", async ({ page }) => {
  await open(page);
  await expect(sharpe(page)).toContainText("1.28", { timeout: 45_000 });
  await expect(sharpe(page)).toContainText("Sortino 1.85 · €STR 2.7%");
  await sharpe(page).getByText("Sharpe").hover();
  await expect(page.getByRole("tooltip")).toContainText("2.70% a year, the average €STR (euro overnight rate, ECB) from 2023-12-01 to 2026-11-30");
  await page.getByTestId("status-bar").getByRole("radio", { name: "1Y" }).click();
  await expect(sharpe(page)).toContainText("0.80");
  await expect(sharpe(page)).toContainText("€STR 2.1%");
});

test("a manual rate replaces €STR, and auto brings it back", async ({ page }) => {
  await open(page, "/portfolio#holdings");
  const source = page.getByRole("combobox", { name: /^Risk-free rate/ });
  await expect(source).toHaveValue("estr", { timeout: 45_000 });
  await source.selectOption("manual");
  const rate = page.getByLabel("Manual risk-free rate, % a year");
  await rate.fill("25");
  await page.getByRole("button", { name: "APPLY" }).click();
  await expect(page.getByText("The risk-free rate must be a percentage between -5 and 20.")).toBeVisible();
  await rate.fill("0");
  await page.getByRole("button", { name: "APPLY" }).click();
  await page.getByRole("link", { name: "DASHBOARD" }).click();
  await expect(sharpe(page)).toContainText("1.47"); // the v0.1 figure at 0%
  await expect(sharpe(page)).toContainText("rf 0.0%");

  await page.getByRole("link", { name: "PORTFOLIO" }).click();
  await source.selectOption("estr");
  await page.getByRole("button", { name: "APPLY" }).click();
  await page.getByRole("link", { name: "DASHBOARD" }).click();
  await expect(sharpe(page)).toContainText("1.28");
});

test("settings saved before v0.2.6 move from the old 0% default to €STR", async ({ page }) => {
  const { holdings, benchmark } = JSON.parse(fallback).demo;
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [STORAGE_KEY, JSON.stringify({ holdings, benchmark, lookbackYears: 3, notionalEur: 1e6, riskFreeAnnual: 0, betaMethod: "weekly" })],
  );
  await open(page);
  await expect(sharpe(page)).toContainText("€STR 2.7%", { timeout: 45_000 });
});

test("DATA shows the rate and its source; a snapshot without rates falls back to 0%", async ({ page }) => {
  await open(page);
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("DATA");
  await bar.press("Enter");
  await expect(page.getByTestId("risk-free")).toContainText("European Central Bank, EST.B.EU000A2X2A25.WT", { timeout: 45_000 });
  await expect(page.getByTestId("risk-free")).toContainText("3Y 2.70%");

  const old = JSON.parse(fallback);
  delete old.dataset.risk_free;
  await page.unrouteAll();
  await page.evaluate(() => window.localStorage.clear());
  await open(page, "/terminal/panels", JSON.stringify(old));
  await expect(sharpe(page)).toContainText("1.47", { timeout: 45_000 });
  await sharpe(page).getByText("Sharpe").hover();
  await expect(page.getByRole("tooltip")).toContainText("€STR is not available");
});
