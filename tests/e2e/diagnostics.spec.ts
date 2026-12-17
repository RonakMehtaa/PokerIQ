import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { devices, expect, test, type Locator } from "@playwright/test";
import { registerTestUser, testEmail } from "./auth-mail";
import {
  defaultDiagnostic,
  diagnosticUrl,
  sampleWindow,
} from "../../src/application/poker/diagnostics/model";

test("reviews a diagnostic, attaches a supporting hand, and restores its private study data", async ({
  browser,
  browserName,
  request,
}) => {
  test.setTimeout(110000);
  const mobile = browserName === "webkit" ? devices["iPhone 15"] : {};
  const owner = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...mobile,
    storageState: { cookies: [], origins: [] },
    acceptDownloads: true,
  });
  const second = await browser.newContext({
    ...mobile,
    storageState: { cookies: [], origins: [] },
  });
  const page = await owner.newPage(),
    other = await second.newPage();
  page.setDefaultTimeout(12000);
  const origin = "http://127.0.0.1:3100";
  const headers = { origin };
  const act = async (locator: Locator) => {
    if (browserName === "webkit") await locator.tap();
    else await locator.click();
  };
  try {
    await registerTestUser(page, request, testEmail());
    const id = randomUUID(),
      bytes = readFileSync(
        "src/application/poker/parsing/fixtures/variance-flop.txt",
      );
    const manifest = await page.request.post("/api/hand-imports", {
      headers,
      data: {
        id,
        attested: true,
        files: [
          {
            name: "study-hand.txt",
            size: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
          },
        ],
      },
    });
    expect(manifest.ok(), await manifest.text()).toBe(true);
    const staged = await page.request.put(
      "/api/hand-imports/" + id + "?file=0",
      { headers: { ...headers, "Content-Type": "text/plain" }, data: bytes },
    );
    expect(staged.ok(), await staged.text()).toBe(true);
    for (const route of ["/api/hand-imports/" + id, "/api/statistics"]) {
      const response = await page.request.post(route, { headers });
      expect(response.ok(), await response.text()).toBe(true);
    }
    const sample = sampleWindow("2026-01-01", "2026-01-31");
    const config = { ...defaultDiagnostic(), a: sample, b: sample };
    await page.goto(diagnosticUrl(config));
    await expect(
      page.getByRole("heading", { name: "Study Diagnostics" }),
    ).toBeVisible();
    await expect(page.getByText(/1 shared hand revisions/)).toBeVisible({
      timeout: 15000,
    });
    await act(
      page.getByText("Study collections and saved observations", {
        exact: true,
      }),
    );
    await page.getByLabel("Collection name").fill("Reviewed spots");
    await page.getByLabel("Category label").fill("Position");
    await act(page.getByRole("button", { name: "Create study collection" }));
    await expect(
      page.getByText("Collection saved.", { exact: true }),
    ).toBeVisible();
    await act(page.getByRole("link", { name: "VPIP", exact: true }));
    await expect(
      page.getByRole("heading", { name: "VPIP", exact: true }),
    ).toBeVisible({ timeout: 15000 });
    await expect(
      page.getByText(/Wilson reference interval/).first(),
    ).toBeVisible();
    await act(
      page.getByRole("button", { name: "Save observation", exact: true }),
    );
    await expect(page).toHaveURL(/review=/);
    const privateUrl = page.url();
    await expect(page.getByLabel("Personal study notes")).toBeVisible({
      timeout: 15000,
    });
    await page
      .getByLabel("Personal study notes")
      .fill("Check sample composition next time.");
    await page
      .getByLabel("Study collection", { exact: true })
      .selectOption({ label: "Reviewed spots" });
    await act(page.getByRole("button", { name: "Mark observation reviewed" }));
    await expect(
      page.getByRole("button", { name: "Reopen observation" }),
    ).toBeVisible();
    await page
      .getByLabel("Attach to collection")
      .selectOption({ label: "Reviewed spots" });
    await act(page.getByRole("button", { name: "Load supporting hands" }));
    await expect(page.getByText(/1 supporting hands/)).toBeVisible();
    await act(page.getByRole("button", { name: "Attach hand", exact: true }));
    await expect(
      page.getByText("Hand added to the study collection.", { exact: true }),
    ).toBeVisible();
    await act(page.getByRole("link", { name: "Replay", exact: true }));
    await expect(page.getByText(/variance-flop · 2026/)).toBeVisible();
    await act(page.getByRole("link", { name: "Return to report" }));
    await expect(
      page.getByRole("heading", { name: "VPIP", exact: true }),
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByLabel("Personal study notes")).toHaveValue(
      "Check sample composition next time.",
    );
    await act(page.getByRole("button", { name: "Toggle color theme" }));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(browserName === "webkit" ? 393 : 1440);
    if (process.env.POKERIQ_DIAGNOSTIC_SHOTS)
      await page.screenshot({
        path: `${process.env.POKERIQ_DIAGNOSTIC_SHOTS}/${browserName}.png`,
        fullPage: true,
      });

    await registerTestUser(other, request, testEmail());
    await other.goto(privateUrl);
    await expect(
      other
        .getByRole("alert")
        .filter({ hasText: "saved observation is unavailable" }),
    ).toBeVisible();
    await page.goto("/settings");
    await act(page.getByRole("button", { name: "Prepare backup" }));
    await expect(
      page.getByText("Your backup is ready to download."),
    ).toBeVisible({ timeout: 30000 });
    const next = page.waitForEvent("download");
    await act(page.getByRole("link", { name: "Download backup", exact: true }));
    const archive = await next;
    await other.goto("/settings");
    await other.getByLabel("Backup ZIP").setInputFiles({
      name: archive.suggestedFilename(),
      mimeType: "application/zip",
      buffer: readFileSync((await archive.path())!),
    });
    await act(
      other.getByRole("button", { name: "Validate archive", exact: true }),
    );
    await expect(
      other.getByRole("button", { name: "Confirm restore" }),
    ).toBeVisible({ timeout: 30000 });
    await act(other.getByRole("button", { name: "Confirm restore" }));
    await expect(
      other.getByText("Restore finished. Review any skipped records below."),
    ).toBeVisible({ timeout: 30000 });
    await other.goto("/leak-analysis?view=diagnostics");
    await act(
      other.getByText("Study collections and saved observations", {
        exact: true,
      }),
    );
    await expect(
      other.getByText("Check sample composition next time.", { exact: true }),
    ).toBeVisible();
    await act(other.getByText("Reviewed spots · Position", { exact: true }));
    await expect(
      other.getByRole("link", { name: "variance-flop", exact: true }),
    ).toBeVisible();
  } finally {
    await Promise.allSettled([owner.close(), second.close()]);
  }
});

