import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

// v0.4.4: changes last while the browser tab is open; every new visit starts with the example.

const fallback = readFileSync(path.join(__dirname, "../../web/public/data/snapshot.fallback.json"), "utf8");

async function visit(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z")); // a Sunday: markets closed
  await page.route("**/data/snapshot.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: fallback.replace('"kind":"fallback"', '"kind":"nightly"') }));
  return page;
}

const amount = (page: Page) => page.getByRole("textbox", { name: "Invested at inception (EUR)" });
const secondPanel = (page: Page) => page.getByTestId("panel-1").locator("header");

test("changes survive a refresh and other pages, and are gone in a new tab", async ({ context }) => {
  test.slow(); // eight page loads in a row
  const page = await visit(context);
  await page.goto("/portfolio");
  await expect(amount(page)).toHaveValue(/1.?000.?000/, { timeout: 45_000 });
  await amount(page).fill("5000");
  await page.getByRole("button", { name: "APPLY" }).click();
  await page.goto("/terminal?go=DD");
  await expect(secondPanel(page)).toContainText("DD");

  await page.reload();
  await expect(secondPanel(page)).toContainText("DD");
  await page.goto("/answers/growing"); // the website shows the same portfolio
  await expect(page.locator(".pane")).toContainText("€5,000", { timeout: 30_000 });
  await page.goto("/portfolio");
  await expect(amount(page)).toHaveValue(/5.?000/);
  await page.close();

  const next = await visit(context);
  await next.goto("/portfolio");
  await expect(amount(next)).toHaveValue(/1.?000.?000/, { timeout: 45_000 });
  await next.goto("/terminal");
  await expect(secondPanel(next)).toContainText("RISK");
});

test("what an older version saved for good is deleted, and the visit starts with the example", async ({ context }) => {
  const page = await visit(context);
  await page.goto("/");
  await page.evaluate(() => {
    window.localStorage.setItem("mo-terminal.portfolio.v1", JSON.stringify({ holdings: [{ ticker: "SAP.DE", weight: 1 }], investedEur: 5000 }));
    window.localStorage.setItem("mo-terminal.layout.v1", "{}");
  });
  await page.goto("/portfolio");
  await expect(amount(page)).toHaveValue(/1.?000.?000/, { timeout: 45_000 });
  expect(await page.evaluate(() => window.localStorage.length)).toBe(0);
});
