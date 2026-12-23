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
    await page.goto("/hand-lab");
    await page.getByLabel(/off the table/).check();
    await page.getByRole("button", { name: "Analyse Hand" }).click();
    await expect(
      page.getByText(/requires an inactive live logger/),
    ).toBeVisible();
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

    await page.getByRole("link", { name: "Analyse Hand", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Historical hand analysis" }),
    ).toBeVisible();
    await page.goto("/hand-replayer?hand=" + hand);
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

test("keeps canonical betting order clockwise on screen and shows the same amounts on seats and timeline", async ({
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
  const page = await context.newPage();
  const headers = { origin: "http://127.0.0.1:3100" };
  const shots =
    browserName === "chromium"
      ? process.env.POKERIQ_REPLAY_SEAT_SHOTS
      : undefined;
  const table = page.getByLabel("Poker table");
  const seat = (index: number) => table.locator(`[data-seat="${index}"]`);
  const selected = page.locator('button[aria-current="step"]');
  const next = page.getByRole("button", { name: "Next action", exact: true });

  async function assertAction(index: number, label: string, nextSeat?: number) {
    const player = seat(index);
    await expect(player).toHaveAttribute("data-last-actor", "true");
    await expect(player.locator("[data-seat-action]")).toHaveText(label);
    await expect(selected.locator("[data-action-label]")).toHaveText(label);
    if (nextSeat !== undefined)
      await expect(seat(nextSeat)).toHaveAttribute("data-next-actor", "true");
  }

  async function clockwise(indices: number[]) {
    await expect(table.locator("[data-seat]")).toHaveCount(indices.length);
    await expect(seat(indices[0])).toHaveAttribute("data-hero", "true");
    const layout = await table.evaluate((node) => {
      const table = node.getBoundingClientRect();
      const x = table.x + table.width / 2;
      const y = table.y + table.height / 2;
      return Array.from(node.querySelectorAll<HTMLElement>("[data-seat]")).map(
        (item) => {
          const rect = item.getBoundingClientRect();
          const dx = rect.x + rect.width / 2 - x;
          const dy = rect.y + rect.height / 2 - y;
          const angle =
            Math.abs(dx) < 1 && dy > 0
              ? 0
              : (Math.atan2(-dx, dy) + 2 * Math.PI) % (2 * Math.PI);
          return { seat: Number(item.dataset.seat), dy, angle };
        },
      );
    });
    expect(
      layout.sort((a, b) => a.angle - b.angle).map((row) => row.seat),
    ).toEqual(indices);
    expect(layout[0].dy).toBeGreaterThan(0);
  }

  async function assertNoOverlap() {
    expect(
      await table.evaluate((node) => {
        const actor = node.querySelector("[data-seat-action]")!;
        const panel = actor.closest("[data-seat]")!;
        const label = actor.getBoundingClientRect();
        const table = node.getBoundingClientRect();
        const targets = Array.from(
          node.querySelectorAll(
            "[data-seat], [aria-label='Community cards'], [aria-label$='hole cards'], [aria-label$='stack']",
          ),
        );
        const intersects = (a: DOMRect, b: DOMRect) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        return {
          outside:
            label.top < table.top ||
            label.bottom > table.bottom ||
            label.left < table.left ||
            label.right > table.right,
          overlaps: targets
            .filter(
              (target) =>
                target !== panel &&
                intersects(label, target.getBoundingClientRect()),
            )
            .map(
              (target) =>
                target.getAttribute("data-seat") ??
                target.getAttribute("aria-label"),
            ),
        };
      }),
    ).toEqual({ outside: false, overlaps: [] });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(page.viewportSize()!.width);
  }

  try {
    await registerTestUser(page, request, testEmail());
    const fixture = (name: string) =>
      readFileSync(
        "src/application/poker/parsing/fixtures/" + name + ".txt",
        "utf8",
      ).trim();
    const histories = [
      [
        "replay-pokercraft.txt",
        [
          fixture("six-max"),
          fixture("tournament-runouts"),
          readFileSync("tests/e2e/fixtures/replay-nine-max.txt", "utf8"),
        ].join("\n\n"),
      ],
      [
        "replay-synthetic.txt",
        fixture("variance-flop")
          .replace("variance-flop", "replay-heads-up")
          .replace("STAKES\t1\t2", "STAKES\t0.50\t1")
          .replace("small_blind\t1", "small_blind\t0.50")
          .replace("big_blind\t2", "big_blind\t1")
          .replace("call\t1\t?", "call\t0.50\t?")
          .replaceAll("\t98\t", "\t99\t"),
      ],
    ];
    const contents = histories.map(([name, raw]) => {
      const bytes = Buffer.from(raw);
      return {
        name,
        bytes,
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    });
    const id = randomUUID();
    const batch = "/api/hand-imports/" + id;
    const staged = await page.request.post("/api/hand-imports", {
      headers,
      data: {
        id,
        attested: true,
        files: contents.map(({ name, size, sha256 }) => ({
          name,
          size,
          sha256,
        })),
      },
    });
    expect(staged.ok(), await staged.text()).toBe(true);
    for (const [index, file] of contents.entries()) {
      const upload = await page.request.put(batch + "?file=" + index, {
        headers: { ...headers, "Content-Type": "text/plain" },
        data: file.bytes,
      });
      expect(upload.ok(), await upload.text()).toBe(true);
    }
    for (let pass = 0; pass < 3; pass++) {
      const imported = await page.request.post(batch, { headers });
      expect(imported.ok(), await imported.text()).toBe(true);
    }
    async function open(native: string) {
      await page.goto("/hand-replayer?queue=library&select=1&q=" + native);
      await expect(table).toBeVisible();
    }

    await open("SYN-six");
    await clockwise([1, 2, 3, 4, 5, 6]);
    await expect(seat(1).getByLabel("Dealer button")).toBeVisible();
    await next.click();
    await assertAction(2, "Small blind $0.50");
    await next.click();
    await assertAction(3, "Big blind $1.00", 4);
    for (const [actor, nextActor] of [
      [4, 5],
      [5, 6],
      [6, 1],
    ]) {
      await next.click();
      await assertAction(actor, "Fold", nextActor);
    }
    await next.click();
    await assertAction(1, "Raise to $3.00", 2);
    if (shots) await table.screenshot({ path: shots + "/after-desktop.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    if (shots) await table.screenshot({ path: shots + "/after-mobile.png" });
    await assertNoOverlap();
    await next.click();
    await assertAction(2, "Fold", 3);
    await next.click();
    await assertAction(3, "Call $2.00");
    await expect(seat(2).getByText("Folded", { exact: true })).toBeVisible();

    await open("replay-heads-up");
    await clockwise([1, 2]);
    await expect(seat(1).getByText("BTN/SB", { exact: true })).toBeVisible();
    await expect(seat(1).getByLabel("Dealer button")).toBeVisible();
    for (let turn = 0; turn < 3; turn++) await next.click();
    await assertAction(1, "Call $0.50", 2);
    await next.click();
    await assertAction(2, "Check");
    await next.click();
    await expect(seat(2)).toHaveAttribute("data-next-actor", "true");
    await next.click();
    await assertAction(2, "All-in bet $99.00", 1);
    await next.click();
    await assertAction(1, "All-in call $99.00");
    await expect(seat(2).getByText("All-in", { exact: true })).toBeVisible();

    await open("SYN-replay-nine");
    await clockwise([5, 6, 7, 8, 9, 1, 3, 4]);
    await expect(seat(2)).toHaveCount(0);
    await expect(
      seat(4).getByText("Sitting out", { exact: true }),
    ).toBeVisible();
    await expect(seat(1).getByLabel("Dealer button")).toBeVisible();
    await expect(seat(3).getByText("SB", { exact: true })).toBeVisible();
    await expect(seat(5).getByText("BB", { exact: true })).toBeVisible();
    await next.click();
    await next.click();
    await expect(seat(6)).toHaveAttribute("data-next-actor", "true");
    await next.click();
    await assertAction(6, "Raise to $3.00", 7);
    await next.click();
    await assertAction(7, "Raise to $9.00", 8);
    for (const [actor, nextActor] of [
      [8, 9],
      [9, 1],
      [1, 3],
      [3, 5],
    ]) {
      await next.click();
      await assertAction(actor, "Fold", nextActor);
    }
    await next.click();
    await assertAction(5, "Call $8.00", 6);
    await next.click();
    await assertAction(6, "Call $6.00");
    await page.getByRole("button", { name: /^flop$/i }).click();
    await expect(seat(5)).toHaveAttribute("data-next-actor", "true");
    await next.click();
    await assertAction(5, "Check", 6);
    await next.click();
    await assertAction(6, "Check", 7);
    await next.click();
    await assertAction(7, "Bet $10.00", 5);
    await page.setViewportSize({ width: 320, height: 800 });
    await assertNoOverlap();
    await page.getByRole("button", { name: "Toggle color theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await assertNoOverlap();
    await page.setViewportSize({ width: 390, height: 844 });
    if (shots) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await table.screenshot({ path: shots + "/after-nine-max-light.png" });
    }

    await open("SYN-tour");
    await page
      .getByRole("button", { name: /All-in raise to 290 chips/ })
      .click();
    await assertAction(2, "All-in raise to 290 chips", 3);
    await expect(selected).toContainText("Added 240 chips");
    await assertNoOverlap();
    if (shots)
      await table.screenshot({ path: shots + "/after-tournament-light.png" });
  } finally {
    await context.close();
  }
});
