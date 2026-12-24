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
  await page.goto("/terminal");
  await page.evaluate(() => window.sessionStorage.clear());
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

// The engine sleeps and never answers: whatever the saved prices cover must still be on screen.
const EXAMPLE = (fallback as unknown as { demo: { holdings: { ticker: string; weight: number }[] } }).demo.holdings;

for (const [name, holdings, go] of [
  ["the example", EXAMPLE, "RISK"],
  ["the example with other weights", EXAMPLE.map((h, i) => ({ ...h, weight: h.weight + ([0.02, -0.02][i] ?? 0) })), "RISK"],
  ["the example without one holding", EXAMPLE.slice(1), "RISK"],
  ["one holding of it", EXAMPLE, "RISK SAP.DE"],
] as const) {
  test(`while the engine sleeps, ${name} opens from the saved prices`, async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-01T15:00:00Z") }); // both markets open
    await page.route("**/data/snapshot.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: nightly }));
    await page.route("**/api/**", () => {}); // no answer, ever
    await page.addInitScript((saved) => window.sessionStorage.setItem("mo-terminal.portfolio.v1", saved), JSON.stringify({ holdings }));
    await page.goto(`/terminal?go=${encodeURIComponent(go)}`);
    const panel = page.getByTestId("panel-1");
    await expect(panel).toContainText(/Volatility\s*\d+\.\d%/, { timeout: 15_000 });
    await expect(page.getByLabel("Loading", { exact: true })).toHaveCount(0); // no empty panel
    await page.clock.runFor(5_000);
    await expect(page.getByTestId("status-bar")).toContainText("UPDATING IN BACKGROUND");
    await expect(page.getByTestId("status-bar")).not.toContainText("WAKING");
  });
}

test("outside market hours, a holding alone needs the engine for Monte Carlo only", async ({ page }) => {
  const apiCalls: string[] = [];
  await openAt(page, "2026-12-01T21:30:00Z", apiCalls);
  await page.goto("/terminal?go=VAR%20SAP.DE");
  await expect(page.getByTestId("panel-1")).toContainText(/Monte Carlo \(t, 5 df\)95%\d/, { timeout: 45_000 });
  expect(new Set(apiCalls)).toEqual(new Set(["/api/mc"]));
});
