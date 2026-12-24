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
    await expect(page).toHaveURL(/\/terminal$/, { timeout: 30_000 });
    await expect(firstPanel(page)).toContainText("VAR");
    await expect(firstPanel(page)).toContainText("SAP.DE");
  });

  test("an old link with an unknown command still opens the terminal", async ({ page }) => {
    await page.goto("/?go=NONSENSE");
    await expect(page).toHaveURL(/\/terminal$/, { timeout: 30_000 });
    await expect(page.getByTestId("panel-1")).toBeVisible();
  });

  for (const [old, now] of [
    ["/terminal/panels?go=DD", "/terminal"],
    ["/terminal/growing", "/answers/growing"],
  ])
    test(`${old}, an address from before v0.4.3, leads to ${now}`, async ({ page }) => {
      await page.goto(old);
      await expect(page).toHaveURL(new RegExp(`${now}$`), { timeout: 30_000 });
      if (now === "/terminal") await expect(firstPanel(page)).toContainText("DD");
      else await expect(page.getByRole("heading", { level: 1 })).toHaveText("Is it growing?");
    });

  for (const address of ["/terminal", "/portfolio"])
    test(`${address} has a way back to the website`, async ({ page }) => {
      await page.goto(address);
      await expect(page.getByRole("link", { name: "HOME", exact: true })).toHaveAttribute("href", "/");
    });
});

