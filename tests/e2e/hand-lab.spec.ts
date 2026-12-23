import { registerTestUser, testEmail } from "./auth-mail";
import { test, expect } from "@playwright/test";

const pre = "UTG raises to 6, CO calls, I call, BB calls. Everyone else folds.";
for (const width of [1440, 390]) {
  test("text-first hand from the sidebar at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto("/");
    let count = 0;
    const start = Date.now();
    async function click(name: string) {
      await page.getByRole("button", { name, exact: true }).click();
      count++;
    }
    if (width === 390) await click("Open navigation");
    await page.getByRole("link", { name: "Hand Lab", exact: true }).click();
    count++;
    await expect(page).toHaveURL("/hand-lab");
    async function round(
      name: string,
      cards: string[],
      line: string,
      pot: string,
    ) {
      for (const b of cards) await click(b);
      const field = page.getByLabel(name + " actions", { exact: true });
      await field.fill(line);
      count++;
      await click("Convert");
      await expect(
        page.getByText("Preview pot " + pot, { exact: true }),
      ).toBeVisible();
      await click("Confirm " + name.toLowerCase());
      await expect(page.getByText("Pot " + pot, { exact: true })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    await round(
      "Preflop",
      ["Card 1 unknown", "A", "Spades", "K", "Spades"],
      pre,
      "25.00",
    );
    await round(
      "Flop",
      ["Slot 1 unknown", "2", "Clubs", "3", "Diamonds", "4", "Hearts"],
      "BB checks, UTG bets 15, CO folds, I call, BB folds.",
      "55.00",
    );
    await round(
      "Turn",
      ["Slot 4 unknown", "5", "Spades"],
      "UTG checks, I bet 30, UTG calls.",
      "115.00",
    );
    await round(
      "River",
      ["Slot 5 unknown", "8", "Hearts"],
      "UTG checks, I check back.",
      "115.00",
    );
    console.log(
      width,
      count,
      "interactions",
      Date.now() - start,
      "ms automated",
    );
    await expect(page.getByText("149.00", { exact: true })).toHaveCount(2);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: "test-results/text-" + width + ".png",
      fullPage: true,
    });
    if (width === 390) {
      await page
        .getByRole("button", { name: "Preflop", exact: true })
        .evaluate((e) =>
          window.scrollTo(
            0,
            e.getBoundingClientRect().top + window.scrollY - 60,
          ),
        );
      await page.screenshot({ path: "test-results/text-phone.png" });
    }
    await page.getByLabel(/off the table/).check();
    await page.getByLabel("Analyse through").selectOption("flop");
    await click("Analyse Hand");
    await expect(
      page.getByText("Study analysis", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Verified pot odds/).first()).toBeVisible();
    await expect(page.getByText(/Recorded through the flop/)).toBeVisible();
    await click("Back to draft");
    await click("Preflop");
    await page
      .getByLabel("Preflop actions")
      .fill("UTG opens 6, everyone folds");
    await click("Convert");
    await expect(page.getByText(/Conflict with later entries/)).toBeVisible();
    page.once("dialog", (d) => d.dismiss());
    await click("Confirm preflop");
    await click("Discard edits");
    await click("River");
    await expect(page.getByText("Pot 115.00")).toBeVisible();
    await click("Manual entry");
    await expect(
      page.getByRole("combobox", { name: "Actor" }).locator("option"),
    ).toHaveCount(3);
  });
}

test("recovers text and snapshots without adding to history or crossing accounts", async ({
  page,
  request,
}) => {
  await page.context().clearCookies();
  await registerTestUser(page, request, testEmail());
  await page.goto("/hand-lab");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByLabel("Default stack").fill("731");
  await page.getByLabel("Preflop actions").fill(pre);
  await page.reload();
  await expect(page.getByLabel("Preflop actions")).toHaveValue(pre);
  await click("Convert");
  await click("Edit UTG raise to 6");
  await expect(page.getByLabel("Preflop actions")).toHaveValue(/HJ fold/);
  await click("Convert");
  await click("Confirm preflop");
  await page.getByText(/Save, duplicate or reset/).click();
  await click("Duplicate");
  await page.getByLabel("Default stack").fill("125");
  await page.getByText(/Saved study hands/).click();
  page.on("dialog", (d) => d.accept());
  await click("Open copy");
  await expect(page.getByLabel("Default stack")).toHaveValue("731");
  await click("Delete saved");
  await click("Delete draft");
  await expect(page.getByLabel("Preflop actions")).toHaveValue("");
  await click("Save study hand");
  await page.goto("/hand-history");
  await expect(page.getByText(/No hands yet/)).toBeVisible();
  await page.context().clearCookies();
  await registerTestUser(page, request, testEmail());
  await page.goto("/hand-lab");
  await expect(page.getByLabel("Default stack")).toHaveValue("200");
  await expect(page.getByText(/Saved study hands/)).toHaveCount(0);
});

