import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { devices, expect, test, type Locator } from "@playwright/test";
import {
  defaultDiagnostic,
  sampleWindow,
} from "../../src/application/poker/diagnostics/model";
import { registerTestUser, testEmail } from "./auth-mail";

test("explores, compares, saves, replays, and restores a private report configuration", async ({
  browser,
  browserName,
  request,
}) => {
  test.setTimeout(100000);
  const mobile = browserName === "webkit" ? devices["iPhone 15"] : {};
  const owner = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...mobile,
    storageState: { cookies: [], origins: [] },
    acceptDownloads: true,
  });
  const other = await browser.newContext({
    ...mobile,
    viewport: { width: 390, height: 844 },
    storageState: { cookies: [], origins: [] },
  });
  const page = await owner.newPage(),
    recipient = await other.newPage();
  page.setDefaultTimeout(12000);
  recipient.setDefaultTimeout(12000);
  const origin = "http://127.0.0.1:3100";
  const headers = { origin };
  const activate = async (locator: Locator) => {
    if (browserName === "webkit") await locator.tap();
    else await locator.click();
  };
  try {
    await registerTestUser(page, request, testEmail());
    const id = randomUUID();
    const bytes = readFileSync(
      "src/application/poker/parsing/fixtures/variance-flop.txt",
    );
    const start = await page.request.post("/api/hand-imports", {
      headers,
      data: {
        id,
        attested: true,
        files: [
          {
            name: "analysis.txt",
            size: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
          },
        ],
      },
    });
    expect(start.ok(), await start.text()).toBe(true);
    const upload = await page.request.put(
      "/api/hand-imports/" + id + "?file=0",
      { headers: { ...headers, "Content-Type": "text/plain" }, data: bytes },
    );
    expect(upload.ok(), await upload.text()).toBe(true);
    for (const route of ["/api/hand-imports/" + id, "/api/statistics"]) {
      const r = await page.request.post(route, { headers });
      expect(r.ok(), await r.text()).toBe(true);
    }

    // The single complete fixture has one voluntary preflop call and no raise.
    const sample = sampleWindow("2026-01-01", "2026-01-31");
    const config = { ...defaultDiagnostic(), a: sample, b: sample };
    const diagnostic = await page.request.post("/api/diagnostics", {
      headers,
      data: {
        action: "run",
        config,
      },
    });
    expect(diagnostic.ok(), await diagnostic.text()).toBe(true);
    const { snapshot } = await diagnostic.json();
    expect(snapshot.overlap).toBe(1);
    expect(snapshot.rates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "vpip",
          sample: "a",
          value: expect.objectContaining({ n: 1, d: 1 }),
        }),
        expect.objectContaining({
          key: "pfr",
          sample: "a",
          value: expect.objectContaining({ n: 0, d: 1 }),
        }),
      ]),
    );

    await page.goto("/reports/analysis");
    await expect(
      page.getByRole("heading", { name: "Matching hands · 1" }),
    ).toBeVisible();
    await activate(
      page.getByRole("button", { name: "Condition", exact: true }),
    );
    await page
      .getByRole("combobox", { name: "Filter field" })
      .selectOption("position");
    await page
      .getByRole("combobox", { name: "Filter operator" })
      .selectOption("known");
    await activate(
      page.getByRole("button", { name: "Apply filters", exact: true }),
    );
    await expect(
      page.getByText("(Hero preflop position is known)", { exact: true }),
    ).toBeVisible();
    await activate(page.getByText("Compare samples", { exact: true }));
    await activate(page.getByLabel("Enable sample B"));
    await activate(page.getByRole("button", { name: "Apply comparison" }));
    await expect(page.getByText(/1 overlapping hands/)).toBeVisible();
    await activate(
      page.getByText("Grouping, metrics and columns", { exact: true }),
    );
    await page.getByLabel("Primary grouping").selectOption("position");
    await page.getByLabel("Visualization").selectOption("bar");
    await page
      .getByRole("combobox", { name: "Workspace", exact: true })
      .selectOption("report");
    await page
      .getByLabel("Report or search name")
      .fill("Explorer archive test");
    await activate(page.getByLabel("Favorite", { exact: true }));
    await activate(
      page.getByRole("button", { name: "Condition", exact: true }).last(),
    );
    await page
      .getByRole("combobox", { name: "Filter field" })
      .last()
      .selectOption("hero_id");
    await expect(
      page.getByRole("combobox", { name: "Filter value" }).last(),
    ).not.toHaveValue("");
    await activate(
      page.getByRole("button", { name: "Save report", exact: true }),
    );
    await expect(page).toHaveURL(/saved=/);
    const savedUrl = page.url();
    await expect(
      page.getByRole("region", { name: /Matching hands.*chart/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Matching hands · 1" }),
    ).toBeVisible();
    const csv = await page.request.get(
      (await page
        .getByRole("link", { name: "Export hands" })
        .getAttribute("href"))!,
    );
    const csvText = await csv.text();
    expect(csv.ok(), csvText).toBe(true);
    expect(csvText).toContain('"Explorer archive test"');
    const support = await page.request.post("/api/diagnostics", {
      headers,
      data: {
        action: "support",
        config,
        metric: "vpip",
        bucket: "denominator",
        unit: "rate",
        side: "a",
      },
    });
    expect(support.ok(), await support.text()).toBe(true);
    const evidence = await support.json();
    expect(evidence.total).toBe(1);
    expect(csvText).toContain(evidence.rows[0].id);
    expect(csvText).toContain('","10000","unreviewed"');
    expect(csvText.trim().split("\r\n")).toHaveLength(2);
    await activate(
      page.getByRole("button", { name: "Mark reviewed", exact: true }),
    );
    await expect(
      page.getByRole("button", { name: "Mark unreviewed", exact: true }),
    ).toBeVisible();
    await activate(page.getByRole("link", { name: "Replay", exact: true }));
    await expect(
      page.getByRole("heading", { name: "Hand Replayer" }),
    ).toBeVisible();
    await expect(page.getByText(/variance-flop · 2026/).first()).toBeVisible();
    await activate(page.getByRole("link", { name: "Return to report" }));
    await expect(
      page.getByRole("heading", { name: "Matching hands · 1" }),
    ).toBeVisible();
    if (process.env.POKERIQ_ANALYSIS_SHOTS)
      await page.screenshot({
        path: `${process.env.POKERIQ_ANALYSIS_SHOTS}/${browserName}.png`,
        fullPage: true,
      });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(browserName === "webkit" ? 393 : 1440);

    await registerTestUser(recipient, request, testEmail());
    await recipient.goto(savedUrl);
    await expect(
      recipient
        .getByRole("alert")
        .filter({ hasText: "saved configuration is unavailable" }),
    ).toBeVisible();
    await page.goto("/settings");
    await activate(page.getByRole("button", { name: "Prepare backup" }));
    await expect(
      page.getByText("Your backup is ready to download."),
    ).toBeVisible({ timeout: 30000 });
    const download = page.waitForEvent("download");
    await activate(
      page.getByRole("link", { name: "Download backup", exact: true }),
    );
    const saved = await download;
    await recipient.goto("/settings");
    await recipient.getByLabel("Backup ZIP").setInputFiles({
      name: saved.suggestedFilename(),
      mimeType: "application/zip",
      buffer: readFileSync((await saved.path())!),
    });
    await activate(
      recipient.getByRole("button", { name: "Validate archive", exact: true }),
    );
    await expect(
      recipient.getByRole("button", { name: "Confirm restore" }),
    ).toBeVisible({ timeout: 30000 });
    await activate(recipient.getByRole("button", { name: "Confirm restore" }));
    await expect(
      recipient.getByText(
        "Restore finished. Review any skipped records below.",
      ),
    ).toBeVisible({ timeout: 30000 });
    await recipient.goto("/reports/analysis");
    await activate(
      recipient.getByText("Saved configurations", { exact: true }),
    );
    await activate(
      recipient.getByRole("link", { name: /Explorer archive test/ }),
    );
    await expect(
      recipient.getByRole("heading", { name: "Matching hands · 1" }),
    ).toBeVisible();
    await expect(recipient.getByLabel("Report or search name")).toHaveValue(
      "Explorer archive test",
    );
  } finally {
    await Promise.allSettled([owner.close(), other.close()]);
  }
});

