import { expect, test } from "@playwright/test";

const destinations = [
  ["Sessions", "/sessions"],
  ["Hand History", "/hand-history"],
  ["Players", "/players"],
  ["My Statistics", "/statistics"],
  ["Advanced Reports", "/reports", "Reports"],
  ["Review Queue", "/hand-replayer", "Hand Replayer"],
  ["Calculators", "/calculators"],
  ["Leak Analysis", "/leak-analysis"],
  ["Hand Lab", "/hand-lab"],
  ["Import Data", "/import-data"],
  ["Settings", "/settings"],
] as const;

test("desktop sidebar opens every section and marks the current page", async ({
  page,
}) => {
  await page.goto("/");
  const navigation = page.getByRole("navigation", {
    name: "Workspace navigation",
  });
  await expect(
    page.getByRole("heading", { name: "Overview", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText("Your recorded sessions and reconciled hand results."),
  ).toBeVisible();
  await expect(page.getByText("Synthetic data", { exact: true })).toHaveCount(
    0,
  );

  for (const [name, path, heading] of destinations) {
    const link = navigation.getByRole("link", { name, exact: true });
    await link.click();
    await expect(page).toHaveURL(path);
    await expect(
      page.getByRole("heading", { name: heading ?? name, level: 1 }),
    ).toBeVisible();
    await expect(link).toHaveAttribute("aria-current", "page");
  }

  await navigation.getByRole("link", { name: "Overview" }).click();
  await expect(
    page.getByRole("heading", { name: "Overview", level: 1 }),
  ).toBeVisible();
});

test("mobile navigation opens, closes with Escape, and closes after navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menuButton = page.getByRole("button", { name: "Open navigation" });
  const dialog = page.getByRole("dialog", { name: "Navigation" });
  await menuButton.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(menuButton).toBeFocused();

  await menuButton.click();
  await dialog.getByRole("link", { name: "Hand History" }).click();
  await expect(page).toHaveURL("/hand-history");
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Hand History", level: 1 }),
  ).toBeVisible();
});

test("an unknown section returns a 404", async ({ page }) => {
  const response = await page.goto("/missing-section");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 }),
  ).toBeVisible();
});
