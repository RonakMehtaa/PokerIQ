import { expect, test } from "@playwright/test";

test("all four filters update the dashboard and preserve an internally consistent session", async ({
  page,
}) => {
  await page.goto("/demo");
  await expect(
    page.getByRole("region", { name: "Total hands", exact: true }),
  ).toContainText("1,");
  await page.getByRole("button", { name: "Tournaments", exact: true }).click();
  await page.getByLabel("Date range").selectOption("7");
  await page.getByLabel("Stakes", { exact: true }).selectOption("2200");
  await page.getByLabel("Game format").selectOption("sit-and-go");

  const table = page.getByRole("table", { name: "Recent synthetic sessions" });
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("Dec 3");
  await expect(table).toContainText("Tournament · Sit & Go");
  await expect(table).toContainText("$22");
  await expect(table).toContainText("-$22.00");
  await expect(
    page.getByRole("region", { name: "Net profit / loss" }),
  ).toContainText("-$22.00");
  await expect(
    page.getByRole("region", { name: "Total sessions" }),
  ).toContainText("1");
  await expect(
    page.getByRole("region", { name: "Positional performance" }),
  ).toContainText("chips");

  await page.getByRole("button", { name: "Cash games", exact: true }).click();
  await expect(page.getByLabel("Stakes", { exact: true })).toHaveValue("all");
  await expect(page.getByLabel("Game format")).toHaveValue("all");
  await expect(page.getByLabel("Date range")).toHaveValue("7");
});

test("desktop navigation collapses and theme persists on reload", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(
    page.getByRole("button", { name: "Expand sidebar" }),
  ).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("link", { name: "Study Diagnostics" }).click();
  await expect(
    page.getByRole("heading", { name: "Study Diagnostics", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Expand sidebar" }),
  ).toBeVisible();
});

test("every chart renders at desktop and mobile widths without page overflow", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/demo");
    await expect(
      page.locator(".recharts-surface").filter({ visible: true }),
    ).toHaveCount(4);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expect(
      page.getByRole("heading", { name: "Recent sessions" }),
    ).toBeVisible();
  }

  expect(errors).toEqual([]);
});
