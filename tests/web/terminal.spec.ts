import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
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
  await bar.fill("FCTR");
  await bar.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "FCTR" })).toHaveText(/arrives in v0\.3/);
});

test("HELP lists every function code", async ({ page }) => {
  const bar = page.getByRole("combobox", { name: "Command" });
  await bar.fill("HELP");
  await bar.press("Enter");
  for (const code of ["RISK", "VAR", "DD", "ROLL", "CORR", "DATA", "PF", "STRS", "INTL"]) {
    await expect(page.getByTestId("panel-1").getByRole("cell", { name: code, exact: true })).toBeVisible();
  }
});
