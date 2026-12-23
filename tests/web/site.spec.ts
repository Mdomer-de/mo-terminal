import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.3.2: the website around the terminal, and the terminal at its own address.

const fallback = readFileSync(path.join(__dirname, "../../web/public/data/snapshot.fallback.json"), "utf8");

/** Serve the committed snapshot as the nightly one (locally there is no nightly file). */
async function serveSnapshot(page: Page) {
  await page.route("**/data/snapshot.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: fallback }));
}

test.beforeEach(({ page }) => serveSnapshot(page));

test.describe("the terminal at its own address", () => {
  const firstPanel = (page: Page) => page.getByTestId("panel-1").locator("header");

  test("an old link opens the same view", async ({ page }) => {
    await page.goto("/?go=VAR%20SAP.DE");
    await expect(page).toHaveURL(/\/terminal\/panels$/, { timeout: 30_000 });
    await expect(firstPanel(page)).toContainText("VAR");
    await expect(firstPanel(page)).toContainText("SAP.DE");
  });

  test("an old link with an unknown command still opens the terminal", async ({ page }) => {
    await page.goto("/?go=NONSENSE");
    await expect(page).toHaveURL(/\/terminal\/panels$/, { timeout: 30_000 });
    await expect(page.getByTestId("panel-1")).toBeVisible();
  });

  test("the short address leads to the terminal", async ({ page }) => {
    await page.goto("/terminal");
    await expect(page).toHaveURL(/\/terminal\/panels$/);
  });

  for (const address of ["/terminal/panels", "/portfolio"])
    test(`${address} has a way back to the website`, async ({ page }) => {
      await page.goto(address);
      await expect(page.getByRole("link", { name: "HOME", exact: true })).toHaveAttribute("href", "/");
    });
});
