import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Market-clock hosting: outside market hours the terminal runs on the nightly snapshot alone;
// while a market is open it shows the snapshot first, then switches to live data.

const fallback = JSON.parse(
  readFileSync(path.join(__dirname, "../../web/public/data/snapshot.fallback.json"), "utf8"),
) as { dataset: { end: string } };
// Serve the fallback as a fresh nightly snapshot (its last price date is 2026-11-30).
const nightly = JSON.stringify({ ...fallback, kind: "nightly" });

async function openAt(page: Page, isoTime: string, apiCalls: string[]) {
  await page.clock.install({ time: new Date(isoTime) });
  await page.route("**/data/snapshot.json", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: nightly }),
  );
  page.on("request", (r) => {
    if (r.url().includes("/api/")) apiCalls.push(new URL(r.url()).pathname);
  });
  await page.goto("/terminal/panels");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
}

test("outside market hours the terminal opens from the snapshot without waking the engine", async ({ page }) => {
  const apiCalls: string[] = [];
  await openAt(page, "2026-12-01T21:30:00Z", apiCalls); // Tuesday, 22:30 Berlin, 16:30 New York
  const footer = page.getByTestId("status-bar");
  await expect(page.getByTestId("panel-2")).toContainText(/Monte Carlo \(t, 5 df\)99%\d/, { timeout: 30_000 });
  await expect(footer).toContainText("markets closed");
  await expect(footer).toContainText("XETRA CLOSED");
  await expect(footer).toContainText("STANDBY");
  expect(apiCalls).toEqual([]);
});

test("exchange holidays from the snapshot keep the market closed", async ({ page }) => {
  const apiCalls: string[] = [];
  await openAt(page, "2026-12-25T15:00:00Z", apiCalls); // Christmas Day, a weekday
  await expect(page.getByTestId("status-bar")).toContainText("XETRA HOLIDAY", { timeout: 30_000 });
  await expect(page.getByTestId("status-bar")).toContainText("NYSE HOLIDAY");
});

test("while a market is open, the snapshot shows first and live data follows", async ({ page }) => {
  const apiCalls: string[] = [];
  await openAt(page, "2026-12-01T15:00:00Z", apiCalls); // both XETRA and NYSE in session
  const footer = page.getByTestId("status-bar");
  await expect(footer).toContainText("XETRA OPEN", { timeout: 30_000 });
  await expect(footer).toContainText("ONLINE", { timeout: 45_000 });
  expect(apiCalls).toContain("/api/dataset");
});
