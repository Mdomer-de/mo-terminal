import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Design pass (v0.2.4): the terminal fits every screen size, shows its boot line only until
// the snapshot is ready, respects reduced motion, and logs no console errors.

const fallback = readFileSync(path.join(__dirname, "../../web/public/data/snapshot.fallback.json"), "utf8");

/** Serve the committed snapshot as the nightly one (locally there is no nightly file). */
async function serveSnapshot(page: Page, delayMs = 0) {
  await page.route("**/data/snapshot.json", async (route) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    await route.fulfill({ status: 200, contentType: "application/json", body: fallback });
  });
}

async function openFresh(page: Page) {
  await page.goto("/terminal/panels");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
}

const SIZES = [
  { name: "phone", width: 375, height: 812, panels: 1 },
  { name: "tablet", width: 768, height: 1024, panels: 2 },
  { name: "laptop", width: 1280, height: 800, panels: 4 },
  { name: "desktop", width: 1920, height: 1080, panels: 4 },
];

for (const size of SIZES) {
  test(`${size.width}px (${size.name}): ${size.panels} panel${size.panels > 1 ? "s" : ""}, no sideways scroll, no console errors`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.emulateMedia({ reducedMotion: "reduce" }); // steady screenshots: no value flash
    await serveSnapshot(page);
    await openFresh(page);

    const panels = page.locator("[data-testid^=panel-]");
    await expect(panels.first()).toContainText(/VaR|Correlation|Risk/i, { timeout: 30_000 });
    await expect(panels).toHaveCount(size.panels);
    await expect(page.getByRole("navigation", { name: "Functions" })).toBeVisible();
    await expect(page.getByText("Not investment advice")).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    await page.screenshot({ path: testInfo.outputPath(`terminal-${size.width}.png`) });
    expect(errors).toEqual([]);
  });
}

test("the boot line shows until the snapshot arrives, then gives way to the panels", async ({ page }) => {
  await serveSnapshot(page, 1500);
  await openFresh(page);
  const boot = page.getByText("loading the latest market snapshot");
  await expect(boot).toBeVisible();
  await expect(page.getByTestId("panel-1")).toBeVisible({ timeout: 30_000 });
  await expect(boot).toHaveCount(0);
});

test("reduced motion switches the flash and cursor animations off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await serveSnapshot(page);
  await openFresh(page);
  const names = await page.evaluate(() =>
    ["value-flash", "value-flash-2", "cursor-blink", "skeleton"].map((cls) => {
      const el = document.createElement("div");
      el.className = cls;
      document.body.appendChild(el);
      const name = getComputedStyle(el).animationName;
      el.remove();
      return name;
    }),
  );
  expect(names).toEqual(["none", "none", "none", "none"]);
});

test("amber marks only the active panel, the selected chips and the figure they select", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await serveSnapshot(page);
  await openFresh(page);
  await expect(page.getByTestId("panel-2")).toContainText("VaR", { timeout: 30_000 });
  // Section titles and table figures are ink, not amber. Colours fade over 150ms, so poll.
  const amberText = () =>
    page.evaluate(() => {
      const amber = "rgb(255, 176, 0)";
      return [...document.querySelectorAll("main *")]
        .filter((el) => el.children.length === 0 && el.textContent?.trim() && getComputedStyle(el).color === amber)
        .map((el) =>
          el.closest("[role=radiogroup]") ? "chip" : el.closest("header") ? "panel-code" : el.closest("[data-selected]") ? "selected-kpi" : `other:${el.textContent}`,
        )
        .sort();
    });
  await expect.poll(amberText, { timeout: 10_000 }).toEqual(expect.arrayContaining(["chip", "panel-code"]));
  expect((await amberText()).filter((k) => k.startsWith("other:"))).toEqual([]);
});
