import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { registerTestUser, testEmail } from "./auth-mail";
import { readArchive } from "../../src/application/poker/archive/format";
import {
  emptySettings,
  emptyDraft,
} from "../../src/application/poker/live/model";

const origin = "http://127.0.0.1:3100";
const headers = { origin };
async function post(request: APIRequestContext, url: string, data: unknown) {
  const result = await request.post(url, { headers, data });
  expect(result.ok(), await result.text()).toBe(true);
  return result.json();
}

async function importText(
  request: APIRequestContext,
  filename: string,
  text: string,
) {
  const id = randomUUID(),
    data = Buffer.from(text);
  await post(request, "/api/hand-imports", {
    id,
    attested: true,
    files: [
      {
        name: filename,
        size: data.length,
        sha256: createHash("sha256").update(data).digest("hex"),
      },
    ],
  });
  const uploaded = await request.put(`/api/hand-imports/${id}?file=0`, {
    data,
    headers: { origin, "Content-Type": "text/plain" },
  });
  expect(uploaded.ok(), await uploaded.text()).toBe(true);
  const batch = await post(request, `/api/hand-imports/${id}`, {});
  expect(batch.status).toMatch(/^complete/);
}

const fixture = (name: string) =>
  readFileSync(`src/application/poker/parsing/fixtures/${name}.txt`, "utf8");

