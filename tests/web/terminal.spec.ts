import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/terminal");
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
});

test("loads the default four-panel workspace with risk numbers", async ({ page }) => {
  await expect(page.getByTestId("panel-1")).toContainText("RISK");
  await expect(page.getByTestId("panel-1")).toContainText("VaR 99% 1D", { ignoreCase: true, timeout: 45_000 });
  await expect(page.getByTestId("panel-2")).toContainText("Monte Carlo", { timeout: 45_000 });
  await expect(page.getByTestId("panel-4")).toContainText("Correlation matrix", { ignoreCase: true });
  await expect(page.getByText("Not investment advice")).toBeVisible();
  await expect(page.getByText("SNAPSHOT").first()).toBeVisible();
});

test("command bar runs a function with a ticker in the active panel", async ({ page }) => {
  const bar = page.getByRole("combobox", { name: "Command" });
  await expect(bar).toBeFocused();
  await bar.fill("DD SAP.DE");
  await bar.press("Enter");
  await expect(page.getByTestId("panel-1")).toContainText("SAP.DE");
  await expect(page.getByTestId("panel-1")).toContainText("Max drawdown", { ignoreCase: true, timeout: 45_000 });
});

test("unreleased and unknown codes give a clear message", async ({ page }) => {
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("OPT");
  await bar.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "OPT" })).toHaveText(/arrives in v0\.6/);
});

test("HELP lists every function code", async ({ page }) => {
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("HELP");
  await bar.press("Enter");
  for (const code of ["RISK", "VAR", "DD", "ROLL", "CORR", "DATA", "PF", "ABOUT", "PORT", "WHIF", "STRS", "NEWS", "FCTR", "OPT", "INTL"]) {
    await expect(page.getByTestId("panel-1").getByRole("cell", { name: code, exact: true })).toBeVisible();
  }
});

test("ABOUT credits the author and links the source and methodology", async ({ page }) => {
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("ABOUT");
  await bar.press("Enter");
  const panel = page.getByTestId("panel-1");
  await expect(panel).toContainText("Mohammed Omer Khan");
  await expect(panel.getByRole("link", { name: "Source code" })).toHaveAttribute("href", /github\.com\/Mdomer-de\/mo-terminal$/);
  await expect(panel.getByRole("link", { name: "Methodology" })).toHaveAttribute("href", /METHODOLOGY\.md$/);
  const footer = page.getByText("Built by Mohammed Omer Khan · Built with Claude Code");
  await expect(footer).toBeVisible();
});

test("beta method toggle defaults to weekly and switches every view", async ({ page }) => {
  const panel = page.getByTestId("panel-1");
  await expect(panel).toContainText("Beta · weekly", { ignoreCase: true, timeout: 45_000 });
  await expect(panel).toContainText("trading days");
  await panel.getByRole("radio", { name: "DIMSON" }).click();
  await expect(panel).toContainText("Beta · dimson", { ignoreCase: true, timeout: 45_000 });
  await expect(page.getByRole("radio", { name: "DIMSON", checked: true })).toHaveCount(3);
});

test("Monte Carlo VaR arrives from the engine and fills its rows", async ({ page }) => {
  const panel = page.getByTestId("panel-2");
  const mcRow = panel.getByRole("row", { name: /Monte Carlo .* 99% .*\d\.\d\d%.*€/ });
  await expect(mcRow).toBeVisible({ timeout: 45_000 });
  await expect(panel).not.toContainText("computing");
});

test("method toggles recompute in the browser in under 100 ms, with no request", async ({ page }) => {
  const panel = page.getByTestId("panel-1");
  await expect(panel).toContainText("Beta · weekly", { ignoreCase: true, timeout: 45_000 });
  // Let the background requests (dataset, then Monte Carlo) settle before measuring.
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByType("resource").some((e) => e.name.includes("/api/mc"))), {
      timeout: 45_000,
    })
    .toBe(true);
  const apiCalls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/")) apiCalls.push(r.url());
  });
  await page.evaluate(() => performance.clearMeasures("mo:recompute"));
  for (const method of ["DIMSON", "DAILY", "WEEKLY"]) {
    await panel.getByRole("radio", { name: method }).click();
    await expect(panel).toContainText(`Beta · ${method}`, { ignoreCase: true });
  }
  const durations = await page.evaluate(() => performance.getEntriesByName("mo:recompute").map((e) => e.duration));
  console.log(`browser recompute (ms): ${durations.map((d) => d.toFixed(1)).join(", ")}`);
  expect(durations.length).toBeGreaterThan(0);
  expect(Math.max(...durations)).toBeLessThan(100);
  expect(apiCalls).toEqual([]);
});