for (const width of [1440, 390]) {
  test("dictation appends, reviews and stops at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript((prefix) => {
      class MockSpeech {
        onresult!: (e: unknown) => void;
        onerror!: (e: unknown) => void;
        onend!: () => void;
        start() {
          document.body.dataset.started = "yes";
          window.addEventListener("mockSpeech", (e) => {
            const { words, error, final } = (e as CustomEvent).detail;
            if (error) this.onerror({ error });
            else
              this.onresult({
                results: [{ isFinal: final, 0: { transcript: words } }],
              });
          });
        }
        stop() {
          this.onend();
        }
        abort() {
          document.body.dataset.aborted = "yes";
        }
      }
      Object.assign(window, {
        SpeechRecognition: prefix ? undefined : MockSpeech,
        webkitSpeechRecognition: prefix ? MockSpeech : undefined,
      });
    }, width === 390);
    const overview = await page.goto("/");
    expect(overview?.headers()["permissions-policy"]).toContain(
      "microphone=()",
    );
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    if (width === 390) await button("Open navigation").click();
    const [lab] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().resourceType() === "document" &&
          r.url().endsWith("/hand-lab"),
      ),
      page.getByRole("link", { name: "Hand Lab", exact: true }).click(),
    ]);
    expect(lab.headers()["permissions-policy"]).toContain("microphone=(self)");
    const field = page.getByRole("textbox", { name: "Preflop actions" });
    const send = (words: string, final = true, error = "") =>
      page.evaluate(
        (detail) => {
          window.dispatchEvent(new CustomEvent("mockSpeech", { detail }));
        },
        { words, final, error },
      );
    const start = button("Start dictation"),
      stop = button("Stop dictation");
    await expect(start).toBeVisible();
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-started",
      "yes",
    );
    await field.fill("UTG raises to 6,");
    await start.click();
    await send("cut off calls", false);
    await expect(page.getByText(/Listening.*cut off/)).toBeVisible();
    await expect(field).toHaveValue("UTG raises to 6,");
    await expect(button("Convert")).toBeDisabled();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: "test-results/voice-" + width + ".png",
      fullPage: true,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await send("cut off calls");
    await send("cut off calls");
    await stop.click();
    await start.click();
    await send("I call, big blind calls, everyone else folds.");
    await stop.click();
    await expect(field).toHaveValue(
      "UTG raises to 6,\ncut off calls\nI call, big blind calls, everyone else folds.",
    );
    await field.fill((await field.inputValue()).replace("6", "six"));
    await button("Convert").click();
    await expect(page.getByText("Preview pot 25.00")).toBeVisible();
    await expect(field).toHaveValue(/six/);
    await button("Confirm preflop").click();
    await start.click();
    await button("Preflop").click();
    await expect(page.locator("body")).toHaveAttribute("data-aborted", "yes");
    await send("stale");
    await expect(field).not.toHaveValue(/stale/);
    const prior = await field.inputValue();
    await start.click();
    for (const [code, msg] of [
      ["not-allowed", "permission denied"],
      ["network", "network unavailable"],
      ["no-speech", "No speech detected"],
      ["aborted", "interrupted"],
    ]) {
      await send("", true, code);
      await expect(page.getByText(new RegExp(msg))).toBeVisible();
      await expect(field).toHaveValue(prior);
      await button("Retry dictation").click();
    }
    await stop.click();
  });
}
test("unsupported speech still permits typing", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, {
      SpeechRecognition: undefined,
      webkitSpeechRecognition: undefined,
    });
  });
  await page.goto("/hand-lab");
  await expect(page.getByText(/keyboard dictation/)).toBeVisible();
  await page.getByLabel("Preflop actions").fill(pre);
  await page.getByRole("button", { name: "Convert" }).click();
  await expect(page.getByText("Preview pot 25.00")).toBeVisible();
});

test("natural street assumptions, correction, recovery and checkpoint boundaries", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Open navigation");
  await page.getByRole("link", { name: "Hand Lab", exact: true }).click();
  await expect(
    page.getByText(/Browser speech unavailable|Start dictation/).first(),
  ).toBeVisible();
  const play = async (round: string, line: string, pot: string) => {
    await page.getByRole("textbox", { name: round + " actions" }).fill(line);
    await click("Convert");
    await expect(
      page.getByText("Preview pot " + pot + ".00", { exact: true }),
    ).toBeVisible();
    await click("Confirm " + round.toLowerCase());
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  };
  await play(
    "Preflop",
    "Two limpers. I make it 10, BB raises to 30. Everyone folds, I call with JTs.",
    "65",
  );
  await play("Flop", "Flop king seven four rainbow, he bets 25 I call", "115");
  await play("Turn", "Turn is eight, villain bets 50, I fold", "115");
  await page.reload();
  await expect(page.getByText("Local draft restored.")).toBeVisible();
  await page.getByText(/^Assumptions \(/).click();
  await expect(page.getByText(/unnamed limper/)).toBeVisible();
  await play("Turn", "The turn was a club", "115");
  await expect(page.getByRole("button", { name: /Slot 4 8♣/ })).toBeVisible();
  await play("Turn", "There were three limpers, not two", "117");
  await click("Undo");
  await expect(page.getByText("Pot 115.00", { exact: true })).toBeVisible();
  await page.getByLabel(/off the table/).check();
  await page.getByLabel("Analyse through").selectOption("flop");
  await click("Analyse Hand");
  const notes = page
    .locator("section")
    .filter({ hasText: "Assumptions at this checkpoint" })
    .last();
  await expect(notes).toContainText("unnamed limper");
  await expect(notes).toContainText("flop suits assigned");
  await expect(notes).not.toContainText(/turn|8♣/);
});
