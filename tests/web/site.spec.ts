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

const PAGES = [
  { address: "/", heading: "See a portfolio the way its manager does", next: "/holdings" },
  { address: "/holdings", heading: "One portfolio, twelve holdings", next: "/why" },
  { address: "/why", heading: "Why I built this", next: "/next" },
  { address: "/next", heading: "What it will answer next", next: "/terminal/panels" },
];

test.describe("every website page", () => {
  for (const { address, heading, next } of PAGES) {
    test(`${address}: one heading, the footer, the menu and the way on`, async ({ page }) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await expect(page).toHaveTitle(/M-O Terminal/);
      await expect(page.getByText("Educational tool. Not investment advice.")).toBeVisible();
      await expect(page.getByText("Prices as of 30 November 2026.")).toBeVisible();
      await expect(page.getByRole("contentinfo").getByRole("link", { name: /^Next: / })).toHaveAttribute("href", next);
      await expect(page.locator("header [aria-current=page]")).toHaveCount(1);
      // One screen, or a short scroll (at most 20% more).
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(922);
      expect(errors).toEqual([]);
    });

    test(`${address}: fits a phone`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(address);
      await expect(page.getByText("Prices as of 30 November 2026.")).toBeAttached();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test("each page has its own title, and every menu link opens its page", async ({ page }) => {
    await page.goto("/");
    const titles = new Set([await page.title()]);
    const menu = page.getByRole("navigation", { name: "Main" });
    for (const { address, heading } of PAGES.slice(1)) {
      await menu.locator(`a[href="${address}"]`).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await expect(menu.locator(`a[href="${address}"]`)).toHaveAttribute("aria-current", "page");
      await expect.poll(() => page.title()).not.toBe([...titles].at(-1));
      titles.add(await page.title());
    }
    expect(titles.size).toBe(PAGES.length);
    await menu.getByRole("link", { name: "Open the terminal" }).click();
    await expect(page).toHaveURL(/\/terminal\/panels$/);
    await expect(page.getByTestId("panel-1")).toBeVisible({ timeout: 30_000 });
    // The previous page stays in the document, hidden: the colours must follow the visible one.
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(10, 12, 15)");
    await page.getByRole("link", { name: "HOME", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(PAGES[0].heading);
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  });

  test("the phone menu closes with Escape and after choosing a page", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const button = page.getByRole("button", { name: "Menu" });
    const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Why it exists" });
    await expect(link).toBeHidden();
    await button.click();
    await expect(link).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(link).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await link.click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Why I built this");
    await expect(link).toBeHidden();
  });
});

test.describe("the words", () => {
  test("Mo's story, with product names only there", async ({ request }) => {
    const story = await (await request.get("/why")).text();
    for (const text of [
      "I wanted to practise with the tools professionals use. Then I found out what terminals like Bloomberg or Aladdin cost. They are made for big firms, and far too expensive for someone who just wants to learn. So I thought: let’s just build one.",
      "I researched how they do it: the core ideas behind a terminal and the finance methods inside it. Then I decided to build mine with Claude Code.",
      "It was also a challenge to myself. I wanted to learn what a good portfolio looks like, and to see how good a terminal I could build.",
    ])
      expect(story).toContain(text);
    for (const { address } of PAGES) {
      const html = await (await request.get(address)).text();
      if (address !== "/why") expect(html).not.toMatch(/Bloomberg|Aladdin/);
      expect(html).not.toMatch(/\b(Pro|Simple|upgrade)\b/);
    }
  });

  test("what comes next, in roadmap order", async ({ page }) => {
    await page.goto("/next");
    await expect(page.locator("main li")).toContainText([
      "What does each number mean?",
      "What is really driving the returns?",
      "Is there a better mix?",
      "Would my strategy have worked?",
      "Can I take the results with me?",
      "What does today’s news mean for it?",
    ]);
  });
});

test.describe("the example portfolio on the website", () => {
  const sentence = (page: Page) => page.locator("main output");

  /** The value of the Portfolio page's KPI strip and its drifted weights are the reference. */
  test("Home shows the Portfolio page's value, and the slider moves through time", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("An analysis of one example portfolio: nine companies and three funds.")).toBeVisible();
    await expect(sentence(page)).toHaveText(/^€1,000,000 invested on 30 November 2021 was worth €[\d,]+ on 30 November 2026\.$/);
    const value = Number((await sentence(page).innerText()).match(/worth €([\d,]+)/)?.[1].replaceAll(",", ""));
    await page.getByRole("slider").focus();
    await page.keyboard.press("Home");
    await expect(sentence(page)).toHaveText("€1,000,000 is invested on 30 November 2021. Drag to see what happens.");
    await page.goto("/portfolio");
    await expect(page.getByText(`€${(value / 1e6).toFixed(2)}M`, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  });

  test("What's inside shows twelve holdings in three groups", async ({ page }) => {
    await page.goto("/holdings");
    await expect(page.locator("main h2")).toHaveText([/^German companies, \d+%$/, /^US companies, \d+%$/, /^Funds, \d+%$/]);
    await expect(page.locator("main li")).toHaveCount(12);
    await expect(page.getByText("Growth since 30 November 2021, with dividends. Nothing was bought or sold since then.")).toBeVisible();
    await expect(page.locator("main li").filter({ hasText: "NVIDIA" })).toHaveText(/^NVIDIA\d+%Technology\. €100 became €\d+$/);
  });

  test("a visitor's own list does not change the website", async ({ page }) => {
    await page.goto("/");
    await expect(sentence(page)).toContainText("was worth");
    const before = await sentence(page).innerText();
    await page.evaluate(() =>
      window.localStorage.setItem("mo-terminal.portfolio.v1", JSON.stringify({ holdings: [{ ticker: "SAP.DE", weight: 0.5 }, { ticker: "AAPL", weight: 0.5 }], investedEur: 5000 })),
    );
    await page.reload();
    await expect(sentence(page)).toHaveText(before);
    await page.goto("/holdings");
    await expect(page.locator("main li")).toHaveCount(12);
  });

  for (const address of ["/", "/holdings"])
    test(`${address} says so when the numbers cannot be loaded, and recovers`, async ({ page }) => {
      await page.route("**/data/*.json", (route) => route.abort());
      await page.goto(address);
      await expect(page.getByText("Today’s numbers could not be loaded.")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Prices as of")).toHaveCount(0);
      await page.unroute("**/data/*.json");
      await serveSnapshot(page);
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByText("Prices as of 30 November 2026.")).toBeVisible();
      await expect(page.getByText("Today’s numbers could not be loaded.")).toHaveCount(0);
    });
});
