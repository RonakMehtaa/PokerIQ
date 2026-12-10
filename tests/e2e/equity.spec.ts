import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { devices, expect, test } from "@playwright/test";
import { registerTestUser, testEmail } from "./auth-mail";

test("calculates exact and simulated equity, cancels, and loads only authorized historical cards", async ({
  browser,
  browserName,
  request,
}) => {
  test.setTimeout(90000);
  const display =
    browserName === "webkit"
      ? devices["iPhone 15"]
      : { viewport: { width: 1440, height: 900 } };
  const context = await browser.newContext({
    ...display,
    reducedMotion: "reduce",
    storageState: { cookies: [], origins: [] },
  });
  const other = await browser.newContext({
    ...display,
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const origin = "http://127.0.0.1:3100";
  const screenshots = process.env.POKERIQ_EQUITY_SHOTS;
  try {
    await registerTestUser(page, request, testEmail());
    await page.goto("/calculators");
    await expect(
      page.getByRole("heading", { name: "Hold’em equity" }),
    ).toBeVisible();
    const p1 = page.getByRole("region", { name: "Player 1 input" });
    const p2 = page.getByRole("region", { name: "Player 2 input" });
    await p1.getByRole("button", { name: "Card 1 unknown" }).click();
    await p1.getByRole("button", { name: "A", exact: true }).click();
    await p1.getByRole("button", { name: "Spades" }).click();
    await p2.getByRole("button", { name: "Card 1 unknown" }).click();
    await p2.getByRole("button", { name: "A", exact: true }).click();
    await expect(p2.getByRole("button", { name: "Spades" })).toBeDisabled();
    for (const [player, input] of [
      [p1, "AsAd:2 KhKd"],
      [p2, "AsAc:3 QhQd"],
    ] as const) {
      await player.getByRole("combobox").selectOption("range");
      await player.getByRole("textbox").fill(input);
    }
    const selectCard = async (label: string, rank: string, suit: string) => {
      const picker = page
        .getByRole("heading", { name: "Community board" })
        .locator("..");
      const slot = picker.getByRole("button", {
        name: label + " unknown",
        exact: true,
      });
      if ((await slot.getAttribute("aria-pressed")) !== "true")
        await slot.click();
      await picker.getByRole("button", { name: rank, exact: true }).click();
      await picker.getByRole("button", { name: suit, exact: true }).click();
    };
    await selectCard("Flop 1", "2", "Clubs");
    await selectCard("Flop 2", "5", "Clubs");
    await selectCard("Flop 3", "8", "Diamonds");
    await selectCard("Turn", "J", "Diamonds");
    await selectCard("River", "T", "Spades");
    await page.getByRole("button", { name: "Calculate equity" }).click();
    const results = page.getByRole("region", { name: "Equity results" });
    await expect(
      results.getByRole("heading", { name: "Exact equity" }),
    ).toBeVisible();
    await expect(results.getByText("50.000%", { exact: true })).toHaveCount(6);
    await expect(
      results.getByText(/3 legal outcomes\. Tied winners/),
    ).toBeVisible();
    await results.getByText("Calculation details").click();
    console.log(
      "Worker",
      browserName,
      await results.getByText(/worker startup/).textContent(),
    );
    if (screenshots)
      await page.screenshot({
        path: `${screenshots}/exact-${browserName}.png`,
        fullPage: true,
      });
    await page
      .getByRole("combobox", { name: "Method" })
      .selectOption("simulation");
    await page.getByRole("spinbutton", { name: "Samples" }).fill("10000");
    await page.getByRole("button", { name: "Calculate equity" }).click();
    await expect(
      results.getByRole("heading", { name: "Simulated equity estimate" }),
    ).toBeVisible();
    await expect(results.getByText(/10,000 sampled outcomes/)).toBeVisible();
    await expect(results.getByText(/Estimated standard error/)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    if (screenshots)
      await page.screenshot({
        path: `${screenshots}/mobile-${browserName}.png`,
        fullPage: true,
      });

    // Click cancel in the next browser task, while the large worker is still active.
    await page.getByRole("spinbutton", { name: "Samples" }).fill("100000");
    await page.getByRole("button", { name: "Calculate equity" }).click();
    const cancellation = performance.now();
    await page.getByRole("button", { name: "Cancel calculation" }).click();
    await expect(page.getByText("Calculation cancelled.")).toBeVisible();
    await expect(results).toHaveCount(0);
    console.log(
      "Cancel",
      browserName,
      (performance.now() - cancellation).toFixed(1),
      "ms",
    );

    const bytes = readFileSync(
      "src/application/poker/parsing/fixtures/six-max.txt",
    );
    const id = randomUUID();
    const init = await page.request.post("/api/hand-imports", {
      headers: { origin },
      data: {
        id,
        attested: true,
        files: [
          {
            name: "equity-history.txt",
            size: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
          },
        ],
      },
    });
    expect(init.ok(), await init.text()).toBe(true);
    const upload = await page.request.put(
      "/api/hand-imports/" + id + "?file=0",
      { headers: { origin, "Content-Type": "text/plain" }, data: bytes },
    );
    expect(upload.ok(), await upload.text()).toBe(true);
    const done = await page.request.post("/api/hand-imports/" + id, {
      headers: { origin },
    });
    expect(done.ok(), await done.text()).toBe(true);
    await page.goto("/hand-replayer?queue=library&mode=cash&select=1");
    await page
      .getByRole("link", { name: "Open equity calculator", exact: true })
      .click();
    await expect(
      page.getByRole("region", { name: "Historical scenario" }),
    ).toContainText("Recorded perspective");
    await expect(
      page.getByRole("button", { name: "Flop 1 unknown" }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Cedar input" })
        .getByRole("button", { name: /Card 1 A/ }),
    ).toBeVisible();
    const historical = page.url();
    await page.goBack();
    await page.getByRole("button", { name: /^flop$/i }).click();
    await page
      .getByRole("combobox", { name: "Card visibility" })
      .selectOption("full");
    await page
      .getByRole("link", { name: "Open equity calculator", exact: true })
      .click();
    await expect(
      page.getByRole("region", { name: "Historical scenario" }),
    ).toContainText("Historical hindsight");
    await expect(page.getByRole("button", { name: /Flop 1 2/ })).toBeVisible();
    const foreign = await other.newPage();
    await registerTestUser(foreign, request, testEmail());
    const denied = await foreign.goto(historical);
    expect(denied?.status()).toBe(404);
  } finally {
    await Promise.allSettled([context.close(), other.close()]);
  }
});
