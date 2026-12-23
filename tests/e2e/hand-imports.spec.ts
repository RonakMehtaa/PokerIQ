import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
} from "@playwright/test";
import type {
  BatchDetail,
  BatchSummary,
} from "../../src/application/poker/imports/model";
import { registerTestUser, testEmail } from "./auth-mail";
import { acceptanceHistory } from "../../src/application/poker/parsing/fixtures/acceptance";

const origin = "http://127.0.0.1:3100";
const supabase = "http://127.0.0.1:54321";
const api = "/api/hand-imports";
const fixture = (name: string) =>
  readFileSync(
    "src/application/poker/parsing/fixtures/" + name + ".txt",
    "utf8",
  );
const walk = (id: string) =>
  fixture("walk").replace("PokerIQ/1\twalk", "PokerIQ/1\t" + id);
const hash = (file: Buffer) => createHash("sha256").update(file).digest("hex");

async function assertOk(
  response: Awaited<ReturnType<APIRequestContext["get"]>>,
) {
  expect(response.ok(), await response.text()).toBe(true);
  return response;
}
async function start(
  request: APIRequestContext,
  content: Buffer,
  name = "batch.txt",
) {
  const id = randomUUID();
  await assertOk(
    await request.post(api, {
      headers: { origin },
      data: {
        id,
        attested: true,
        files: [{ name, size: content.length, sha256: hash(content) }],
      },
    }),
  );
  return id;
}
async function upload(request: APIRequestContext, id: string, content: Buffer) {
  return await assertOk(
    await request.put(api + "/" + id + "?file=0", {
      headers: { origin, "Content-Type": "text/plain" },
      data: content,
    }),
  );
}
async function step(
  request: APIRequestContext,
  id: string,
): Promise<BatchSummary> {
  const response = await assertOk(
    await request.post(api + "/" + id, { headers: { origin } }),
  );
  return (await response.json()) as BatchSummary;
}
async function complete(request: APIRequestContext, id: string) {
  let summary: BatchSummary | undefined;
  for (let i = 0; i < 15; i++) {
    summary = await step(request, id);
    if (!summary.files.some((file) => file.status === "processing"))
      return summary;
  }
  throw new Error("Import did not reach a terminal checkpoint.");
}

