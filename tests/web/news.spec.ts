import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// v0.5.0: what the portfolio did during six big news stories (NEWS opens the page). The browser
// calculates everything from the prices it already has; the references come from the engine.

const root = path.join(__dirname, "../..");
/** The committed snapshot served as a fresh nightly one, on a night when markets are closed. */
const NIGHT = new Date("2026-12-01T03:00:00Z");
const saved = JSON.parse(readFileSync(path.join(root, "web/public/data/snapshot.fallback.json"), "utf8"));
const nightly = JSON.stringify({ ...saved, kind: "nightly" });
interface Reference {
  story: string;
  weights: Record<string, number>;
  total_return: number;
}
const { news, dataset } = JSON.parse(readFileSync(path.join(root, "tests/fixtures/crosscheck.json"), "utf8")) as { news: Reference[]; dataset: { benchmark: string } };
const signed = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
const portfolio = news.filter((r) => !(dataset.benchmark in r.weights));
/** Per story: target weights, today's weights, world stocks. */
const result = (story: string) => {
  const [target, today] = portfolio.filter((r) => r.story === story);
  return { target: signed(target.total_return), today: signed(today.total_return), world: signed(news.find((r) => r.story === story && dataset.benchmark in r.weights)!.total_return) };
};

async function open(page: Page, address = "/news", holdings?: { ticker: string; weight: number }[]) {
  await page.clock.setFixedTime(NIGHT);
  await page.route("**/data/snapshot*.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: nightly }));
  if (holdings) await page.addInitScript((own) => window.sessionStorage.setItem("mo-terminal.portfolio.v1", own), JSON.stringify({ holdings }));
  await page.goto(address);
  await expect(stories(page)).toHaveCount(6, { timeout: 45_000 });
}

const main = (page: Page) => page.getByRole("main");
const stories = (page: Page) => main(page).getByRole("group", { name: "Story" }).getByRole("button");
const figures = (page: Page) => main(page).locator('[aria-label="Key figures"]');
const watch = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

test("six stories, newest first, with the engine's results and without the engine", async ({ page }, testInfo) => {
  const errors = watch(page);
  const calls: string[] = [];
  page.on("request", (r) => r.url().includes("/api/") && calls.push(r.url()));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  for (const [i, id] of ["nvidia-2026", "iran-2026", "tariffs-2025", "germany-2025", "deepseek-2025", "august-2024"].entries()) {
    await expect(stories(page).nth(i)).toContainText(result(id).target);
    await expect(stories(page).nth(i)).toContainText(`world stocks ${result(id).world}`);
  }
  await expect(stories(page).first()).toHaveAttribute("aria-pressed", "true");
  await expect(figures(page)).toContainText("9 November 2026");
  await expect(figures(page)).toContainText("Not yet");
  const dates = main(page).getByRole("list", { name: "Key dates" }).getByRole("listitem");
  await expect(dates).toHaveCount(4);
  await expect(dates.first()).toContainText("A Sunday, so marked on 9 November 2026.");
  await expect(main(page).getByRole("list", { name: "Sources" }).getByRole("link")).toHaveCount(4);
  await expect(main(page)).toContainText("Other news happened in the same weeks");
  await page.screenshot({ path: testInfo.outputPath("news-1600.png") });
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
});

test("a one-day story shows one figure, a gain is ranked by the biggest gain", async ({ page }) => {
  await open(page);
  await stories(page).nth(3).click();
  await expect(figures(page)).toContainText("That day");
  await expect(figures(page)).not.toContainText("Full period");
  await expect(figures(page)).not.toContainText("Back above the start");
  await expect(figures(page)).toContainText("7 March 2025");
  await expect(figures(page)).toContainText("2 trading days later");
  await expect(main(page).getByRole("heading", { name: "Who gained the most" })).toBeVisible();
  await expect(main(page).locator('[aria-label="Gain by holding"]').getByRole("listitem").first()).toContainText("Siemens");

  await stories(page).nth(1).click();
  await expect(figures(page)).toContainText("Full period");
  await expect(figures(page)).toContainText("Lowest in the period");
  await expect(figures(page)).toContainText("17 April 2026");
  await expect(main(page)).toContainText("The conflict is still going on.");
});

test("today's weights, one security by code, and a security picked from the list", async ({ page }) => {
  await open(page);
  await main(page).getByRole("radio", { name: "TODAY'S HOLDINGS" }).click();
  await expect(stories(page).first()).toContainText(result("nvidia-2026").today);
  await main(page).getByRole("combobox", { name: "What to look at" }).selectOption({ label: "SAP" });
  await expect(page).toHaveURL(/\/news\?ticker=SAP\.DE$/);
  await expect(main(page).getByRole("radiogroup", { name: "Weights" })).toHaveCount(0);
  await expect(main(page).locator('[aria-label="Loss by holding"]').getByRole("listitem")).toHaveCount(1);
  await page.goto("/terminal");
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("NEWS NVDA");
  await bar.press("Enter");
  await expect(page).toHaveURL(/\/news\?ticker=NVDA$/);
  await expect(stories(page).first()).toContainText("-31.2%");
});

test("own holdings: a young one is left out of the older stories, and the page says so", async ({ page }) => {
  await page.route("**/api/dataset", (route) => {
    const asked = (route.request().postDataJSON().holdings as { ticker: string }[]).map((h) => h.ticker);
    const ds = structuredClone(saved.dataset);
    if (asked.includes("NEW.DE")) {
      const from = ds.dates.findIndex((d: string) => d >= "2026-01-02");
      ds.prices["NEW.DE"] = ds.prices["ALV.DE"];
      for (const t of Object.keys(ds.prices)) ds.prices[t] = ds.prices[t].slice(from);
      ds.dates = ds.dates.slice(from);
      ds.tickers = ["SAP.DE", "NEW.DE"];
      ds.holding_period = { ...ds.holding_period, limited_by: ["NEW.DE"] };
    } else ds.tickers = ["SAP.DE"];
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(ds) });
  });
  await open(page, "/news", [
    { ticker: "SAP.DE", weight: 0.75 },
    { ticker: "NEW.DE", weight: 0.25 },
  ]);
  const holdings = main(page).locator('[aria-label="Loss by holding"]').getByRole("listitem");
  await expect(holdings).toHaveCount(2);
  await stories(page).nth(2).click(); // the tariffs of April 2025, before NEW.DE existed
  await expect(holdings).toHaveCount(1);
  await expect(main(page).getByRole("status").filter({ hasText: "25.0% of the portfolio" })).toBeVisible();
});

test("375px: the page fits a phone without sideways scrolling or console errors", async ({ page }, testInfo) => {
  const errors = watch(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  for (const i of [0, 3]) {
    await stories(page).nth(i).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
  const row = page.getByRole("navigation").first();
  expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth), "all seven pages fit in the top row").toBeLessThanOrEqual(0);
  await main(page).getByRole("list", { name: "Sources" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("news-375.png") });
  expect(errors).toEqual([]);
});