const PAGES = [
  { address: "/", heading: "See a portfolio the way its manager does", next: "/answers" },
  { address: "/answers", heading: "Nine questions every portfolio manager has to answer", next: "/holdings" },
  { address: "/holdings", heading: "One portfolio, twelve holdings", next: "/terms" },
  { address: "/terms", heading: "The terminal’s terms, in plain words", next: "/panels" },
  { address: "/panels", heading: "What each panel shows", next: "/why" },
  { address: "/why", heading: "Why I built this", next: "/how-it-works" },
  { address: "/how-it-works", heading: "How it works", next: "/next" },
  { address: "/next", heading: "What it will answer next", next: "/terminal" },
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
    await expect(page).toHaveURL(/\/terminal$/);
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

test.describe("menu width", () => {
  for (const [width, links] of [
    [1366, true],
    [1241, true],
    [900, true],
    [760, true],
    [375, false],
  ] as const)
    test(`at ${width} px the page links are ${links ? "visible" : "behind the Menu button"}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 768 });
      await page.goto("/why");
      const menu = page.getByRole("navigation", { name: "Main", includeHidden: true }).getByRole("link", { includeHidden: true });
      await expect(menu).toHaveText(["What it answers", "What’s inside", "Terms explained", "Panels explained", "Why it exists", "How it works", "What’s next", "Open the terminal"]);
      for (const link of await menu.all()) {
        await expect(link).toBeVisible({ visible: links });
        if (links) expect((await link.boundingBox())!.height).toBeLessThanOrEqual(52); // one line each
      }
      await expect(page.getByRole("button", { name: "Menu" })).toBeVisible({ visible: !links });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
});

test.describe("Terms explained", () => {
  const entry = (page: Page, name: string) => page.locator("details").filter({ has: page.getByText(name, { exact: true }) });

  test("lists all 36 terms, and each opens with its worked example", async ({ page }) => {
    await page.goto("/terms");
    await expect(page.locator("main .names a")).toHaveCount(36);
    await page.getByRole("link", { name: "Sharpe ratio" }).click();
    await expect(page).toHaveURL(/\/terms\/sharpe$/);
    await expect(page).toHaveTitle(/^Sharpe ratio explained/);
    await expect(entry(page, "Sharpe ratio")).toHaveAttribute("open", "");
    await expect(entry(page, "Sharpe ratio").getByText(/^Divide by the volatility, [\d.]+%\.$/)).toBeVisible();
    await expect(page.locator("details[open]")).toHaveCount(1);
    await entry(page, "Benchmark").locator("summary").click();
    await expect(page.locator("details[open]")).toHaveCount(1);
    await expect(entry(page, "Benchmark").getByText("Watch out")).toBeVisible();
  });

  test("search finds everyday words, says when nothing fits, and leads to the term", async ({ page }) => {
    await page.goto("/terms/crises");
    const find = page.getByRole("searchbox", { name: "Find a term" });
    await find.fill("bumpy");
    await expect(page.locator("main .names a")).toHaveText(["Volatility", "EWMA volatility"]);
    await find.fill("banana");
    await expect(page.getByText("No term matches “banana”.")).toBeVisible();
    await find.fill("beta");
    await page.locator("main .names").getByRole("link", { name: "Beta" }).click();
    await expect(page).toHaveURL(/\/terms\/beta$/);
    await expect(find).toHaveValue("");
    await expect(entry(page, "Beta")).toHaveAttribute("open", "");
  });

  test("the slider walks in from the worst day", async ({ page }) => {
    await page.goto("/terms/value-at-risk");
    const said = page.locator("main output");
    const loss = async () => Number((await said.innerText()).match(/less than €([\d,]+)/)?.[1].replaceAll(",", ""));
    await expect(said).toContainText("On 95 days out of 100");
    const usual = await loss();
    await page.getByRole("slider").focus();
    await page.keyboard.press("End");
    await expect(said).toContainText("On 99 days out of 100");
    await expect(page.locator(".walk")).toContainText("Pass the worst 1% of days.");
    expect(await loss()).toBeGreaterThan(usual);
  });

  test("the explanations are in the page itself, for search engines", async ({ request }) => {
    expect(await (await request.get("/terms/beta")).text()).toContain("How far the portfolio tends to move when the world market moves 1%.");
  });

  for (const address of ["/terms/nonsense", "/answers/nonsense"])
    test(`${address} is not found`, async ({ page }) => {
      await page.goto(address);
      await expect(page.getByText("This page could not be found.")).toBeVisible();
    });
});

const QUESTIONS = ["growing", "bad-day", "falls", "2008", "news", "together", "inside", "adds-risk", "drives-it"];

test.describe("the nine questions", () => {
  test("the overview answers each one and leads on", async ({ page }) => {
    await page.goto("/answers");
    await expect(page.locator("article")).toHaveCount(9);
    await expect(page.locator("article").nth(3)).toContainText("It would have lost 44%. The market lost 54%.");
    const hrefs = await page.getByRole("link", { name: "See the full answer" }).evaluateAll((links) => links.map((a) => a.getAttribute("href")));
    expect(hrefs).toEqual(QUESTIONS.map((q) => `/answers/${q}`));
  });

  for (const q of QUESTIONS)
    test(`${q}: an answer on a desktop and on a phone, without errors`, async ({ page }) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(`/answers/${q}`);
      await expect(page.locator(".pane .big")).toHaveText(/\S/, { timeout: 30_000 });
      await expect(page.locator(".pane").locator("svg, .bars").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(922);
      await page.setViewportSize({ width: 375, height: 812 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

  test("big news: every story has an answer, and a gain is never drawn in red", async ({ page }) => {
    await page.goto("/answers/news");
    const big = page.locator(".pane .big");
    await expect(big).toHaveText(/^−5\.\d%$/, { timeout: 30_000 });
    await expect(page.locator(".pane .means").first()).toContainText("It is not back above its starting value yet.");
    await page.getByRole("button", { name: "Iran war" }).click();
    await expect(page.locator(".pane .means").first()).toContainText("It was back above its starting value on 17 April 2026.");
    await expect(page.locator(".pane .line.red")).toHaveCount(1);
    await page.getByRole("button", { name: "German plan" }).click();
    await expect(big).toHaveText(/^\+1\.\d%$/);
    await expect(page.locator(".pane .means").first()).toContainText("The gain was gone by 7 March 2025.");
    await expect(page.locator(".pane .line.red")).toHaveCount(0);
  });

  test("a bad day costs the same in the terminal", async ({ page }) => {
    // Saved prices only: the test engine's window starts later, so its arrival changes the figure.
    await page.route("**/api/dataset", (route) => route.abort());
    await page.goto("/answers/bad-day");
    await expect(page.locator(".pane .big")).toHaveText(/^€[\d,]+$/, { timeout: 30_000 });
    const figure = await page.locator(".pane .big").innerText();
    await page.getByRole("button", { name: "1 bad day in 100" }).click();
    await expect(page.locator(".pane .big")).not.toHaveText(figure);
    await page.getByRole("link", { name: "Open it in the terminal" }).click();
    await expect(page.getByTestId("panel-1").locator("header")).toContainText("VAR", { timeout: 30_000 });
    await expect(page.getByTestId("panel-1").getByText(figure).first()).toBeVisible({ timeout: 30_000 });
  });

  test("what drives it: the same share as in the terminal, and where the return came from", async ({ page }) => {
    await page.goto("/answers/drives-it");
    await expect(page.locator(".pane .big")).toHaveText(/^\d+% the market$/, { timeout: 30_000 });
    const share = (await page.locator(".pane .big").innerText()).split("%")[0];
    await page.getByRole("button", { name: "The return" }).click();
    await expect(page.locator(".pane .big")).toHaveText(/^[+−][\d.]+% a year$/);
    await expect(page.locator(".pane .bars li")).toHaveCount(4);
    await page.getByRole("link", { name: "Open it in the terminal" }).click();
    const first = page.getByRole("list", { name: "Share of the risk by force" }).getByRole("listitem").first();
    await expect(first).toContainText("The market", { timeout: 30_000 });
    expect(Math.round(Number((await first.locator(".num").innerText()).replace("%", "")))).toBe(Number(share));
  });

  test("another crisis changes the question, the figure and the picture", async ({ page }) => {
    await page.goto("/answers/2008");
    await expect(page.locator(".pane .big")).toHaveText("−44.3%", { timeout: 30_000 });
    await expect(page.getByText("Estimated from an index, because there are no prices that far back: German stock fund.")).toBeVisible();
    await page.getByRole("button", { name: "COVID 2020" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("What if the COVID crash happened again?");
    await expect(page.locator(".pane .big")).toHaveText(/^−31\.\d%$/);
    await expect(page.getByText("Estimated from an index")).toHaveCount(0);
  });

  test("without any data the answer says so, and trying again brings it back", async ({ page }) => {
    let down = true;
    for (const address of ["**/data/snapshot*.json", "**/api/**"]) await page.route(address, (route) => (down ? route.abort() : route.continue()));
    await page.goto("/answers/growing");
    const again = page.locator(".pane").getByRole("button", { name: "Try again" });
    await expect(again).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".pane .big")).toHaveCount(0);
    down = false;
    await again.click();
    await expect(page.locator(".pane .big")).toHaveText(/^€[\d.]+ million$/, { timeout: 30_000 });
  });

  test("a visitor's own list is named as such, and the example is one click away", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() =>
      window.sessionStorage.setItem("mo-terminal.portfolio.v1", JSON.stringify({ holdings: [{ ticker: "SAP.DE", weight: 0.5 }, { ticker: "AAPL", weight: 0.5 }] })),
    );
    await page.goto("/answers/inside");
    await expect(page.getByText("Analysis of your own list: 2 holdings.")).toBeVisible();
    await expect(page.locator(".pane .bars li")).toHaveCount(2, { timeout: 30_000 });
    await page.getByRole("button", { name: "Back to the example" }).click();
    await expect(page.locator(".pane .bars li")).toHaveCount(12, { timeout: 30_000 });
    await expect(page.getByText("Analysis of one example portfolio")).toBeVisible();
  });

  test("every panel is explained and linked", async ({ page }) => {
    await page.goto("/panels");
    await expect(page.locator(".panels kbd")).toHaveText(["RISK", "PORT", "WHIF", "VAR", "DD", "ROLL", "CORR", "STRS", "NEWS", "FCTR", "DATA"]);
    await page.locator(".panels").getByRole("link", { name: "Falls" }).click();
    await expect(page.getByTestId("panel-1").locator("header")).toContainText("DD", { timeout: 30_000 });
  });
});

test.describe("how it works", () => {
  test("maps the way of the data and the way it was built", async ({ page }) => {
    await page.goto("/how-it-works");
    const map = page.getByRole("region", { name: "How it works" });
    const stops = (line: string) => map.getByRole("region", { name: line }).getByRole("listitem");
    await expect(stops("From a price to an answer")).toHaveText([/^Collect.*Yahoo Finance.*European Central Bank/, /^Clean/, /^Calculate/, /^Save/]);
    await expect(stops("From an idea to a release")).toHaveText([/^Decide/, /^Design/, /^Build.*Claude Code/, /^Test/]);
    await expect(map).toContainText("Mohammed Omer Khan");
    for (const [name, href] of [
      ["Source code", /mo-terminal$/],
      ["Every formula", /METHODOLOGY\.md$/],
      ["Every decision", /BUILD_LOG\.md$/],
    ] as const)
      await expect(map.getByRole("link", { name })).toHaveAttribute("href", href);
    await map.getByRole("link", { name: "See what each panel shows" }).click();
    await expect(page).toHaveURL(/\/panels$/);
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

  test("no sentence stands on two pages", async ({ page }) => {
    const seen = new Map<string, string>();
    const repeated: string[] = [];
    for (const { address } of PAGES) {
      await page.goto(address);
      await expect(page.getByText("Prices as of 30 November 2026.")).toBeVisible();
      const text = await page.locator("main").innerText();
      for (const sentence of new Set(text.split(/\n+|(?<=[.?!])\s+/).map((x) => x.trim()))) {
        if (sentence.split(/\s+/).length < 5) continue;
        if (seen.has(sentence)) repeated.push(`${sentence} (${seen.get(sentence)} and ${address})`);
        seen.set(sentence, address);
      }
    }
    expect(repeated).toEqual([]);
  });

  test("what comes next, in roadmap order", async ({ page }) => {
    await page.goto("/next");
    await expect(page.locator("main li")).toContainText([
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
    await expect(sentence(page)).toHaveText(/^€1,000,000 invested on 3 January 2022 was worth €[\d,]+ on 30 November 2026\.$/);
    const value = Number((await sentence(page).innerText()).match(/worth €([\d,]+)/)?.[1].replaceAll(",", ""));
    await page.getByRole("slider").focus();
    await page.keyboard.press("Home");
    await expect(sentence(page)).toHaveText("€1,000,000 is invested on 3 January 2022. Drag to see what happens.");
    await page.goto("/portfolio");
    await expect(page.getByText(`€${(value / 1e6).toFixed(2)}M`, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  });

  test("What's inside shows twelve holdings in three groups", async ({ page }) => {
    await page.goto("/holdings");
    await expect(page.locator("main h2")).toHaveText([/^German companies, \d+%$/, /^US companies, \d+%$/, /^Funds, \d+%$/]);
    await expect(page.locator("main li")).toHaveCount(12);
    await expect(page.getByText("Growth since 3 January 2022, with dividends. Nothing was bought or sold since then.")).toBeVisible();
    await expect(page.locator("main li").filter({ hasText: "NVIDIA" })).toHaveText(/^NVIDIA\d+%Technology\. €100 became €\d+$/);
  });

  test("a visitor's own list does not change the website", async ({ page }) => {
    await page.goto("/");
    await expect(sentence(page)).toContainText("was worth");
    const before = await sentence(page).innerText();
    await page.evaluate(() =>
      window.sessionStorage.setItem("mo-terminal.portfolio.v1", JSON.stringify({ holdings: [{ ticker: "SAP.DE", weight: 0.5 }, { ticker: "AAPL", weight: 0.5 }], investedEur: 5000 })),
    );
    await page.reload();
    await expect(sentence(page)).toHaveText(before);
    await page.goto("/holdings");
    await expect(page.locator("main li")).toHaveCount(12);
  });

  for (const address of ["/", "/answers", "/holdings", "/terms/growth", "/terms/value-at-risk"])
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