async function localToken(context: BrowserContext) {
  const matches = (await context.cookies())
    .filter((cookie) => /^sb-.*-auth-token(?:\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const value = matches.map((cookie) => cookie.value).join("");
  if (!value.startsWith("base64-"))
    throw new Error("Expected an authenticated local Supabase session.");
  const data = JSON.parse(
    Buffer.from(value.slice(7), "base64url").toString(),
  ) as { access_token: string };
  return data.access_token;
}

test("imports multiple files, shows useful diagnostics and downloads original bytes", async ({
  page,
}) => {
  const key = randomUUID();
  const cash = walk(key);
  const tour = fixture("tournament-runouts").replace(
    "SYN-tour",
    "SYN-tour-" + key,
  );
  const bad = fixture("four-bet").replace(
    "One\traise\t2.50",
    "One\traise\t2.00",
  );
  const partial = fixture("six-max")
    .replace("SYN-six", "SYN-six-" + key)
    .split("*** SUMMARY ***")[0];
  const payloads = [
    {
      name: "cash-and-tournament.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(cash + tour),
    },
    {
      name: "overlap-and-invalid.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        cash + bad + fixture("walk").replace("PokerIQ/1", "PokerIQ/2"),
      ),
    },
    {
      name: "conflict.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(cash.replace("20:00:00", "21:00:00")),
    },
    {
      name: "partial.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(partial),
    },
  ];
  await page.goto("/import-data");
  const selected = page.getByLabel("Hand history files");
  await selected.setInputFiles(payloads);
  await expect(
    page.getByRole("list", { name: "Selected files" }),
  ).toContainText("cash-and-tournament.txt");
  const submit = page.getByRole("button", { name: "Import files" });
  await expect(submit).toBeDisabled();
  await page.getByRole("checkbox").check();
  await submit.click();

  const summary = page.getByLabel("Import summary");
  await expect(summary).toContainText("Completed with issues", {
    timeout: 25_000,
  });
  for (const [label, value] of [
    ["Detected", "7"],
    ["Imported", "3"],
    ["Duplicates skipped", "1"],
    ["Conflicts", "1"],
    ["Partially imported", "1"],
    ["Rejected", "1"],
    ["Unsupported", "1"],
  ]) {
    await expect(
      summary
        .locator("dt")
        .filter({ hasText: new RegExp("^" + label + "$") })
        .locator("..")
        .locator("dd"),
    ).toHaveText(value);
  }
  await summary.locator("summary").filter({ hasText: "conflict" }).click();
  await expect(
    summary.getByText(/native hand ID already exists/),
  ).toBeVisible();
  const path = await summary
    .getByRole("link", { name: "Download original" })
    .first()
    .getAttribute("href");
  const download = await assertOk(await page.request.get(path!));
  expect(await download.body()).toEqual(payloads[0].buffer);
  expect(download.headers()["content-type"]).toContain("text/plain");
  expect(download.headers()["cache-control"]).toContain("no-store");
  await page.reload();
  const row = page.getByRole("row").filter({ hasText: "conflict.txt" });
  await row.getByRole("button", { name: "Details" }).click();
  await expect(page.getByLabel("Import summary")).toContainText(
    "Completed with issues",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test("resumes a committed checkpoint and isolates concurrent duplicates and private originals", async ({
  page,
  browser,
  playwright,
}) => {
  test.setTimeout(60_000);
  const key = randomUUID();
  const exact = walk(key + "-0").replace(
    "One\t100\tyes\t99.50",
    "One\t90071992547409.93\tyes\t90071992547409.43",
  );
  const data = Buffer.from(
    exact +
      Array.from({ length: 13 }, (_, i) => walk(key + "-" + (i + 1))).join(""),
  );
  const [first, second] = await Promise.all([
    start(page.request, data, "original.txt"),
    start(page.request, data, "duplicate.txt"),
  ]);
  await Promise.all([
    upload(page.request, first, data),
    upload(page.request, second, data),
  ]);
  const checkpoint = await step(page.request, first);
  expect(checkpoint.status).toBe("processing");
  expect(checkpoint.files[0].processed).toBeGreaterThan(0);
  expect(checkpoint.files[0].processed).toBeLessThan(14);
  const [one, two] = await Promise.all([
    complete(page.request, first),
    complete(page.request, second),
  ]);
  expect(one.files[0].artifactId).toBe(two.files[0].artifactId);
  expect(
    Number(one.files[0].duplicateFile) + Number(two.files[0].duplicateFile),
  ).toBe(1);
  expect(one.files[0].counts.accepted + two.files[0].counts.accepted).toBe(14);
  expect(one.files[0].counts.duplicate + two.files[0].counts.duplicate).toBe(
    14,
  );
  const detail = (await (
    await assertOk(await page.request.get(api + "/" + first))
  ).json()) as BatchDetail;
  const artifact = detail.files[0].artifactId;
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!publicKey) throw new Error("Missing local publishable key");
  const ownerToken = await localToken(page.context());
  const ownerHeaders = {
    apikey: publicKey,
    authorization: "Bearer " + ownerToken,
  };
  const hand = (await (
    await assertOk(
      await page.request.get(supabase + "/rest/v1/hands", {
        headers: ownerHeaders,
        params: {
          native_hand_id: "eq." + key + "-0",
          select: "active_revision_id",
        },
      }),
    )
  ).json()) as { active_revision_id: string }[];
  const seatsResponse = await assertOk(
    await page.request.get(supabase + "/rest/v1/hand_seats_exact", {
      headers: ownerHeaders,
      params: {
        revision_id: "eq." + hand[0].active_revision_id,
        seat_index: "eq.1",
        select: "starting_stack",
      },
    }),
  );
  expect(await seatsResponse.json()).toEqual([
    { starting_stack: "9007199254740993" },
  ]);

  const anonymous = await playwright.request.newContext({
    baseURL: origin,
    storageState: { cookies: [], origins: [] },
  });
  try {
    expect((await anonymous.get(api)).status()).toBe(401);
    expect(
      (await anonymous.post(api, { headers: { origin }, data: {} })).status(),
    ).toBe(401);
  } finally {
    await anonymous.dispose();
  }
  const other = await browser.newContext({
    baseURL: origin,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const otherPage = await other.newPage();
    await registerTestUser(otherPage, other.request, testEmail());
    expect((await other.request.get(api + "/" + first)).status()).toBe(404);
    expect(
      (await other.request.get(api + "/artifacts/" + artifact)).status(),
    ).toBe(404);
    const owner = (
      JSON.parse(
        Buffer.from(ownerToken.split(".")[1], "base64url").toString(),
      ) as { sub: string }
    ).sub;
    const otherHeaders = {
      apikey: publicKey,
      authorization: "Bearer " + (await localToken(other)),
    };
    const object =
      "/hand-history-originals/" + owner + "/" + hash(data) + ".txt";
    expect(
      (
        await other.request.get(
          supabase + "/storage/v1/object/authenticated" + object,
          { headers: otherHeaders },
        )
      ).ok(),
    ).toBe(false);
    expect(
      (
        await other.request.get(
          supabase + "/storage/v1/object/public" + object,
          { headers: { apikey: publicKey } },
        )
      ).ok(),
    ).toBe(false);
  } finally {
    await other.close();
  }
});

test("rejects unsupported file input, checks attestation, and reports invalid UTF-8", async ({
  page,
}) => {
  await page.goto("/import-data");
  await page.getByLabel("Hand history files").setInputFiles({
    name: "compressed.zip",
    mimeType: "application/zip",
    buffer: Buffer.from("PK"),
  });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Import files", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "ZIP" }),
  ).toBeVisible();
  const bad = Buffer.from([0xc0, 0xaf]);
  const id = await start(page.request, bad, "encoding.txt");
  const oversize = await page.request.put(api + "/" + id + "?file=0", {
    headers: { origin, "Content-Type": "text/plain" },
    data: Buffer.alloc(1_048_577),
  });
  expect(oversize.status()).toBe(413);
  const result = (await (
    await upload(page.request, id, bad)
  ).json()) as BatchSummary;
  expect(result.status).toBe("failed");
  expect(result.files[0].issue).toBe("invalid_utf8");
  const noAttestation = await page.request.post(api, {
    headers: { origin },
    data: {
      id: randomUUID(),
      attested: false,
      files: [{ name: "encoding.txt", size: bad.length, sha256: hash(bad) }],
    },
  });
  expect(noAttestation.status()).toBe(400);
});

test("times one representative 60-hand end-to-end batch", async ({ page }) => {
  test.skip(process.env.POKERIQ_IMPORT_BENCHMARK !== "1");
  test.setTimeout(60_000);
  const key = randomUUID();
  const data = Buffer.from(
    Array.from({ length: 60 }, (_, i) =>
      i % 2 === 0
        ? walk(key + "-" + i)
        : fixture("tournament-runouts").replace(
            "SYN-tour",
            "SYN-tour-" + key + "-" + i,
          ),
    ).join(""),
  );
  const began = performance.now();
  const id = await start(page.request, data, "benchmark.txt");
  await upload(page.request, id, data);
  const result = await complete(page.request, id);
  expect(result.files[0].counts.accepted).toBe(60);
  const elapsed = (performance.now() - began) / 1000;
  console.log(
    `M3.2 benchmark: 60 hands, ${data.length} bytes, ${elapsed.toFixed(2)} s, ${(60 / elapsed).toFixed(1)} hands/s`,
  );
});

test("imports a 5,000-hand direct upload, resumes, repeats and merges overlaps", async ({
  browser,
  page,
  request,
}) => {
  test.skip(process.env.POKERIQ_LARGE_IMPORT_BENCHMARK !== "1");
  test.setTimeout(1_200_000);
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  try {
    const workspace = await context.newPage();
    await registerTestUser(workspace, request, testEmail());
    const key = "m11-" + randomUUID();
    const make = (from: number) =>
      Buffer.from(
        Array.from({ length: 5000 }, (_, i) =>
          walk(key + "-" + (from + i)),
        ).join(""),
      );
    const original = make(0);
    async function stage(data: Buffer, label: string) {
      const id = await start(workspace.request, data, label);
      const base = api + "/" + id + "?file=0";
      const existing = await workspace.request.post(base + "&action=verify", {
        headers: { origin },
      });
      if (existing.ok()) {
        expect(
          ((await existing.json()) as BatchSummary).files[0].detected,
        ).toBe(5000);
        return id;
      }
      expect(existing.status()).toBe(404);
      const handle = (await (
        await assertOk(
          await workspace.request.post(base + "&action=upload", {
            headers: { origin },
          }),
        )
      ).json()) as { url: string };
      const put = await workspace.request.put(handle.url, {
        headers: { "Content-Type": "text/plain" },
        data,
      });
      if (!put.ok()) expect([400, 409]).toContain(put.status());
      const verified = (await (
        await assertOk(
          await workspace.request.post(base + "&action=verify", {
            headers: { origin },
          }),
        )
      ).json()) as BatchSummary;
      expect(verified.files[0].detected).toBe(5000);
      return id;
    }
    async function finish(id: string) {
      let finished: BatchSummary;
      do {
        finished = await step(workspace.request, id);
      } while (finished.files[0].status === "processing");
      return finished.files[0];
    }
    const started = performance.now();
    const initial = await stage(original, "large-original.txt");
    for (let i = 0; i < 4; i++) await step(workspace.request, initial);
    await workspace.goto("/import-data");
    await workspace.reload();
    const checkpoint = (await (
      await assertOk(await workspace.request.get(api + "/" + initial))
    ).json()) as BatchSummary;
    expect(checkpoint.files[0].processed).toBe(48);
    expect((await finish(initial)).counts.accepted).toBe(5000);
    console.log(
      "M11 5,000-hand import",
      original.length,
      "bytes",
      Math.round(performance.now() - started),
      "ms",
    );
    const repeated = await stage(original, "large-repeat.txt");
    expect((await finish(repeated)).counts.duplicate).toBe(5000);
    const overlap = await stage(make(2000), "large-overlap.txt");
    expect((await finish(overlap)).counts).toMatchObject({
      accepted: 2000,
      duplicate: 3000,
    });
    const counts = (await (
      await assertOk(await workspace.request.get("/api/poker-data"))
    ).json()) as { counts: Record<string, number> };
    expect(counts.counts["Imported hands"]).toBe(7000);
    expect((await page.request.get(api + "/" + initial)).status()).toBe(404);
  } finally {
    await context.close();
  }
});

test("ZIP imports preserve shared hands and reset only the confirmed owner", async ({
  browser,
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  try {
    const workspace = await context.newPage();
    await registerTestUser(workspace, request, testEmail());
    const { ZipFile } = await import("yazl");
    const key = randomUUID();
    const archive = new ZipFile();
    archive.addBuffer(Buffer.from(walk(key + "-1")), "2026/first.txt");
    archive.addBuffer(Buffer.from(walk(key + "-2")), "2026/second.txt");
    const chunks: Buffer[] = [];
    const bytes = (async () => {
      for await (const chunk of archive.outputStream)
        chunks.push(Buffer.from(chunk));
      return Buffer.concat(chunks);
    })();
    archive.end();
    await workspace.goto("/import-data");
    await workspace.getByLabel("Hand history files").setInputFiles({
      name: "history.zip",
      mimeType: "application/zip",
      buffer: await bytes,
    });
    await workspace.getByRole("checkbox").check();
    await workspace
      .getByRole("button", { name: "Import files", exact: true })
      .click();
    await expect(
      workspace
        .getByLabel("Import summary")
        .getByText("Completed", { exact: false }),
    ).toBeVisible();
    const batches = (await (
      await assertOk(await workspace.request.get(api))
    ).json()) as BatchSummary[];
    const shared = Buffer.from(walk(key + "-2"));
    const second = await start(workspace.request, shared);
    await upload(workspace.request, second, shared);
    expect(
      (await complete(workspace.request, second)).files[0].counts.duplicate,
    ).toBe(1);
    const dataApi = "/api/poker-data";
    type Operation = { phase: string };
    async function remove(scope: string, target: string | null) {
      const response = await assertOk(
        await workspace.request.post(dataApi, {
          headers: { origin },
          data: { action: "preview", scope, target },
        }),
      );
      const { preview } = (await response.json()) as { preview: object };
      const body = {
        action: "start",
        scope,
        target,
        impact: preview,
        confirmation:
          scope === "reset" ? "RESET MY POKER DATA" : "DELETE POKER DATA",
      };
      const started = (await (
        await assertOk(
          await workspace.request.post(dataApi, {
            headers: { origin },
            data: body,
          }),
        )
      ).json()) as { id: string };
      expect(
        (
          await page.request.post(dataApi, {
            headers: { origin },
            data: { action: "step", id: started.id },
          })
        ).status(),
      ).toBe(404);
      let operation: Operation;
      do {
        const advance = await assertOk(
          await workspace.request.post(dataApi, {
            headers: { origin },
            data: { action: "step", id: started.id },
          }),
        );
        operation = ((await advance.json()) as { operation: Operation })
          .operation;
      } while (operation.phase !== "complete");
    }
    await remove("import", batches[0].id);
    const overview = async () =>
      (await (await assertOk(await workspace.request.get(dataApi))).json()) as {
        counts: Record<string, number>;
      };
    expect((await overview()).counts["Imported hands"]).toBe(1);
    await remove("imported", null);
    expect((await overview()).counts["Imported hands"]).toBe(0);
    expect((await overview()).counts["Original artifacts"]).toBe(1);
    const restored = await start(workspace.request, shared);
    await upload(workspace.request, restored, shared);
    expect(
      (await complete(workspace.request, restored)).files[0],
    ).toMatchObject({
      duplicateFile: true,
      counts: { accepted: 1, duplicate: 0 },
    });
    expect((await overview()).counts["Imported hands"]).toBe(1);
    expect((await overview()).counts["Original artifacts"]).toBe(1);
    const existing = await start(workspace.request, shared);
    await upload(workspace.request, existing, shared);
    expect(
      (await complete(workspace.request, existing)).files[0].counts,
    ).toMatchObject({
      accepted: 0,
      duplicate: 1,
    });
    expect((await overview()).counts["Imported hands"]).toBe(1);
    await remove("reset", null);
    const empty = await overview();
    expect(empty.counts["Imported hands"]).toBe(0);
    expect(empty.counts["Original artifacts"]).toBe(0);
    expect(empty.counts["Player identities"]).toBe(0);
    expect((await workspace.request.get(api + "/" + second)).status()).toBe(
      404,
    );
    await workspace.goto("/settings");
    await expect(
      workspace.getByRole("heading", { name: "Manage poker records" }),
    ).toBeVisible();
    const reimport = await start(workspace.request, shared);
    await upload(workspace.request, reimport, shared);
    expect(
      (await complete(workspace.request, reimport)).files[0].counts.accepted,
    ).toBe(1);
  } finally {
    await context.close();
  }
});

test("uploads an original over the TUS threshold and derives evidence", async ({
  page,
}) => {
  const original = Buffer.concat([
    Buffer.alloc(7 * 1024 * 1024, 10),
    Buffer.from(walk("tus-" + randomUUID())),
  ]);
  let patched = false;
  page.on("request", (request) => {
    if (
      request.method() === "PATCH" &&
      request.url().includes("/upload/resumable/")
    )
      patched = true;
  });
  await page.goto("/import-data");
  await page.getByLabel("Hand history files").setInputFiles({
    name: "large-tus.txt",
    mimeType: "text/plain",
    buffer: original,
  });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Import files", exact: true }).click();
  await expect(page.getByLabel("Import summary")).toContainText("Completed", {
    timeout: 30_000,
  });
  expect(patched).toBe(true);
  const finished = async () => {
    const batches = (await (
      await assertOk(await page.request.get(api))
    ).json()) as BatchSummary[];
    return batches.find((batch) => batch.files[0]?.name === "large-tus.txt");
  };
  await expect.poll(async () => (await finished())?.derivation).toBe("ready");
  expect((await finished())?.files[0].counts.accepted).toBe(1);
});

test("renders the 38-hand import results, grouped sessions and supporting hands", async ({
  page,
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 900 },
  });
  try {
    const clean = await context.newPage();
    await registerTestUser(clean, clean.request, testEmail());
    const content = Buffer.from(acceptanceHistory(randomUUID()));
    await clean.goto(origin + "/import-data");
    await clean.locator('input[type="file"]').setInputFiles({
      name: "synthetic-m12-38.txt",
      mimeType: "text/plain",
      buffer: content,
    });
    await clean.getByRole("checkbox").check();
    await clean
      .getByRole("button", { name: "Import files", exact: true })
      .click();
    const output = process.env.POKERIQ_M12_SCREENSHOTS;
    if (output) {
      await expect(
        clean
          .getByRole("status")
          .filter({ has: clean.getByRole("progressbar") }),
      ).toBeVisible();
      await clean.screenshot({ path: output + "/01-progress.png" });
    }
    const results = clean.getByRole("region", { name: "First results" });
    await expect(results).toBeVisible({ timeout: 60_000 });
    await expect(results).toContainText("36 unique saved hands");
    await expect(results).toContainText("76.5% · 26/34");
    await expect(results).toContainText("58.8% · 20/34");
    await expect(results).toContainText("100.0% · 8/8");
    await expect(results).toContainText("55.6% · 10/18", { timeout: 20_000 });
    await expect(results).toContainText("100.0% · 10/10");
    await expect(results).toContainText("−31.40 USD");
    await expect(results).toContainText("−1200 tournament chips");
    if (output) {
      await results.scrollIntoViewIfNeeded();
      await clean.screenshot({ path: output + "/02-first-results.png" });
    }
    const recovery = clean.getByRole("region", { name: "Recover this import" });
    await recovery
      .getByRole("button", { name: "Preview affected records" })
      .click();
    await expect(recovery).toContainText("0 safe updates");
    await expect(recovery).toContainText("1.5.0 → 1.5.0");
    const drill = results.getByRole("link", { name: "VPIP", exact: true });
    const drillPage = await context.newPage();
    const scoped = await drill.getAttribute("href");
    await drillPage.goto(origin + scoped);
    await expect(drillPage.getByText("Showing this import.")).toBeVisible();
    await expect(
      drillPage.getByRole("heading", { name: "VPIP · Eligible" }),
    ).toBeVisible();
    await drillPage.close();
    const invalid = clean.getByText(/Hand record 38 · rejected/);
    await invalid.click();
    await expect(
      clean.getByText(/One seat cannot post both standard blinds/),
    ).toBeVisible();
    if (output) await clean.screenshot({ path: output + "/03-rejection.png" });
    await clean
      .getByRole("button", { name: "Group dated hands into sessions" })
      .click();
    await expect(clean.getByText("6 imported sessions created.")).toBeVisible();
    const session = clean.getByRole("link", {
      name: "Open session 1",
      exact: true,
    });
    const sessionLink = await session.getAttribute("href");
    await clean.goto(origin + sessionLink);
    await expect(clean.locator("main h1")).toContainText("Imported");
    if (output)
      await clean.screenshot({
        path: output + "/04-session.png",
        fullPage: true,
      });
    await clean.goto(origin + "/");
    await expect(
      clean.getByRole("heading", { name: "Overview", exact: true }),
    ).toBeVisible();
    if (output)
      await clean.screenshot({
        path: output + "/05-overview.png",
        fullPage: true,
      });
    await clean.goto(origin + "/statistics");
    await expect(clean.locator("main h1")).toContainText("Statistics");
    if (output)
      await clean.screenshot({
        path: output + "/06-statistics.png",
        fullPage: true,
      });
    await clean.goto(origin + "/import-data");
    const entry = clean
      .getByRole("row")
      .filter({ hasText: "synthetic-m12-38.txt" });
    await entry.getByRole("button", { name: "Details" }).click();
    const hand = clean
      .getByRole("region", { name: "First results" })
      .getByRole("link", { name: "3.20 USD" })
      .first();
    await hand.click();
    await expect(clean.locator("main h1")).toContainText("Hand");
    if (output)
      await clean.screenshot({
        path: output + "/07-supporting-hand.png",
        fullPage: true,
      });

    const main = page.request;
    const batch = (
      await (await clean.request.get(api)).json()
    )[0] as BatchSummary;
    for (const action of [
      "recover",
      "preview-record&file=0&record=37",
      "apply-record&file=0&record=37",
      "group-sessions",
    ]) {
      expect(
        (
          await main.post(api + "/" + batch.id + "?action=" + action, {
            headers: { origin },
          })
        ).status(),
      ).toBe(404);
    }
    const duplicate = await start(
      clean.request,
      content,
      "synthetic-m12-copy.txt",
    );
    await upload(clean.request, duplicate, content);
    const completed = await complete(clean.request, duplicate);
    expect(completed.files[0].counts).toMatchObject({
      duplicate: 36,
      rejected: 2,
    });
    const duplicateResults = (await (
      await clean.request.get(api + "/" + duplicate)
    ).json()) as BatchDetail;
    expect(duplicateResults.results).toMatchObject({
      hands: 36,
      reconciled: 34,
    });
  } finally {
    await context.close();
  }
});

test("analytical workspace reconciles the golden import, scoped replay and undated results", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const output = process.env.POKERIQ_ANALYTICAL_SCREENSHOTS;
  const overviewOutput = process.env.POKERIQ_OVERVIEW_SCREENSHOTS;
  const overviewScreenshot = async (name: string) => {
    if (overviewOutput)
      await page.screenshot({ path: `${overviewOutput}/${name}.png` });
  };
  const screenshot = async (name: string) => {
    if (output) await page.screenshot({ path: `${output}/${name}.png` });
  };
  try {
    await registerTestUser(page, page.request, testEmail());
    await expect(
      page.getByRole("heading", { name: "Start with your hand history" }),
    ).toBeVisible();
    await page.goto("/statistics");
    await expect(
      page.getByRole("heading", { name: "No hands in this scope" }),
    ).toBeVisible();
    await screenshot("empty");
    const fixture = Buffer.from(acceptanceHistory(randomUUID()));
    const id = await start(
      page.request,
      fixture,
      "synthetic-analytical-38.txt",
    );
    await upload(page.request, id, fixture);
    await complete(page.request, id);
    const scope = `scope=1&batch=${id}`;
    await page.goto("/?" + scope);
    await expect(
      page.getByRole("region", { name: "Data readiness" }),
    ).toContainText("34 awaiting calculation");
    await expect(
      page.getByRole("heading", { name: "Winnings calculations are pending" }),
    ).toBeVisible();
    await overviewScreenshot("pending");
    await page.goto("/statistics?" + scope);
    await expect(
      page.getByText("Evidence pending", { exact: true }),
    ).toBeVisible();
    await screenshot("pending");
    await page.goto("/?" + scope);
    await page.getByRole("button", { name: "Continue calculations" }).click();
    await expect(
      page.getByRole("region", { name: "Data readiness" }),
    ).toContainText("34 core ready", { timeout: 60_000 });
    const money = page
      .getByRole("region", { name: "Performance summary" })
      .getByText("Net winnings", { exact: true })
      .locator("..");
    await expect(money).toContainText("−31.40 USD");
    await expect(money).toContainText("30 of 30 reconciled");
    await expect(
      page.getByText("BB/100", { exact: true }).first().locator(".."),
    ).toContainText("−104.67 bb/100");
    const chart = page.getByRole("group", {
      name: "Cumulative winnings chart",
    });
    await expect(chart.locator("path.recharts-line-curve")).toBeVisible();
    await expect(
      page.getByText("29 of 30 reconciled hands plotted"),
    ).toBeVisible();
    await expect(
      page.getByText(/Excluded from analysis · 2 hands/),
    ).toBeVisible();
    await expect(page.getByRole("row", { name: /^BTN 14 / })).toContainText(
      "+28.60 USD",
    );
    await page.getByText("Chart data", { exact: true }).click();
    await expect(
      page.getByRole("row", { name: /^29 .*−34.60 USD/ }),
    ).toBeVisible();
    await page.getByText("Chart data", { exact: true }).click();
    await expect(
      page.getByText("26 / 34 opportunities", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("20 / 34 opportunities", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("8 / 8 opportunities", { exact: true }),
    ).toBeVisible();
    await screenshot("overview-small");
    await overviewScreenshot("after-partial");
    for (const [width, height] of [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(
        page.getByRole("heading", { name: "Cumulative winnings over time" }),
      ).toBeVisible();
      const bounds = (await chart.boundingBox())!;
      expect(bounds.y + bounds.height).toBeLessThan(height);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (width !== 1440) await screenshot("overview-" + width);
      await overviewScreenshot("after-" + width);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "My Statistics" })
      .click();
    await expect(page).toHaveURL(new RegExp("batch=" + id));
    await expect(
      page.getByRole("heading", { name: "Game Assessment" }),
    ).toBeVisible();
    await page
      .getByRole("navigation", { name: "Statistics views" })
      .getByRole("link", { name: "Summary", exact: true })
      .click();
    const summary = page.getByRole("region", { name: "Summary metrics" });
    await expect(summary.getByRole("link", { name: /^VPIP/ })).toContainText(
      "76.47%",
    );
    await expect(summary.getByRole("link", { name: /^VPIP/ })).toContainText(
      "26 / 34",
    );
    await expect(summary.getByRole("link", { name: /^PFR/ })).toContainText(
      "20 / 34",
    );
    await expect(summary.getByRole("link", { name: /^3-bet/ })).toContainText(
      "8 / 8",
    );
    await expect(
      page.getByRole("heading", { name: "Notable observations" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "VPIP / PFR by position" }),
    ).toBeVisible();
    await expect(
      page.getByRole("row").filter({
        has: page.getByRole("link", { name: "Button", exact: true }),
      }),
    ).toContainText("18");
    for (const [width, height] of [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        (await summary.boundingBox())!.y +
          (await summary.boundingBox())!.height,
      ).toBeLessThan(height);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await screenshot("summary-" + width);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const [tab, file, mobileNav] of [
      ["Summary", "statistics-overall", false],
      ["Preflop", "statistics-preflop", false],
      ["Postflop", "statistics-flop", false],
      ["Turn", "statistics-turn", true],
      ["River", "statistics-river", true],
      ["Showdown", "statistics-showdown", false],
      ["Position report", "statistics-position", false],
      ["Starting Hands", "starting-hands", false],
    ] as const) {
      const nav = page.getByRole("navigation", {
        name: mobileNav ? "Postflop street" : "Statistics views",
      });
      const link = nav.getByRole("link", { name: tab, exact: true });
      await link.click();
      await expect(link).toHaveAttribute("aria-current", "page");
      if (tab === "Postflop") {
        await expect(
          page.getByRole("heading", { name: "Flop context comparison" }),
        ).toBeVisible();
        await page
          .getByRole("link", { name: "Flop players", exact: true })
          .click();
        await expect(page).toHaveURL(/compare=flopCohort/);
        await expect(
          page.getByRole("cell", { name: "Multiway", exact: true }),
        ).toBeVisible();
      }
      if (tab === "Starting Hands") {
        await expect(page.getByRole("gridcell")).toHaveCount(169);
        await page
          .getByRole("navigation", { name: "Starting-hand measure" })
          .getByRole("link", { name: "RFI", exact: true })
          .click();
        await page
          .getByRole("gridcell")
          .getByRole("link", { name: /^AQs,/ })
          .click();
        await expect(
          page.getByRole("heading", { name: /^AQs · / }),
        ).toBeVisible();
        await expect(
          page.getByRole("heading", { name: "Positions for this class" }),
        ).toBeVisible();
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(1440);
      await screenshot(file);
    }
    await page.goto("/statistics?" + scope + "&metric=vpip&bucket=numerator");
    await expect(
      page.getByRole("heading", { name: "VPIP · Successful", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("26 matching hands in scope.")).toBeVisible();
    await screenshot("supporting-hands");
    await page.getByRole("link", { name: "Non-success", exact: true }).click();
    await expect(page.getByText("8 matching hands in scope.")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Replay", exact: true }),
    ).toHaveCount(8);
    await page
      .getByRole("link", { name: "Replay", exact: true })
      .first()
      .click();
    await page.getByRole("link", { name: "Return to report" }).click();
    await expect(page).toHaveURL(new RegExp("batch=" + id));
    await expect(page).toHaveURL(/bucket=misses/);

    await page.goto("/?" + scope + "&undated=true");
    await expect(
      page.getByText(/The chart uses saved hand-history clock times/),
    ).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Performance summary" })
        .getByText("Net winnings", { exact: true })
        .locator(".."),
    ).toContainText("6.40 USD");
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Hand History" })
      .click();
    await expect(page).toHaveURL(/undated=true/);
    await expect(page.getByText("2 hands", { exact: true })).toBeVisible();

    await page.goto("/?" + scope);
    await page.getByText("Edit filters", { exact: true }).click();
    const unit = page.getByRole("combobox", {
      name: "Financial unit",
      exact: true,
    });
    const chips = await unit
      .locator("option")
      .filter({ hasText: "Tournament chips" })
      .getAttribute("value");
    await unit.selectOption(chips!);
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(
      page
        .getByRole("region", { name: "Performance summary" })
        .getByText("Net winnings", { exact: true })
        .locator(".."),
    ).toContainText("−1200 chips");
    await expect(
      page.getByText("Hands played", { exact: true }).locator(".."),
    ).toContainText("4");

    await page.goto(
      "/?" +
        scope +
        "&unit=USD%3A2&from=2026-01-14&to=2026-01-15&small=50&big=100&position=BTN",
    );
    await page.getByText("Edit filters", { exact: true }).click();
    const player = page.getByRole("combobox", {
      name: "Hero / player",
      exact: true,
    });
    const cedar = await player
      .locator("option")
      .filter({ hasText: /^Cedar$/ })
      .getAttribute("value");
    await player.selectOption(cedar!);
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(
      page.getByText("Hands played", { exact: true }).locator(".."),
    ).toContainText("7");
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "My Statistics" })
      .click();
    for (const part of [
      "small=50",
      "position=BTN",
      "from=2026-01-14",
      "player=" + cedar,
    ])
      await expect(page).toHaveURL(new RegExp(part));
    await expect(
      page.getByRole("region", { name: "Game Assessment" }),
    ).toContainText("7 observed hands");
    await page
      .getByRole("navigation", { name: "Statistics views" })
      .getByRole("link", { name: "Summary", exact: true })
      .click();
    await expect(
      page.getByRole("region", { name: "Statistics coverage" }),
    ).toContainText("7 observed hands");
    await page
      .getByRole("region", { name: "Summary metrics" })
      .getByRole("link", { name: /^VPIP/ })
      .click();
    await expect(page.getByText("7 matching hands in scope.")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("charts recorded time across files and excludes incomplete imports", async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 900 },
  });
  try {
    const page = await context.newPage();
    await registerTestUser(page, page.request, testEmail());
    const importHands = async (
      name: string,
      copies = 1,
      gap = false,
      dated = false,
      clock = "19:00:00",
    ) => {
      const records = Array.from({ length: copies }, () => {
        const record = acceptanceHistory(randomUUID())
          .split("\n\n")[0]
          .replace("19:00:00", clock);
        if (dated) return record.replace("\n", " UTC\n");
        return gap
          ? record.replace(
              "*** HOLE CARDS ***",
              "A synthetic unsupported observation\n*** HOLE CARDS ***",
            )
          : record;
      });
      const file = Buffer.from(records.join("\n\n"));
      const id = await start(page.request, file, name);
      await upload(page.request, id, file);
      await complete(page.request, id);
      await page.goto("/?scope=1&batch=" + id);
      if (gap) return id;
      await page.getByRole("button", { name: "Continue calculations" }).click();
      await expect(
        page.getByRole("region", { name: "Data readiness" }),
      ).toContainText(`${copies} core ready`, { timeout: 45_000 });
      return id;
    };
    test.setTimeout(110_000);
    const incomplete = await importHands("synthetic-m12-proof.txt", 38, true);
    await expect(
      page.getByRole("heading", {
        name: "No complete imported hands match this scope",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Import details", exact: true }),
    ).toHaveAttribute("href", "/import-data?batch=" + incomplete);
    const net = page
      .getByRole("region", { name: "Performance summary" })
      .getByText("Net winnings", { exact: true })
      .locator("..");
    await expect(
      page.getByText(/Excluded from analysis · 38 hands/),
    ).toBeVisible();
    const output = process.env.POKERIQ_OVERVIEW_SCREENSHOTS;
    if (output)
      await page.screenshot({ path: output + "/after-unreconciled.png" });
    await page
      .getByRole("link", { name: "Import details", exact: true })
      .click();
    await expect(
      page.getByRole("region", { name: "Recover this import" }),
    ).toBeVisible();
    await importHands("first-undated.txt", 38);
    const chart = page.getByRole("group", {
      name: "Cumulative winnings chart",
    });
    await expect(chart.locator(".recharts-line-dot")).toBeVisible();
    await expect(
      page.getByText("38 of 38 reconciled hands plotted"),
    ).toBeVisible();
    await expect(net).toContainText("+121.60 USD");
    await expect(page.getByRole("row", { name: /^BTN 38 / })).toContainText(
      "+121.60 USD",
    );
    await expect(
      page.getByRole("region", { name: "Performance summary" }),
    ).toContainText("320.00 bb/100");
    await page.getByText("Chart data", { exact: true }).click();
    await expect(
      page.getByRole("row", { name: /^38 .*121.60 USD/ }),
    ).toBeVisible();
    await page.getByText("Chart data", { exact: true }).click();
    if (output) await page.screenshot({ path: output + "/after-undated.png" });
    await page.goto("/");
    await expect(
      page.getByText("Imported cash games", { exact: true }),
    ).toBeVisible();
    await expect(net).toContainText("+121.60 USD");
    await expect(chart.locator(".recharts-line-dot")).toBeVisible();
    const second = await importHands(
      "second-undated.txt",
      1,
      false,
      false,
      "18:00:00",
    );
    await page.goto("/");
    await expect(net).toContainText("+124.80 USD");
    await expect(chart.locator("path.recharts-line-curve")).toBeVisible();
    await expect(
      chart.getByText("Recorded time", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("39 of 39 reconciled hands plotted"),
    ).toBeVisible();
    await page.getByText("Chart data", { exact: true }).click();
    const earlier = page.getByRole("row", {
      name: /^1 2026-01-14 18:00:00 3.20 USD/,
    });
    const later = page.getByRole("row", {
      name: /^39 2026-01-14 19:00:00 124.80 USD/,
    });
    await expect(earlier).toBeVisible();
    await expect(later).toBeVisible();
    expect((await earlier.boundingBox())!.y).toBeLessThan(
      (await later.boundingBox())!.y,
    );
    await page.goto("/?scope=1&batch=" + second);
    await expect(net).toContainText("+3.20 USD");
    await expect(chart.locator(".recharts-line-dot")).toBeVisible();
    await importHands("third-dated.txt", 1, false, true, "20:00:00");
    await page.goto("/");
    await expect(net).toContainText("+128.00 USD");
    await expect(chart.locator("path.recharts-line-curve")).toBeVisible();
    await expect(
      page.getByText("40 of 40 reconciled hands plotted"),
    ).toBeVisible();
    await page.getByText("Chart data", { exact: true }).click();
    await expect(
      page.getByRole("row", { name: /^40 2026-01-14 20:00:00 128.00 USD/ }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
