import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.2.7: a price change that covers several trading days, or none, is not shown as one day.

const fallback = readFileSync(path.join(__dirname, "../../web/public/data/snapshot.fallback.json"), "utf8");

/** Open a page on the committed snapshot (closed market), with the last moves replaced. */
async function open(page: Page, url: string, moves: Record<string, { price_date: string; sessions: number }> | null) {
  const snapshot = JSON.parse(fallback);
  snapshot.kind = "nightly";
  if (moves) Object.assign(snapshot.dataset.last_moves, moves);
  else delete snapshot.dataset.last_moves; // a snapshot from before v0.2.7
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
  await page.route("**/data/snapshot.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(snapshot) }));
  await page.goto(url);
}

const GAPS = {
  "EXS1.DE": { price_date: "2026-11-30", sessions: 4 },
  AAPL: { price_date: "2026-11-27", sessions: 0 },
  SPY: { price_date: "2026-11-27", sessions: 0 },
};
const row = (page: Page, ticker: string) => page.locator("table.dtable tbody tr").filter({ hasText: ticker }).first();

test("Portfolio: the gap is labelled per holding and explained above the table", async ({ page }) => {
  await open(page, "/portfolio", GAPS);
  await expect(page.getByRole("note")).toHaveText(
    "Today is not a clean one-day change: EXS1.DE (change covers 4 trading days); AAPL, SPY (no price since 2026-11-27).",
    { timeout: 45_000 },
  );
  await expect(row(page, "EXS1.DE").locator("td").last()).toHaveText(/^[+-]\d+\.\d+% 4D$/);
  await expect(row(page, "AAPL").locator("td").last()).toHaveText("—");
  await expect(row(page, "SAP.DE").locator("td").last()).toHaveText(/^[+-]\d+\.\d+%$/);
  await row(page, "EXS1.DE").locator("td").last().getByText("4D").hover();
  await expect(page.getByRole("tooltip")).toHaveText("Covers 4 trading days: the data source had no prices in between.");
});

test("Terminal: RISK marks the move and DATA lists missing prices as warnings", async ({ page }) => {
  await open(page, "/terminal/panels", GAPS);
  const panel = page.getByTestId("panel-1");
  await expect(row(page, "EXS1.DE")).toContainText("4D", { timeout: 45_000 });
  await page.getByRole("combobox", { name: "Command" }).fill("DATA");
  await page.getByRole("combobox", { name: "Command" }).press("Enter");
  await expect(panel).toContainText("no price on 1 trading day (2025-10-24)");
  await expect(panel).toContainText("days bridged while its market was closed");
  await expect(panel.locator("tbody tr").filter({ hasText: "AAPL" })).toContainText("—");
});

test("normal days and older snapshots look as before", async ({ page }) => {
  await open(page, "/portfolio", null);
  await expect(row(page, "EXS1.DE").locator("td").last()).toHaveText(/^[+-]\d+\.\d+%$/, { timeout: 45_000 });
  await expect(page.getByRole("note")).toHaveCount(0);
});