test("downloads a mobile backup and restores an isolated account without duplicating canonical or financial records", async ({
  browser,
  request,
}) => {
  test.setTimeout(90_000);
  const source = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
  });
  const target = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
  });
  const original = await source.newPage(),
    restored = await target.newPage();
  try {
    await registerTestUser(original, request, testEmail());
    await registerTestUser(restored, request, testEmail());
    const native = "archive-" + randomUUID();
    const cashText = fixture("six-max").replace("SYN-six", native);
    await importText(original.request, "cash-history.txt", cashText);
    await importText(
      original.request,
      "tournament-history.txt",
      fixture("tournament-runouts"),
    );
    await importText(
      original.request,
      "additional-source.txt",
      cashText.replace("Érable", "Independent archive fixture"),
    );
    await original.goto("/hand-history?q=" + native);
    await original
      .locator("a[href^='/hand-history/']")
      .filter({ hasText: "2026" })
      .filter({ visible: true })
      .click();
    await original
      .getByRole("link", { name: "Inspect conflicting source" })
      .click();
    await original
      .getByRole("button", { name: "Accept validated alternative" })
      .click();
    await expect(
      original.getByRole("link", { name: "Revision 2" }),
    ).toBeVisible();

    const [cash] = await post(original.request, "/api/live-poker", {
      action: "start",
      request: randomUUID(),
      mode: "cash",
      values: {
        ...emptySettings,
        venue: "Archive CAD cash",
        initial: "200.10",
      },
    });
    const liveHand = randomUUID();
    await post(original.request, "/api/live-poker", {
      action: "save",
      session: cash.id,
      request: randomUUID(),
      version: cash.version,
      hand: liveHand,
      expected: null,
      values: {
        ...emptyDraft(),
        position: "BTN",
        hole: ["As", null],
        notes: "Synthetic selective log",
        tags: ["Review later"],
        net: "10.05",
      },
    });
    const [currentCash] = await post(original.request, "/api/live-poker", {
      action: "buy-in",
      session: cash.id,
      request: randomUUID(),
      version: cash.version,
      amount: "25.20",
    });
    await post(original.request, "/api/live-poker", {
      action: "end",
      session: cash.id,
      request: randomUUID(),
      version: currentCash.version,
      values: { cashOut: "221.35", expenses: "1.02", additional: ["25.20"] },
    });

    const [tournament] = await post(original.request, "/api/live-poker", {
      action: "start",
      request: randomUUID(),
      mode: "tournament",
      values: {
        ...emptySettings,
        venue: "Archive USD tournament",
        currency: "USD",
        initial: "110.00",
        startingStack: "20000",
      },
    });
    const [currentTournament] = await post(
      original.request,
      "/api/live-poker",
      {
        action: "buy-in",
        session: tournament.id,
        request: randomUUID(),
        version: tournament.version,
        amount: "100.00",
      },
    );
    await post(original.request, "/api/live-poker", {
      action: "end",
      session: tournament.id,
      request: randomUUID(),
      version: currentTournament.version,
      values: {
        payout: "400.25",
        fees: "5.10",
        bounties: "25.00",
        additional: ["100.00"],
      },
    });
    const manualId = randomUUID();
    await post(original.request, "/api/hand-library", {
      action: "build",
      id: manualId,
      expected: null,
      draft: {
        mode: "cash",
        currency: "EUR",
        scale: 2,
        capacity: 2,
        button: 1,
        hero: 2,
        small: "0.50",
        big: "1.00",
        ante: "",
        occurred: "2026-01-14T20:00",
        complete: true,
        seats: [
          {
            index: 1,
            alias: "Manual One",
            start: "100",
            end: "99.50",
            cards: [null, null],
          },
          {
            index: 2,
            alias: "Manual Two",
            start: "100",
            end: "100.50",
            cards: ["Ac", "Kh"],
          },
        ],
        board: [],
        actions: [
          {
            street: "preflop",
            seat: 1,
            kind: "small_blind",
            amount: "0.50",
          },
          {
            street: "preflop",
            seat: 2,
            kind: "big_blind",
            amount: "1.00",
          },
          { street: "preflop", seat: 1, kind: "fold" },
          { street: "preflop", seat: 2, kind: "return", amount: "0.50" },
        ],
        pots: [
          {
            gross: "1.00",
            rake: "0",
            fees: "0",
            eligible: [2],
            awards: [{ seat: 2, runout: 0, amount: "1.00" }],
          },
        ],
      },
    });

    await post(original.request, "/api/hand-library", {
      action: "note",
      id: manualId,
      note: "Archive round-trip note",
      tags: ["Review later"],
    });
    const cashHistory = await original.request.get(
      "/api/live-poker?session=" + cash.id,
    );
    const cashRevision = (await cashHistory.json()).hands[0].revision;
    await post(original.request, "/api/hand-study", {
      action: "observation",
      hand: liveHand,
      revision: cashRevision,
      street: "preflop",
      note: "Private archive study annotation",
    });
    await post(original.request, "/api/hand-study", {
      action: "review",
      hand: liveHand,
      revision: cashRevision,
      reviewed: true,
    });
    await original.goto("/settings");
    await original.getByRole("button", { name: "Prepare backup" }).click();
    await expect(
      original.getByText("Your backup is ready to download."),
    ).toBeVisible({ timeout: 30000 });
    const download = original.waitForEvent("download");
    await original
      .getByRole("link", { name: "Download backup", exact: true })
      .click();
    const saved = await download;
    expect(saved.suggestedFilename()).toMatch(
      /^PokerIQ-backup-\d{4}-\d{2}-\d{2}\.zip$/,
    );
    const bytes = readFileSync((await saved.path())!);
    const archive = await readArchive(bytes);
    expect(archive.manifest.categories.hands).toBe(4);
    expect(archive.manifest.categories.hand_study_notes).toBe(1);
    expect(archive.manifest.categories.hand_study_reviews).toBe(1);
    expect(archive.manifest.categories.hand_revisions).toBe(5);
    expect(archive.manifest.artifacts).toHaveLength(3);
    expect(archive.data.live_hand_observations[0].coverage).toBe(
      "selective_live_hand",
    );
    expect(
      archive.data.hand_revisions.some(
        (revision) =>
          revision.currency === "EUR" &&
          revision.origin === "manual" &&
          revision.status === "complete",
      ),
    ).toBe(true);

    async function performRestore() {
      await restored.goto("/settings");
      await restored.getByLabel("Backup ZIP").setInputFiles({
        name: saved.suggestedFilename(),
        mimeType: "application/zip",
        buffer: bytes,
      });
      await restored
        .getByRole("button", { name: "Validate archive", exact: true })
        .click();
      await expect(
        restored.getByRole("button", { name: "Confirm restore" }),
      ).toBeVisible({ timeout: 30000 });
      await restored.getByRole("button", { name: "Confirm restore" }).click();
      await expect(
        restored.getByText(
          "Restore finished. Review any skipped records below.",
        ),
      ).toBeVisible({ timeout: 30000 });
      await expect(
        restored.getByText(/0 conflicts · 0 missing dependencies · 0 invalid/),
      ).toBeVisible();
    }
    await performRestore();
    const restoredJob = await restored.request.get("/api/archives");
    const recent = await restoredJob.json();
    const denied = await original.request.get(
      "/api/archives?job=" + recent[0].id,
    );
    expect(denied.status()).toBe(404);
    const targetExport = await post(restored.request, "/api/archives", {
      action: "export",
      originals: true,
    });
    const savedTarget = await restored.request.get(targetExport.download);
    expect(savedTarget.ok()).toBe(true);
    const targetArchive = await readArchive(await savedTarget.body());
    expect(targetArchive.manifest.categories).toEqual(
      archive.manifest.categories,
    );
    expect(targetArchive.manifest.artifacts.toSorted()).toEqual(
      archive.manifest.artifacts.toSorted(),
    );
    const revisions = (data: typeof archive.data) =>
      data.hands
        .map((hand) => {
          const history = data.hand_revisions.filter(
            (revision) => revision.hand_id === hand.id,
          );
          const active = history.find(
            (revision) => revision.id === hand.active_revision_id,
          );
          return [
            hand.namespace,
            hand.native_hand_id,
            active?.revision_no,
            active?.status,
            active?.currency,
            history.length,
          ];
        })
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    expect(revisions(targetArchive.data)).toEqual(revisions(archive.data));
    expect(targetArchive.data.hand_study_notes[0].body).toBe(
      "Private archive study annotation",
    );
    expect(targetArchive.data.live_hand_observations[0].coverage).toBe(
      "selective_live_hand",
    );
    expect(targetArchive.data.user_notes[0].tags).toEqual(["Review later"]);
    await restored.goto("/hand-history?q=" + native);
    await expect(restored.getByText("1 hand", { exact: true })).toBeVisible();
    await restored
      .locator("a[href^='/hand-history/']")
      .filter({ hasText: "2026" })
      .filter({ visible: true })
      .click();
    await expect(
      restored.getByRole("link", { name: "Revision 1", exact: true }),
    ).toBeVisible();

    const before = await original.request.get(
      "/api/archives?csv=financial-transactions",
    );
    const after = await restored.request.get(
      "/api/archives?csv=financial-transactions",
    );
    expect(before.ok() && after.ok()).toBe(true);
    const logical = (text: string) =>
      text
        .trim()
        .split("\r\n")
        .slice(1)
        .map((line) => line.replace(/"[a-f0-9-]{36}"/, "portable"))
        .sort();
    const ledger = await after.text();
    expect(logical(ledger)).toEqual(logical(await before.text()));
    expect(ledger).toContain('"CAD","2","20010"');
    expect(ledger).toContain('"USD","2","40025"');
    expect(ledger).toContain('"USD","2","10000"');
    await performRestore();
    const twice = await restored.request.get(
      "/api/archives?csv=financial-transactions",
    );
    expect(logical(await twice.text())).toEqual(logical(await before.text()));

    for (const url of ["/api/statistics", "/api/statistics?version=advanced"]) {
      const a = await post(original.request, url, {});
      const b = await post(restored.request, url, {});
      expect(b.failed).toBe(0);
      expect(b.saved).toBe(a.saved);
    }
    await original.goto("/statistics?view=evidence");
    await restored.goto("/statistics?view=evidence");
    const vpip = (page: typeof restored) =>
      page.getByText("VPIP", { exact: true }).locator("../..");
    expect(await vpip(restored).textContent()).toBe(
      await vpip(original).textContent(),
    );
    const cbet = (page: typeof restored) =>
      page
        .getByText("Continuation bet · flop", { exact: true })
        .locator("../..");
    expect(await cbet(restored).textContent()).toBe(
      await cbet(original).textContent(),
    );
    expect(
      await restored.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  } finally {
    await source.close();
    await target.close();
  }
});