test("prioritizes historical opportunities and preserves saved study progress", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const origin = "http://127.0.0.1:3100";
  const headers = { origin };
  const output = process.env.POKERIQ_LEAK_SCREENSHOTS;
  const shot = async (name: string) => {
    if (output)
      await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
  };
  try {
    await registerTestUser(page, page.request, testEmail());
    await page.goto("/leak-analysis");
    await expect(
      page.getByRole("heading", {
        name: "No study opportunities in this scope",
      }),
    ).toBeVisible();
    const id = randomUUID(),
      bytes = readFileSync(
        "src/application/poker/parsing/fixtures/variance-flop.txt",
      );
    const manifest = await page.request.post("/api/hand-imports", {
      headers,
      data: {
        id,
        attested: true,
        files: [
          {
            name: "study-hand.txt",
            size: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
          },
        ],
      },
    });
    expect(manifest.ok(), await manifest.text()).toBe(true);
    const staged = await page.request.put(
      "/api/hand-imports/" + id + "?file=0",
      { headers: { ...headers, "Content-Type": "text/plain" }, data: bytes },
    );
    expect(staged.ok(), await staged.text()).toBe(true);

    const completed = await page.request.post("/api/hand-imports/" + id, {
      headers,
    });
    expect(completed.ok(), await completed.text()).toBe(true);
    const scope = "/leak-analysis?scope=1&batch=" + id;
    await page.goto(scope);
    await expect(
      page.getByRole("region", { name: "Study readiness" }),
    ).toContainText("Evidence is provisional");
    await page.getByRole("button", { name: "Continue calculations" }).click();
    await expect(
      page.getByRole("region", { name: "Study readiness" }),
    ).toContainText("1 advanced ready", { timeout: 30000 });
    await expect(
      page.getByRole("heading", { name: "Study opportunities", exact: true }),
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
      await shot("summary-" + width);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .getByRole("link", { name: /Review hands · Review first-in raises/ })
      .click();
    await expect(
      page.getByRole("heading", { name: "Supporting hands", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(/1 matching hands · 0 reviewed · 1 remaining/),
    ).toBeVisible();
    await shot("supporting");
    await page.getByRole("link", { name: "Action taken", exact: true }).click();
    await expect(page.getByText(/0 matching hands/)).toBeVisible();
    await page.getByRole("link", { name: "All eligible", exact: true }).click();
    await page.getByRole("link", { name: "Replay", exact: true }).click();
    await page.getByRole("link", { name: "Return to report" }).click();
    await expect(page).toHaveURL(/finding=selection/);
    await expect(page).toHaveURL(new RegExp("batch=" + id));
    const savedResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/diagnostics") &&
        response.request().method() === "POST" &&
        response.request().postDataJSON().action === "save_opportunity",
    );
    await page.getByRole("button", { name: "Save hand", exact: true }).click();
    const savedId = (await (await savedResponse).json()).id;
    await expect(
      page.getByText("Saved hands · 1", { exact: true }),
    ).toBeVisible();
    await page
      .getByLabel("Topic notes")
      .fill("Compare opening sizes from the same seat.");
    await page.getByRole("button", { name: "Save notes", exact: true }).click();
    await page
      .getByRole("button", { name: "Mark reviewed", exact: true })
      .click();
    await expect(
      page.getByText(/1 matching hands · 1 reviewed · 0 remaining/),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Complete topic", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Reopen topic", exact: true }),
    ).toBeVisible();
    await shot("finding");
    await page.getByRole("link", { name: "All study opportunities" }).click();
    await expect(
      page.getByRole("heading", { name: "Saved study queue" }),
    ).toBeVisible();
    await shot("queue");
    const foreign = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    try {
      const outsider = await foreign.newPage();
      await registerTestUser(outsider, outsider.request, testEmail());
      const forbidden = await outsider.request.post("/api/diagnostics", {
        headers,
        data: { action: "attach_opportunity", id: savedId, hand: randomUUID() },
      });
      expect(forbidden.status()).toBe(404);
      await outsider.goto(scope + "&finding=selection&hands=1");
      await expect(outsider.getByText(/0 matching hands/)).toBeVisible();
    } finally {
      await foreign.close();
    }
    await page
      .getByRole("link", { name: "Review first-in raises", exact: true })
      .click();
    await expect(page.getByLabel("Topic notes")).toHaveValue(
      "Compare opening sizes from the same seat.",
    );
    await page
      .getByRole("button", { name: "Reopen topic", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Complete topic", exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