test("opens ready reports, filters grouped evidence, and reopens a saved report", async ({
  browser,
}) => {
  test.setTimeout(95000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const origin = "http://127.0.0.1:3100";
  const dir = process.env.POKERIQ_REPORT_SHOTS;
  const shot = async (name: string) => {
    if (dir)
      await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
  };
  try {
    await registerTestUser(page, page.request, testEmail());
    const id = randomUUID();
    const bytes = readFileSync(
      "src/application/poker/parsing/fixtures/six-max.txt",
    );
    const post = async (path: string, data?: unknown) => {
      const response = await page.request.post(path, {
        headers: { origin },
        data,
      });
      expect(response.ok(), await response.text()).toBe(true);
    };
    await post("/api/hand-imports", {
      id,
      attested: true,
      files: [
        {
          name: "report-fixture.txt",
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
    const scope = "?scope=1&batch=" + id;
    await page.goto("/reports" + scope);
    await expect(
      page.getByRole("heading", { name: "Reports", exact: true }),
    ).toBeVisible();
    await shot("library");
    await page
      .getByRole("link", { name: /^Profitability by situation/ })
      .click();
    await expect(
      page.getByText("1 hands still await evidence.", { exact: false }),
    ).toBeVisible();
    await shot("pending");
    await page.getByRole("button", { name: "Continue calculations" }).click();
    await expect(
      page.getByRole("region", { name: "Report summary" }),
    ).toContainText("3.20 USD", { timeout: 35000 });
    await expect(
      page.getByRole("heading", { name: "What stands out", exact: true }),
    ).toBeVisible();
    for (const [width, height] of [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await shot("situation-" + width);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByLabel("Group by").selectOption("starting");
    await page.getByText("Decision and size filters", { exact: true }).click();
    const preflopAction = page.getByRole("combobox", {
      name: "Primary preflop action",
      exact: true,
    });
    await preflopAction.selectOption("open_raise");
    await page.getByRole("button", { name: "Update report" }).click();
    await expect(page.getByRole("row", { name: /^AQs/ })).toContainText(
      "3.20 USD",
    );
    await page
      .getByRole("row", { name: /^AQs/ })
      .getByRole("link", { name: "AQs", exact: true })
      .click();
    await expect(page).toHaveURL(/[?&]first=AQs#report-hands$/);
    expect(new URL(page.url()).searchParams.get("group")).toBe("starting");
    expect(new URL(page.url()).searchParams.get("action")).toBe("open_raise");
    await expect(
      page.getByRole("link", { name: "SYN-six", exact: true }),
    ).toBeVisible();
    await page.getByText("Save report", { exact: true }).click();
    await page.getByLabel("Report name").fill("Saved synthetic profitability");
    await page.getByRole("button", { name: "Save configuration" }).click();
    await expect(
      page.getByText("Saved to the report library.", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("link", { name: "Report library", exact: true })
      .click();
    await page
      .getByRole("link", { name: "Saved synthetic profitability", exact: true })
      .click();
    await expect(page).toHaveURL(/\/reports\/historical\/situation\?saved=/);
    await expect(page.getByRole("row", { name: /^AQs/ })).toContainText(
      "3.20 USD",
    );
    await expect(page.getByLabel("Group by")).toHaveValue("starting");
    await expect(preflopAction).toHaveValue("open_raise");
    for (const [route, title, screenshot] of [
      ["preflop-action", "Preflop action profitability", "preflop"],
      ["blind-defense", "Blind defense", "blind"],
      ["starting-hands", "Starting-hand profitability", "starting"],
      ["pot-type", "Pot type analysis", "pot"],
      ["position", "Positional advantage", "position"],
      ["stack-depth", "Pot size and stack depth", "stack"],
      ["board-texture", "Board texture and betting", "texture"],
      ["river", "River and showdown", "river"],
    ] as const) {
      await page.goto("/reports/historical/" + route + scope);
      await expect(
        page.getByRole("heading", { name: title, exact: true }),
      ).toBeVisible();
      if (route === "starting-hands") {
        await expect(page.getByRole("gridcell")).toHaveCount(169);
        await page.getByRole("link", { name: /^AQs,/ }).click();
        await expect(
          page.getByRole("heading", { name: "AQs · 1 observed hands" }),
        ).toBeVisible();
      }
      if (route === "preflop-action")
        await expect(
          page.getByRole("row", { name: /^Open raise/ }),
        ).toContainText("3.20 USD");
      await shot(screenshot);
    }
    await page.goto("/reports/variance");
    await expect(
      page.getByRole("heading", {
        name: "All-in variance",
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
    await shot("variance");
  } finally {
    await context.close();
  }
});
