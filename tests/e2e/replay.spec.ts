import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { registerTestUser, testEmail } from "./auth-mail";
import { emptyDraft } from "../../src/application/poker/live/model";

test("reviews filtered hands, seeks exactly and records private revision notes", async ({
  browser,
  browserName,
  request,
}) => {
  test.setTimeout(90000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    storageState: { cookies: [], origins: [] },
  });
  const other = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const origin = "http://127.0.0.1:3100";
  const shots = process.env.POKERIQ_REPLAY_SHOTS;
  try {
    await registerTestUser(page, request, testEmail());
    async function post(url: string, data?: unknown) {
      const response = await page.request.post(url, {
        headers: { origin },
        data,
      });
      expect(response.ok(), await response.text()).toBe(true);
      return response.json();
    }
    const id = randomUUID();
    const fixture = (name: string) =>
      readFileSync(
        "src/application/poker/parsing/fixtures/" + name + ".txt",
        "utf8",
      ).trim();
    const bytes = Buffer.from(
      fixture("six-max") + "\n\n" + fixture("tournament-runouts") + "\n",
    );
    await post("/api/hand-imports", {
      id,
      attested: true,
      files: [
        {
          name: "replay-samples.txt",
          size: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        },
      ],
    });
    const upload = await page.request.put(
      "/api/hand-imports/" + id + "?file=0",
      { headers: { origin, "Content-Type": "text/plain" }, data: bytes },
    );
    expect(upload.ok(), await upload.text()).toBe(true);
    await post("/api/hand-imports/" + id);
    await post("/api/statistics");
    await post("/api/statistics?version=advanced");
    await page.goto("/hand-history?mode=cash");
    await page.getByRole("link", { name: "Review matching hands" }).click();
    await expect(page.getByText(/1 matching hands/)).toBeVisible();
    const started = performance.now();
    await page.getByRole("link", { name: "Replay hand", exact: true }).click();
    await expect(page.getByLabel("Poker table")).toBeVisible();
    console.log(
      "Replay initial",
      browserName,
      (performance.now() - started).toFixed(0),
      "ms",
    );
    await expect(page.getByLabel("Pot", { exact: true })).toHaveText(
      "0.00 USD",
    );
    await page
      .getByRole("button", { name: "Next action", exact: true })
      .click();
    await expect(page.getByLabel("Pot", { exact: true })).toHaveText(
      "0.50 USD",
    );
    const workspace = page.locator('[aria-label="Hand playback workspace"]');
    await workspace.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByLabel("Pot", { exact: true })).toHaveText(
      "1.50 USD",
    );
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByLabel("Pot", { exact: true })).toHaveText(
      "0.50 USD",
    );
    await page.keyboard.press("Home");
    await expect(page.getByLabel("Pot", { exact: true })).toHaveText(
      "0.00 USD",
    );
    await page.keyboard.press("Space");
    await expect(
      page.getByRole("button", { name: "Pause", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page
      .locator("select")
      .filter({ has: page.getByRole("option", { name: "4×", exact: true }) })
      .selectOption("4");
    await page.getByRole("button", { name: /^flop$/i }).click();
    await expect(
      page.getByLabel("Community cards").getByLabel("2 of hearts"),
    ).toBeVisible();
    await expect(page.locator('button[aria-current="step"]')).toContainText(
      "Deal flop",
    );
    const seek = performance.now();
    await workspace.focus();
    await page.keyboard.press("End");
    await expect(
      page.getByRole("heading", { name: "Final settlement" }),
    ).toBeVisible();
    console.log(
      "Replay seek",
      browserName,
      (performance.now() - seek).toFixed(0),
      "ms",
    );
    await page
      .locator("select")
      .filter({
        has: page.getByRole("option", {
          name: "Full recorded information",
          exact: true,
        }),
      })
      .selectOption("full");
    await expect(
      page.getByText(/unavailable during the original decision/),
    ).toBeVisible();
    await page.getByLabel("Four-color deck").check();
    const address = page.url();
    await page.evaluate(() => window.scrollTo(0, 0));
    if (shots)
      await page.screenshot({
        path: `${shots}/replay-${browserName}-desktop.png`,
        fullPage: true,
      });
    await page.getByRole("button", { name: /^flop$/i }).click();
    await page.getByLabel("Observation applies to").selectOption("event");
    await page
      .getByLabel("Observation", { exact: true })
      .fill("Review this recorded flop.");
    await page.getByRole("button", { name: "Save observation" }).click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    await page
      .getByLabel("Whole-hand notes")
      .fill("Post-session review fixture");
    await page.getByLabel("Whole-hand notes").press("Home");
    await expect(page.locator('button[aria-current="step"]')).toContainText(
      "Deal flop",
    );
    await page
      .getByRole("button", { name: "Review later", exact: true })
      .click();
    await page.getByLabel("Custom tag").fill("Replay fixture");
    await page.getByRole("button", { name: "Add tag", exact: true }).click();
    await page
      .getByRole("button", { name: "Save hand notes and tags" })
      .click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    await page
      .getByRole("button", { name: "Mark reviewed", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Mark unreviewed", exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Mark unreviewed", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Whole-hand notes")).toHaveValue(
      "Post-session review fixture",
    );
    await page.getByText(/Recorded observations \(1\)/).click();
    await expect(
      page.getByText("Review this recorded flop.", { exact: true }),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(address);
    await expect(page.getByLabel("Poker table")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await page.getByText("Action timeline", { exact: true }).click();
    await expect(
      page.locator("details").filter({ hasText: "Action timeline" }),
    ).not.toHaveAttribute("open");
    await page.evaluate(() => window.scrollTo(0, 0));
    if (shots)
      await page.screenshot({
        path: `${shots}/replay-${browserName}-mobile.png`,
        fullPage: true,
      });
    await page.goto(
      "/hand-replayer?reviewState=reviewed&review=1&tag=Replay+fixture",
    );
    await expect(page.getByText("1 matching hands · 1 reviewed")).toBeVisible();

    await page.goto("/hand-replayer?queue=study&player=hero&mode=cash");
    await expect(page.getByText(/1 matching hands/)).toBeVisible();
    await page.goto(
      "/hand-replayer?queue=stats&metric=pfr&bucket=numerator&mode=cash",
    );
    await expect(
      page.getByRole("link", { name: "Replay hand", exact: true }),
    ).toBeVisible();
    await page.goto("/hand-replayer?select=1&index=0");
    await page.getByRole("link", { name: "Next hand", exact: true }).click();
    await expect(page.getByText(/Hand 2 of 2/)).toBeVisible();
    await page
      .getByRole("link", { name: "Previous hand", exact: true })
      .click();
    await expect(page.getByText(/Hand 1 of 2/)).toBeVisible();

    const [session] = await post("/api/live-poker", {
      action: "start",
      mode: "cash",
      request: randomUUID(),
      values: {
        venue: "Replay partial room",
        currency: "CAD",
        scale: 2,
        initial: "200",
      },
    });
    const hand = randomUUID();
    await post("/api/live-poker", {
      action: "save",
      request: randomUUID(),
      session: session.id,
      version: session.version,
      hand,
      expected: null,
      values: { ...emptyDraft(), position: "BTN", net: "65" },
    });
    await page.goto("/hand-replayer?analysis=1&hand=" + hand);
    await expect(
      page.getByRole("heading", { name: "Hand unavailable for review" }),
    ).toBeVisible();
    await post("/api/live-poker", {
      action: "end",
      request: randomUUID(),
      session: session.id,
      version: session.version,
      values: {},
    });
    await page.goto("/hand-replayer?hand=" + hand);
    await expect(
      page.getByText("Partial record", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "End", exact: true }).click();
    await expect(page.getByLabel("Pot", { exact: true })).toHaveText(
      "Unavailable",
    );
    await expect(page.getByText(/Reported result 65.00/)).toBeVisible();

    const updates = await page.request.get(
      "/api/live-poker?session=" + session.id,
    );
    const oldRevision = (await updates.json()).hands[0].revision;
    await post("/api/hand-study", {
      action: "observation",
      hand,
      revision: oldRevision,
      street: "preflop",
      note: "Recorded on the original revision.",
    });
    await post("/api/hand-study", {
      action: "review",
      hand,
      revision: oldRevision,
      reviewed: true,
    });
    const edited = await post("/api/live-poker", {
      action: "save",
      request: randomUUID(),
      session: session.id,
      version: session.version,
      hand,
      expected: oldRevision,
      values: { ...emptyDraft(), position: "BTN", net: "66" },
    });
    await page.goto("/hand-replayer?queue=session&session=" + session.id);
    await page.getByRole("link", { name: "Replay hand", exact: true }).click();
    await expect(page).toHaveURL(/[?&]select=1/);
    const stale = page.url();
    await expect(
      page.getByRole("button", { name: "Mark reviewed", exact: true }),
    ).toBeVisible();
    await page.getByText(/Recorded observations \(1\)/).click();
    await expect(page.getByText(/preflop · Older revision/)).toBeVisible();
    await page.getByRole("link", { name: "Revision 1", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Mark unreviewed", exact: true }),
    ).toBeVisible();
    const foreign = await other.newPage();
    await registerTestUser(foreign, request, testEmail());
    await foreign.goto("/hand-replayer?hand=" + hand);
    await expect(
      foreign.getByRole("heading", { name: "Hand unavailable for review" }),
    ).toBeVisible();
    await post("/api/hand-library", {
      action: "delete",
      confirm: "DELETE",
      id: hand,
      expected: edited.hands[0].revision,
    });
    await page.goto(stale);
    await expect(
      page.getByRole("heading", { name: "Hand unavailable for review" }),
    ).toBeVisible();
  } finally {
    await Promise.allSettled([context.close(), other.close()]);
  }
});

test("analyses Biggest Swings with verified evidence and returns to the filtered list", async ({
  browser,
  request,
}) => {
  test.setTimeout(105000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const origin = "http://127.0.0.1:3100";
  const headers = { origin };
  try {
    await registerTestUser(page, request, testEmail());
    const id = randomUUID();
    const raw = readFileSync(
      "src/application/poker/parsing/fixtures/variance-flop.txt",
      "utf8",
    );
    const bytes = Buffer.from(
      raw.trim() +
        "\n\n" +
        raw
          .replace("variance-flop", "review-loss")
          .replace("9d", "Jc")
          .replace("AWARD\tAlder", "AWARD\tBirch"),
    );
    const file = {
      name: "synthetic-review.txt",
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
    const batch = "/api/hand-imports/" + id;
    const manifest = await page.request.post("/api/hand-imports", {
      headers,
      data: { id, attested: true, files: [file] },
    });
    expect(manifest.ok(), await manifest.text()).toBe(true);
    const upload = await page.request.put(batch + "?file=0", {
      headers: { ...headers, "Content-Type": "text/plain" },
      data: bytes,
    });
    expect(upload.ok(), await upload.text()).toBe(true);
    for (const path of [batch, "/api/statistics"]) {
      const response = await page.request.post(path, { headers });
      expect(response.ok(), await response.text()).toBe(true);
    }
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/leak-analysis?mode=cash&from=2026-01-01&to=2026-01-31");
    await page
      .getByRole("link", {
        name: /Review hands · Review hands with large net swings/,
      })
      .click();
    await expect(
      page.getByRole("heading", { name: "Review hands with large net swings" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Analyse Hand", exact: true }),
    ).toHaveCount(2);
    await page
      .getByRole("link", { name: "Replay", exact: true })
      .first()
      .click();
    await expect(page.getByLabel("Poker table")).toBeVisible();
    await page.getByRole("link", { name: "Analyse Hand", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Historical hand analysis" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Street-by-street review" }),
    ).toBeVisible();
    await expect(page.getByText(/Required equity 49\.0000%/)).toBeVisible();
    const shots = process.env.POKERIQ_HAND_REVIEW_SHOTS;
    if (shots)
      await page.screenshot({ path: shots + "/review.png", fullPage: true });
    const theme = page.getByRole("button", { name: "Toggle color theme" });
    await theme.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    if (shots) await page.screenshot({ path: shots + "/light.png" });
    await theme.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page
      .getByRole("button", { name: "What equity did I need on the flop?" })
      .click();
    await expect(
      page.getByRole("log").getByText(/break-even pot share of 49/),
    ).toBeVisible();
    await page.getByLabel("Hypothetical pot share (%)").fill("60");
    await expect(page.getByText(/Conditional call EV 22\.0000/)).toBeVisible();
    await page
      .getByRole("button", { name: "Have I played similar hands before?" })
      .click();
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "Find similar hands" }).click();
    const matches = await popup;
    await expect(
      matches.getByRole("heading", { name: "Hand History" }),
    ).toBeVisible();
    await expect(matches.getByText("2 hands", { exact: true })).toBeVisible();
    await matches.close();
    await page.getByText("Optional Gemini demo · Synthetic hand").click();
    const demo = page.getByRole("button", { name: "Run synthetic demo" });
    await expect(demo).toBeDisabled();
    await page
      .getByRole("checkbox", {
        name: /I consent to sending the synthetic example/,
      })
      .check();
    await demo.click();
    await expect(
      page.getByText(
        "Gemini is unavailable. Private hand review and chat are available.",
        { exact: true },
      ),
    ).toBeVisible();
    if (shots) {
      await page
        .getByRole("heading", { name: "Ask about this hand" })
        .scrollIntoViewIfNeeded();
      await page.screenshot({ path: shots + "/chat.png" });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(390);
    if (shots) {
      await page
        .getByRole("heading", { name: "Historical hand analysis" })
        .scrollIntoViewIfNeeded();
      await page.screenshot({ path: shots + "/mobile.png" });
    }
    await page.getByRole("link", { name: "Next hand", exact: true }).click();
    await expect(page.getByText(/Hand 2 of 2/)).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Historical hand analysis" }),
    ).toBeVisible();
    await expect(page.getByRole("log")).toBeEmpty();
    await page.getByRole("link", { name: "Return to report" }).click();
    await expect(page).toHaveURL(/from=2026-01-01.*finding=large.*hands=1/);
    await expect(
      page.getByRole("link", { name: "Analyse Hand", exact: true }),
    ).toHaveCount(2);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
