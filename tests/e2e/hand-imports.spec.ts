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
    ["Partial", "1"],
    ["Invalid", "1"],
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
    summary.getByText("conflicting_hand", { exact: true }),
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
  await expect(
    page.getByRole("alert").filter({ hasText: "plain-text" }),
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
