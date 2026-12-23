import { expect, test } from "@playwright/test";

// v0.2.3: function tabs, command palette, chips, linked views, panel history and layout.

test.beforeEach(async ({ page }) => {
  await page.goto("/terminal/panels");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.getByTestId("panel-1")).toContainText("VaR 99% 1D", { ignoreCase: true, timeout: 45_000 });
});

const header = (page: import("@playwright/test").Page, i: number) => page.getByTestId(`panel-${i}`).locator("header");

test("function tabs and F-keys switch the active panel, keeping its ticker", async ({ page }) => {
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("RISK SAP.DE");
  await bar.press("Enter");
  await page.getByRole("navigation", { name: "Functions" }).getByRole("button", { name: /VAR/ }).click();
  await expect(header(page, 1)).toContainText("VAR");
  await expect(header(page, 1)).toContainText("SAP.DE");
  await page.keyboard.press("F3");
  await expect(header(page, 1)).toContainText("DD");
  // Portfolio, What-if and Stress test are in the top row, not among the dashboard's tabs.
  await expect(page.getByRole("navigation", { name: "Functions" }).getByRole("button")).toHaveText([/RISK/, /VAR/, /DD/, /ROLL/, /CORR/]);
});

test("command palette runs a function for a ticker and changes settings", async ({ page }) => {
  await page.keyboard.press("Control+k");
  const search = page.getByRole("combobox", { name: /Search functions/ });
  await expect(search).toBeFocused();
  await search.fill("var sie");
  await search.press("Enter");
  await expect(header(page, 1)).toContainText("VAR");
  await expect(header(page, 1)).toContainText("SIE.DE");
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: /Search functions/ }).fill("lookback 5");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("radiogroup", { name: "Lookback" }).getByRole("radio", { name: "5Y" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("basis").first()).toContainText("5Y · SIE.DE only");
});

test("a ticker opens in the next panel; BACK returns; the layout survives a reload", async ({ page }) => {
  await page.getByTestId("panel-1").getByRole("button", { name: "SAP.DE", exact: true }).first().click();
  await expect(header(page, 2)).toContainText("DATA");
  await expect(header(page, 2)).toContainText("SAP.DE");
  await expect(page.getByRole("combobox", { name: "Command" }).locator("..")).toContainText("P2");
  await page.reload();
  await expect(header(page, 2)).toContainText("SAP.DE");
  await page.getByTestId("panel-2").getByRole("button", { name: "Back to the previous view" }).click();
  await expect(header(page, 2)).toContainText("VAR");
});

test("PAIR compares two holdings with a rolling correlation and a fitted line", async ({ page }) => {
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("PAIR SAP.DE SIE.DE");
  await bar.press("Enter");
  const panel = page.getByTestId("panel-1");
  await expect(panel).toContainText("Rolling 63-day correlation", { ignoreCase: true });
  await expect(panel).toContainText(/Correlation-?0?\.\d\d/i);
  await expect(panel).toContainText("as in the CORR matrix");
});

test("VaR chips select method, confidence and horizon", async ({ page }) => {
  const panel = page.getByTestId("panel-2");
  await panel.getByRole("radio", { name: "PARAM" }).click();
  await panel.getByRole("radio", { name: "99%" }).click();
  await panel.getByRole("radio", { name: "10D" }).click();
  await expect(panel).toContainText("VaR · PARAM 99% 10D", { ignoreCase: true });
  await expect(panel.locator("tr[aria-selected=true]")).toContainText("Parametric (normal)");
  await expect(panel.locator("tr[aria-selected=true]")).toContainText("99%");
});

test("Alt+Shift+Arrow moves the active panel", async ({ page }) => {
  await page.keyboard.press("Alt+Shift+ArrowRight");
  await expect(header(page, 1)).toContainText("VAR");
  await expect(header(page, 2)).toContainText("RISK");
});

test("tooltips explain a number on keyboard focus", async ({ page }) => {
  const label = page.getByTestId("panel-1").getByText("Volatility", { exact: true });
  await label.focus();
  await expect(page.getByRole("tooltip")).toContainText("Annualised standard deviation");
});
