import { registerTestUser, testEmail } from "./auth-mail";
import { expect, test } from "@playwright/test";
test("build, recover and review an off-table variation from Calculators", async ({
  page,
}) => {
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/calculators");
  await page.getByRole("link", { name: /Hand Lab/ }).click();
  await page.getByLabel("Starting stack").fill("100");
  await click("Card 1 unknown");
  await click("A");
  await click("Spades");
  await click("K");
  await click("Spades");
  await click("Seat 2 occupied");
  await page.getByLabel("Starting stack").fill("100");
  await page.getByLabel(/Assumed range/).fill("AA, KK");
  await click("Post blinds and antes");
  await page.getByLabel("Raise to").fill("6");
  await click("raise");
  await page.reload();
  await expect(page.getByText("Local draft restored.")).toBeVisible();
  await click("Duplicate");
  await page.getByLabel("Starting stack").fill("125");
  await page.screenshot({
    path: "test-results/lab-desktop.png",
    fullPage: true,
  });
  await page.getByLabel(/off the table/).check();
  await page.getByLabel("Analyse through").selectOption("#2");
  await click("Analyse Hand");
  await expect(page.getByText("Study analysis", { exact: true })).toBeVisible();
  await expect(page.getByText(/Verified pot odds/).first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/lab-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await click("Back to draft");
  await page.getByText(/Saved study hands/).click();
  page.on("dialog", (d) => d.accept());
  await click("Open copy");
  await expect(page.getByLabel("Starting stack")).toHaveValue("100");
  await click("Delete saved");
  await click("Delete draft");
  await page.reload();
  await expect(page.getByLabel("Starting stack")).toHaveValue("");
});

test("keeps browser snapshots and drafts scoped to one account and outside history", async ({
  page,
  request,
}) => {
  await page.context().clearCookies();
  await registerTestUser(page, request, testEmail());
  await page.goto("/hand-lab");
  await page.getByLabel("Starting stack").fill("731");
  await page.getByRole("button", { name: "Save study hand" }).click();
  await expect(page.getByText(/Saved study hands/)).toBeVisible();
  await page.goto("/hand-history");
  await expect(page.getByText(/No hands yet/)).toBeVisible();
  await page.context().clearCookies();
  await registerTestUser(page, request, testEmail());
  await page.goto("/hand-lab");
  await expect(page.getByLabel("Starting stack")).toHaveValue("");
  await expect(page.getByText(/Saved study hands/)).toHaveCount(0);
});
