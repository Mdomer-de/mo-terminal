import { expect, test } from "@playwright/test";

// v0.4.1: how to reach Mo, and "all rights reserved" instead of an open-source licence.

const WEBSITE = ["/", "/answers", "/holdings", "/terms", "/terms/value-at-risk", "/terminal", "/terminal/growing", "/why", "/how-it-works", "/next"];
const TERMINAL = ["/terminal/panels", "/portfolio", "/what-if", "/stress-test", "/risk-drivers"];

test("the contact section stands under Mo's story, with real addresses", async ({ page }) => {
  await page.goto("/why");
  const contact = page.getByRole("region", { name: "Contact" });
  await expect(contact).toContainText("Questions, feedback or a role in finance? I’m happy to walk you through how it works.");
  const linkedin = contact.getByRole("link", { name: "LinkedIn" });
  await expect(linkedin).toHaveAttribute("href", /^https:\/\/www\.linkedin\.com\/in\/[^/]+\/?$/);
  const email = contact.getByRole("link", { name: /@/ });
  await expect(email).toHaveAttribute("href", `mailto:${await email.innerText()}`);
  for (const link of [linkedin, email]) await expect(link).not.toHaveAttribute("href", /YOUR-|example\.com/);
});

for (const address of [...WEBSITE, ...TERMINAL])
  test(`${address}: the footer leads to the contact section, by keyboard and on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(address);
    const link = page.getByRole("contentinfo").getByRole("link", { name: "Contact", exact: true });
    // Numbers that arrive after the page push the footer down, so try again until it has settled.
    await expect(async () => {
      await link.blur();
      await link.focus();
      await expect(link).toBeInViewport({ ratio: 0.8, timeout: 250 }); // browsers do not scroll for the last few pixels
    }).toPass({ timeout: 15_000 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/why#contact$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Contact" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "LinkedIn" })).toBeFocused();
  });

test("no page, page description or link preview says open source", async ({ request }) => {
  for (const address of [...WEBSITE, ...TERMINAL]) expect(await (await request.get(address)).text(), address).not.toMatch(/open[\s-]source|MIT License/i);
});

test("ABOUT and HELP say who holds the rights", async ({ page }) => {
  await page.goto("/terminal/panels");
  const bar = page.getByRole("combobox", { name: "Command" });
  const panel = page.getByTestId("panel-1");
  await bar.fill("ABOUT");
  await bar.press("Enter");
  await expect(panel).toContainText("public on GitHub, all rights reserved");
  await expect(panel.getByRole("row", { name: /^Licence/ })).toContainText("All rights reserved");
  await expect(panel).not.toContainText(/open[\s-]source|\bMIT\b/i);
  await bar.fill("HELP");
  await bar.press("Enter");
  await expect(panel.getByRole("cell", { name: "ABOUT", exact: true })).toBeVisible();
  await expect(panel).not.toContainText(/open[\s-]source|\bMIT\b/i);
});
