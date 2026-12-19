import { expect, test } from "@playwright/test";
import { registerTestUser, testEmail } from "./auth-mail";

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page, request }) => {
  await registerTestUser(page, request, testEmail());
});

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
  test.setTimeout(60_000);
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
  await page.getByRole("button", { name: "Detailed", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Card 1 A♠", exact: true }),
  ).toBeVisible();
  const timeline = page.getByRole("list", {
    name: "Preflop timeline",
    exact: true,
  });
  let taps = 0,
    writes = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith("/api/live-poker")
    )
      writes++;
  });
  const click = async (name: string) => {
    taps++;
    await page.getByRole("button", { name, exact: true }).click();
  };
  const betStart = performance.now();
  await click("Raise to");
  await click("$15");
  await click("Raise to");
  await click("$40");
  await click("Call $25");
  expect(taps).toBe(5);
  console.log(
    `M3.5 raises and call: ${taps} taps · ${((performance.now() - betStart) / 1000).toFixed(2)} s automated`,
  );
  await expect(timeline.getByRole("listitem")).toHaveText([
    /Hero — Raise to \$15/,
    /Opponent — Raise to \$40/,
    /Hero — Call \$25/,
  ]);
  expect(writes).toBe(0);
  if (process.env.POKERIQ_LIVE_SHOTS)
    await page.screenshot({
      path: process.env.POKERIQ_LIVE_SHOTS + "/logger.png",
    });
  await page.getByRole("button", { name: "Bet", exact: true }).click();
  await page
    .getByRole("button", { name: "Save entire hand", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "An action has not been added" }),
  ).toContainText("An action has not been added");
  expect(writes).toBe(0);
  await page
    .getByRole("button", { name: "Cancel action", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Save hand and start next", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("1 recorded");
  expect(writes).toBe(1);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  if (process.env.POKERIQ_LIVE_SHOTS)
    await page.screenshot({
      path: process.env.POKERIQ_LIVE_SHOTS + "/hand-actions.png",
    });
  await page.getByRole("button", { name: "Edit hand", exact: true }).click();
  await expect(timeline.getByRole("listitem")).toHaveText([
    /Hero — Raise to \$15/,
    /Opponent — Raise to \$40/,
    /Hero — Call \$25/,
  ]);
  await page
    .getByRole("button", { name: "Edit action 3", exact: true })
    .click();
  await page.getByLabel("Additional amount").fill("24.75");
  await page.getByLabel("Additional amount").press("Enter");
  expect(writes).toBe(1);
  await page
    .getByRole("button", { name: "Update action", exact: true })
    .click();
  await expect(timeline).toContainText("Call $24.75");
  await page
    .getByRole("button", { name: "Undo last action change", exact: true })
    .click();
  await expect(timeline).toContainText("Call $25");
  await page
    .getByRole("button", { name: "Edit action 3", exact: true })
    .click();
  await page.getByLabel("Additional amount").fill("25.50");
  await page
    .getByRole("button", { name: "Update action", exact: true })
    .click();
  await page.getByRole("button", { name: "Next street", exact: true }).click();
  await page.getByRole("button", { name: "+ Opponent", exact: true }).click();
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByRole("list", { name: "Flop timeline" })).toContainText(
    "Opponent 2 — Check",
  );
  await page
    .getByRole("button", { name: "Save hand changes", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("1 recorded");
  await page.getByText("Hand actions", { exact: true }).click();
  await page.getByRole("link", { name: "View details", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Revision 2", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/contributed 25.50/)).toBeVisible();
  await page.goBack();
  await page.getByText("Hand actions", { exact: true }).click();
  await page.getByRole("button", { name: "Delete hand", exact: true }).click();
  await expect(page.getByText(/This permanently deletes/)).toBeVisible();
  await page
    .getByRole("button", { name: "Permanently delete", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("permanently deleted");
  await expect(page.getByText("No recorded hands yet.")).toBeVisible();
  await expect(page.getByText("CAD 200.10", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Log Hand", exact: true }).click();
  await page.getByRole("button", { name: "Detailed", exact: true }).click();
  const partialStart = performance.now();
  await page.getByText("Opponent position (optional)", { exact: true }).click();
  await page
    .getByRole("button", { name: "Unknown opponent", exact: true })
    .click();
  await page.getByRole("button", { name: "Call", exact: true }).click();
  await page
    .getByRole("button", { name: "Unknown amount", exact: true })
    .click();
  await page.reload();
  await page.getByRole("button", { name: "Resume draft", exact: true }).click();
  await expect(timeline).toContainText(
    "Unknown opponent — Call · amount unknown",
  );
  await page.context().setOffline(true);
  await page
    .getByRole("button", { name: "Save incomplete hand", exact: true })
    .click();
  await expect(page.getByRole("button", { name: "Retry save" })).toBeVisible();
  await page.context().setOffline(false);
  await page.getByRole("button", { name: "Retry save" }).click();
  await expect(page.getByRole("status")).toContainText("1 recorded");
  await page
    .getByRole("button", { name: "Edit hand", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Edit action 1", exact: true })
    .click();
  await page.getByText("Opponent position (optional)", { exact: true }).click();
  await page.getByRole("button", { name: "BB", exact: true }).last().click();
  await page
    .getByRole("button", { name: "Custom amount", exact: true })
    .click();
  await page.getByLabel("Additional amount").fill("12");
  await page
    .getByRole("button", { name: "Update action", exact: true })
    .click();
  await expect(timeline).toContainText("BB — Call $12");
  console.log(
    "M10 scenarios C/E, including reload and simulated save failure",
    Math.round(performance.now() - partialStart),
    "ms automated",
  );
  await page.getByRole("button", { name: "Lost", exact: true }).click();
  await page
    .getByText("Stack, net result, notes and tags", { exact: true })
    .click();
  await page.getByLabel("Reported net result (optional)").fill("5.25");
  await page.getByRole("button", { name: "Loss", exact: true }).click();
  await page
    .getByRole("button", { name: "Save hand changes", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("1 recorded");
  await page.getByText("Session controls", { exact: true }).click();
  await page.getByLabel("Additional buy-in").fill("50.20");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("CAD 250.30", { exact: true })).toBeVisible();
  await page.locator("summary").filter({ hasText: "End session" }).click();
  await page.getByLabel("Cash-out").fill("300.50");
  await page.getByText("Adjustments and notes", { exact: true }).click();
  await page.getByLabel("Expenses").fill("10.10");
  await page.getByRole("button", { name: "End session", exact: true }).click();
  await expect(page.getByText("CAD 40.10", { exact: true })).toBeVisible();
  const sessionHref = await page
    .getByRole("link", { name: "View all hands" })
    .getAttribute("href");
  const sessionId = new URL(sessionHref!, "http://localhost").searchParams.get(
    "session",
  );
  await page.goto("/statistics?view=evidence&session=" + sessionId);
  await expect(page.getByText(/1 recorded hands/)).toBeVisible();
  await page
    .getByRole("button", { name: "Calculate next batch", exact: true })
    .click();
  await expect(page.getByText(/0 awaiting calculation/)).toBeVisible();
  await page.goto("/live-poker?session=" + sessionId);
  await page.getByText("Hand actions", { exact: true }).click();
  await page.getByRole("button", { name: "Delete hand", exact: true }).click();
  await page
    .getByRole("button", { name: "Permanently delete", exact: true })
    .click();
  await expect(page.getByText("No recorded hands yet.")).toBeVisible();
  await expect(page.getByText("CAD 40.10", { exact: true })).toBeVisible();
  await page.goto("/statistics?view=evidence&session=" + sessionId);
  await expect(page.getByText(/0 recorded hands/)).toBeVisible();
  await page.goto("/live-poker?session=" + sessionId);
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
  await page.getByRole("button", { name: "Save hand", exact: true }).click();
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
  await page.getByRole("button", { name: "Save hand", exact: true }).click();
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

test("quick logs one selective note after app switching and repeated save taps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/live-poker");
  await page.getByRole("button", { name: "Start new session" }).click();
  await page.getByLabel("Venue", { exact: true }).fill("Synthetic quick log");
  await page.getByLabel("Initial buy-in", { exact: true }).fill("200");
  await page
    .getByRole("button", { name: "Start session", exact: true })
    .click();
  await page.getByRole("button", { name: "Log Hand", exact: true }).click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Quick Log")).toHaveAttribute("aria-pressed", "true");
  await button("BTN").click();
  await button("A").click();
  await button("Spades").click();
  await button("K").click();
  await button("Hearts").click();
  await button("Won").click();
  await expect(page.getByText("Draft saved on this device")).toBeVisible();
  const anotherTab = await page.context().newPage();
  await anotherTab.goto("about:blank");
  await page.bringToFront();
  await anotherTab.close();
  await page.reload();
  await button("Resume draft").click();
  await expect(button("Card 1 A♠")).toBeVisible();
  await expect(button("Won")).toHaveAttribute("aria-pressed", "true");
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 812 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    const bounds = await button("Save hand").boundingBox();
    expect(bounds?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  let writes = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith("/api/live-poker")
    )
      writes++;
  });
  await button("Save hand").evaluate((control: HTMLButtonElement) => {
    control.click();
    control.click();
  });
  await expect(page.getByRole("status")).toContainText("1 recorded");
  expect(writes).toBe(1);
  await expect(page.getByText(/won.*Partial/)).toBeVisible();
  await button("Edit hand").click();
  await button("Detailed").click();
  await expect(button("Card 2 K♥")).toBeVisible();
  await expect(button("Won")).toHaveAttribute("aria-pressed", "true");
});
