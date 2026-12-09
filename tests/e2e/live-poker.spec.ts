import { expect, test } from "@playwright/test";

test("logs, recovers, retries and edits a cash hand on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("link", { name: "Live Poker", exact: true })
    .filter({ visible: true })
    .click();
  await page.getByRole("button", { name: "Start new session" }).click();
  await page.getByLabel("Venue", { exact: true }).fill("Synthetic cash room");
  await page.getByLabel("Initial buy-in", { exact: true }).fill("200.10");
  await page.getByLabel("Table size").selectOption("6");
  await page
    .getByRole("button", { name: "Start session", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Synthetic cash room" }),
  ).toBeVisible();
  if (process.env.POKERIQ_LIVE_SHOTS)
    await page.screenshot({
      path: process.env.POKERIQ_LIVE_SHOTS + "/session.png",
    });
  const started = performance.now();
  await page.getByRole("button", { name: "Log Hand", exact: true }).click();
  await page.getByRole("button", { name: "BTN", exact: true }).click();
  await page.getByRole("button", { name: "Card 1 unknown" }).click();
  await page.getByRole("button", { name: "A", exact: true }).click();
  await page.getByRole("button", { name: "Spades", exact: true }).click();
  await page.getByRole("button", { name: "K", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Spades", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Hearts", exact: true }).click();
  await page.getByRole("button", { name: "Won", exact: true }).click();
  if (process.env.POKERIQ_LIVE_SHOTS)
    await page.screenshot({
      path: process.env.POKERIQ_LIVE_SHOTS + "/logger.png",
    });
  await page.getByRole("button", { name: "Save & next", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("1 recorded");
  console.log(
    `M3.3 simple log: 9 taps, automated elapsed ${((performance.now() - started) / 1000).toFixed(2)} s`,
  );
  await page.getByRole("button", { name: "Call", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Resume draft", exact: true }).click();
  await expect(page.getByText("Preflop · Hero · Call")).toBeVisible();
  await page.route("**/api/live-poker", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await page
    .getByRole("button", { name: "Save incomplete", exact: true })
    .click();
  await expect(page.getByRole("button", { name: "Retry save" })).toBeVisible();
  await page.unroute("**/api/live-poker");
  await page.getByRole("button", { name: "Retry save" }).click();
  await expect(page.getByRole("status")).toContainText("2 recorded");
  await page
    .getByRole("button", { name: "Edit hand", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Lost", exact: true }).click();
  await page
    .getByText("Stack, net result, notes and tags", { exact: true })
    .click();
  await page.getByLabel("Reported net result (optional)").fill("5.25");
  await page.getByRole("button", { name: "Loss", exact: true }).click();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("2 recorded");
  await page.getByText("Session controls", { exact: true }).click();
  await page.getByLabel("Additional buy-in").fill("50.20");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("CAD 250.30", { exact: true })).toBeVisible();
  await page.locator("summary").filter({ hasText: "End session" }).click();
  await page.getByLabel("Cash-out").fill("300.50");
  await page.getByLabel("Expenses").fill("10.10");
  await page.getByRole("button", { name: "End session", exact: true }).click();
  await expect(page.getByText("CAD 40.10", { exact: true })).toBeVisible();
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});

test("inherits new tournament levels and retains the earlier hand snapshot", async ({
  page,
}) => {
  await page.setViewportSize({ width: 430, height: 850 });
  await page.goto("/live-poker");
  await page.getByRole("button", { name: "Start new session" }).click();
  await page.getByRole("button", { name: "Tournament", exact: true }).click();
  await page
    .getByLabel("Venue", { exact: true })
    .fill("Synthetic tournament room");
  await page.getByLabel("Initial buy-in", { exact: true }).fill("80");
  await page.getByLabel("Table size").selectOption("2");
  await page
    .getByRole("button", { name: "Start session", exact: true })
    .click();
  await page.getByRole("button", { name: "Log Hand", exact: true }).click();
  await page.getByRole("button", { name: "BTN/SB", exact: true }).click();
  await page
    .getByRole("button", { name: "Save incomplete", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("1 recorded");
  await page.getByText("Session controls", { exact: true }).click();
  await page.getByLabel("Small blind", { exact: true }).fill("200");
  await page.getByLabel("Big blind", { exact: true }).fill("400");
  await page
    .getByRole("button", { name: "Save blinds and table size" })
    .click();
  await expect(page.getByText(/Tournament · 200\/400/)).toBeVisible();
  await page.getByRole("button", { name: "Log Hand", exact: true }).click();
  await page.getByRole("button", { name: "BB", exact: true }).click();
  await page
    .getByRole("button", { name: "Save incomplete", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("2 recorded");
  const hands = page
    .getByRole("heading", { name: "Recent hands" })
    .locator("../..");
  await expect(hands).toContainText("100/200");
  await expect(hands).toContainText("200/400");
  await page.getByRole("link", { name: "View all hands" }).click();
  await expect(page.getByText("2 hands", { exact: true })).toBeVisible();
  await page
    .locator('a[href^="/hand-history/"]')
    .filter({ hasText: /UTC/ })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("link", { name: "Expand hand" }).click();
  await expect(
    page.getByRole("heading", { name: "Detailed hand builder" }),
  ).toBeVisible();
  await expect(page.getByLabel("Hero seat")).not.toHaveValue("0");
  await page.getByRole("button", { name: "Save reconstruction" }).click();
  await expect(
    page.getByRole("link", { name: "Revision 2", exact: true }),
  ).toBeVisible();
});
