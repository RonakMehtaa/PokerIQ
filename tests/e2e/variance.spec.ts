import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { devices, expect, test } from "@playwright/test";
import { registerTestUser, testEmail } from "./auth-mail";

test("derives and restores private adjustment evidence without mixing reporting bases", async ({
  browser,
  browserName,
  request,
}) => {
  test.setTimeout(90000);
  const mobile = browserName === "webkit" ? devices["iPhone 15"] : {};
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...mobile,
    reducedMotion: "reduce",
    storageState: { cookies: [], origins: [] },
    acceptDownloads: true,
  });
  const target = await browser.newContext({
    ...mobile,
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage(),
    recipient = await target.newPage();
  page.setDefaultTimeout(10000);
  const origin = "http://127.0.0.1:3100";
  const shots = process.env.POKERIQ_MATH_SHOTS;
  try {
    await registerTestUser(page, request, testEmail());
    await page.goto("/calculators");
    await page.getByLabel("Eligible pot before call").fill("100");
    await page.getByLabel("Actual call amount").fill("50");
    await expect(page.getByText("33.3333%", { exact: true })).toBeVisible();
    await page.getByLabel("Incremental amount risked").fill("50");
    await page.getByLabel("Probability (%)", { exact: true }).fill("100");
    await page.getByLabel("Expected pot share (%)", { exact: true }).fill("40");
    await page.getByRole("button", { name: "Calculate scenario EV" }).click();
    await expect(
      page.getByText("Incremental expected value 10.00"),
    ).toBeVisible();

    const handImport = randomUUID();
    const bytes = readFileSync(
      "src/application/poker/parsing/fixtures/variance-flop.txt",
    );
    const start = await page.request.post("/api/hand-imports", {
      headers: { origin },
      data: {
        id: handImport,
        attested: true,
        files: [
          {
            name: "variance.txt",
            size: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
          },
        ],
      },
    });
    expect(start.ok(), await start.text()).toBe(true);
    const upload = await page.request.put(
      "/api/hand-imports/" + handImport + "?file=0",
      { headers: { origin, "Content-Type": "text/plain" }, data: bytes },
    );
    expect(upload.ok(), await upload.text()).toBe(true);
    const done = await page.request.post("/api/hand-imports/" + handImport, {
      headers: { origin },
    });
    expect(done.ok(), await done.text()).toBe(true);
    const calculate = await page.request.post("/api/statistics", {
      headers: { origin },
    });
    expect(calculate.ok(), await calculate.text()).toBe(true);

    await page.goto("/reports/variance");
    await expect(page.getByText(/1 pending/)).toBeVisible();
    const started = performance.now();
    await page.getByRole("button", { name: "Calculate next batch" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "1 adjusted" }),
    ).toBeVisible({ timeout: 15000 });
    console.log(
      "Adjustment batch",
      browserName,
      Math.round(performance.now() - started),
      "ms",
    );
    await expect(
      page.getByRole("link", { name: "variance-flop" }),
    ).toBeVisible();
    await expect(page.getByText("1 exact · 0 simulated")).toBeVisible();
    const csv = await page.request.get("/api/variance?unit=USD%3A2");
    const csvText = await csv.text();
    expect(csv.ok(), csvText).toBe(true);
    expect(csvText).toContain("nlhe-equity-1");
    expect(csvText).toContain("expected_micro");
    expect(csvText).toContain("variance-flop");
    if (shots)
      await page.screenshot({
        path: `${shots}/report-${browserName}.png`,
        fullPage: true,
      });
    const again = await page.request.post("/api/variance", {
      headers: { origin },
    });
    expect(await again.json()).toMatchObject({ saved: 0, failed: 0 });
    await page.getByRole("link", { name: "variance-flop" }).click();
    await page
      .getByRole("button", { name: /Alder .*call/i })
      .last()
      .click();
    await page.getByText("Mathematical study", { exact: true }).click();
    await expect(
      page.getByRole("heading", { name: /Alder · flop · before call/ }),
    ).toBeVisible();
    await expect(page.getByText(/49\.0000%/)).toBeVisible();
    await expect(page.getByText(/exact · flop lock at action/)).toBeVisible();
    const privateReplay = page.url();
    await page.goto("/?scope=1&unit=USD%3A2");
    await expect(
      page.getByText("The adjustment covers 1 historical all-in", {
        exact: false,
      }),
    ).toBeVisible();
    await page
      .getByRole("checkbox", { name: "All-in adjusted", exact: true })
      .check();
    await page.getByText("Chart data", { exact: true }).click();
    await expect(
      page.getByRole("columnheader", { name: "All-in adjusted", exact: true }),
    ).toBeVisible();
    await page.goto("/?variance=1");
    await expect(
      page.getByRole("region", { name: "All-in variance chart" }),
    ).toBeVisible();

    await registerTestUser(recipient, request, testEmail());
    await recipient.goto(privateReplay);
    await expect(
      recipient.getByRole("heading", { name: "Hand unavailable for review" }),
    ).toBeVisible();
    await recipient.goto("/reports/variance");
    await expect(
      recipient.getByText("No supporting hands match this selection."),
    ).toBeVisible();
    expect(
      await recipient.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);

    await page.goto("/settings");
    await page.getByRole("button", { name: "Prepare backup" }).click();
    await expect(
      page.getByText("Your backup is ready to download."),
    ).toBeVisible({ timeout: 30000 });
    const download = page.waitForEvent("download");
    await page
      .getByRole("link", { name: "Download backup", exact: true })
      .click();
    const saved = await download;
    await recipient.goto("/settings");
    await recipient.getByLabel("Backup ZIP").setInputFiles({
      name: saved.suggestedFilename(),
      mimeType: "application/zip",
      buffer: readFileSync((await saved.path())!),
    });
    await recipient
      .getByRole("button", { name: "Validate archive", exact: true })
      .click();
    await expect(
      recipient.getByRole("button", { name: "Confirm restore" }),
    ).toBeVisible({ timeout: 30000 });
    await recipient.getByRole("button", { name: "Confirm restore" }).click();
    await expect(
      recipient.getByText(
        "Restore finished. Review any skipped records below.",
      ),
    ).toBeVisible({ timeout: 30000 });
    const stats = await recipient.request.post("/api/statistics", {
      headers: { origin },
    });
    expect(stats.ok(), await stats.text()).toBe(true);
    const rerun = await recipient.request.post("/api/variance", {
      headers: { origin },
    });
    expect(await rerun.json()).toMatchObject({ saved: 1, failed: 0 });
    await recipient.goto("/reports/variance");
    await expect(recipient.getByText("1 exact · 0 simulated")).toBeVisible();
    if (shots)
      await recipient.screenshot({
        path: `${shots}/mobile-${browserName}.png`,
        fullPage: true,
      });
  } finally {
    await Promise.allSettled([context.close(), target.close()]);
  }
});
