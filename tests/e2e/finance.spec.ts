import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  emptyDraft,
  type LiveSession,
} from "../../src/application/poker/live/model";
import { registerTestUser, testEmail } from "./auth-mail";

test("keeps completed cash sessions, selective hands and online winnings separate", async ({
  browser,
  browserName,
  request,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const origin = "http://127.0.0.1:3100";
  const shot = process.env.POKERIQ_FINANCE_SHOTS;
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    // WebKit emits an error when a new navigation cancels Next.js prefetch.
    if (!/[?&]_rsc=[^ ]+ due to access control checks\.$/.test(error.message))
      errors.push(error.message);
  });
  try {
    await registerTestUser(page, request, testEmail());
    await page.goto("/");
    await expect(page.getByText("Start with your hand history")).toBeVisible();
    const post = async (url: string, data?: unknown) => {
      const result = await page.request.post(url, {
        headers: { origin },
        data,
      });
      expect(result.ok(), await result.text()).toBe(true);
      return result;
    };
    const start = await post("/api/live-poker", {
      action: "start",
      mode: "cash",
      request: randomUUID(),
      values: {
        venue: "Maple Room",
        currency: "CAD",
        scale: 2,
        small: "1",
        big: "2",
        initial: "200",
      },
    });
    let [session] = (await start.json()) as LiveSession[];
    const command = (action: string, data: Record<string, unknown> = {}) =>
      post("/api/live-poker", {
        action,
        request: randomUUID(),
        session: session.id,
        version: session.version,
        ...data,
      });
    const buyIn = await command("buy-in", { amount: "100" });
    [session] = await buyIn.json();
    const checkpoint = await command("checkpoint", { amount: "365" });
    [session] = await checkpoint.json();
    await command("save", {
      hand: randomUUID(),
      expected: null,
      values: { ...emptyDraft(), position: "BTN", net: "65" },
    });
    await command("end", { values: { cashOut: "420", expenses: "10" } });
    await post("/api/statistics");

    await page.goto("/sessions/" + session.id);
    await expect(
      page.getByRole("heading", { name: "Maple Room" }),
    ).toBeVisible();
    await expect(page.getByText("120.00 CAD", { exact: true })).toBeVisible();
    await expect(page.getByText("110.00 CAD", { exact: true })).toBeVisible();
    await expect(
      page.getByText("65.00 CAD", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(/Stack checkpoint 365/)).toBeVisible();
    await expect(
      page.getByText(/VPIP Unavailable · PFR Unavailable/),
    ).toBeVisible();
    if (shot)
      await page.screenshot({
        path: `${shot}/session-${browserName}.png`,
        fullPage: true,
      });
    const csv = await page.request.get(
      "/api/finance?export=summary&unit=CAD%3A2",
    );
    expect(csv.ok()).toBe(true);
    expect(await csv.text()).toContain("11000");

    const id = randomUUID();
    const bytes = Buffer.from(
      readFileSync(
        "src/application/poker/parsing/fixtures/six-max.txt",
        "utf8",
      ).replace("SYN-six", "finance-" + id),
    );
    await post("/api/hand-imports", {
      id,
      attested: true,
      files: [
        {
          name: "finance.txt",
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
    await page.goto("/?unit=USD%3A2&basis=hand");
    await expect(
      page.getByRole("region", { name: "Data readiness" }),
    ).toContainText("1 awaiting calculation");
    await post("/api/statistics");
    await post("/api/statistics?version=advanced");

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/?scope=1&unit=USD%3A2");
      await expect(
        page
          .getByRole("region", { name: "Performance summary" })
          .getByText("+3.20 USD", { exact: true }),
      ).toBeVisible();
      await expect(
        page
          .getByRole("group", { name: "Cumulative winnings chart" })
          .locator("path.recharts-line-curve"),
      ).toBeVisible();
      await expect(
        page.getByText("Synthetic data", { exact: true }),
      ).toHaveCount(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (shot)
        await page.screenshot({
          path: `${shot}/overview-${browserName}-${width}.png`,
          fullPage: true,
        });
    }
    const online = await page.request.get(
      "/api/finance?export=summary&basis=hand&source=online",
    );
    const [head, data] = (await online.text()).trim().split("\r\n");
    expect(online.ok()).toBe(true);
    expect(head).toContain("showdown");
    expect(data).toContain("core-nlhe-1");
    await page.goto("/reports/profitability?basis=hand&source=online");
    await expect(
      page.getByRole("heading", { name: "Profitability" }),
    ).toBeVisible();
    await page.goto("/sessions/compare?compare=source");
    await expect(
      page.getByRole("heading", { name: "Session comparison" }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
