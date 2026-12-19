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
          .locator(".recharts-line-dot"),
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

test("carries selected sessions through analytics and compares active hand evidence", async ({
  browser,
  request,
}) => {
  test.setTimeout(100_000);
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const origin = "http://127.0.0.1:3100";
  try {
    await registerTestUser(page, request, testEmail());
    const id = randomUUID();
    const text = readFileSync(
      "src/application/poker/parsing/fixtures/six-max.txt",
      "utf8",
    );
    const bytes = Buffer.from(
      [
        text.replace("SYN-six", "scope-a-" + id).replace("Érable", "Scope A"),
        text
          .replace("SYN-six", "scope-b-" + id)
          .replace("Érable", "Scope B")
          .replace("2026/01/14", "2026/01/15"),
      ].join("\n\n"),
    );
    const post = async (path: string, data?: unknown) => {
      const answer = await page.request.post(path, {
        headers: { origin },
        data,
      });
      expect(answer.ok(), await answer.text()).toBe(true);
      return answer.json();
    };
    await post("/api/hand-imports", {
      id,
      attested: true,
      files: [
        {
          name: "historical-scope.txt",
          size: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        },
      ],
    });
    const path = "/api/hand-imports/" + id;
    const uploaded = await page.request.put(path + "?file=0", {
      headers: { origin, "Content-Type": "text/plain" },
      data: bytes,
    });
    expect(uploaded.ok(), await uploaded.text()).toBe(true);
    await post(path);
    const { sessions } = await post(path + "?action=group-sessions");
    expect(sessions).toHaveLength(2);
    await post("/api/statistics");
    await post("/api/statistics?version=advanced");
    await page.goto("/sessions");
    const selection = page.getByRole("checkbox", { name: /^Select Imported/ });
    await expect(selection).toHaveCount(2);
    await selection.nth(0).check();
    await selection.nth(1).check();
    await page.getByRole("button", { name: "Update session list" }).click();
    await page.getByRole("link", { name: "Analyze selected sessions" }).click();
    await expect(page.getByText("2 observed hands").first()).toBeVisible();
    for (const name of [
      "Overview",
      "Leak Analysis",
      "Players",
      "Advanced Reports",
      "Sessions",
    ]) {
      const workspace = page.getByRole("navigation", {
        name: "Workspace navigation",
      });
      await workspace.getByRole("link", { name, exact: true }).click();
      await expect
        .poll(
          () =>
            new URL(page.url()).searchParams.get("sessions")?.split(",").length,
        )
        .toBe(2);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }

    await page.goto("/sessions/" + sessions[0]);
    await expect(
      page.getByRole("region", { name: "Session analysis" }),
    ).toContainText("3.20 USD");
    await expect(
      page.getByText("Pot-type contributions", { exact: true }),
    ).toBeVisible();
    const shots = process.env.POKERIQ_M127_SHOTS;
    for (const [width, height] of [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      if (shots)
        await page.screenshot({
          path: shots + "/session-" + width + ".png",
          fullPage: true,
        });
    }
    await page.goto(
      "/sessions/compare?preset=custom&a=" + sessions[0] + "&b=" + sessions[1],
    );
    await expect(
      page.getByRole("heading", { name: "What changed" }),
    ).toBeVisible();
    await expect(page.getByRole("row", { name: /^VPIP/ })).toContainText(
      "1 / 1 eligible",
    );
    await expect(page.getByRole("row", { name: /^Actual net/ })).toContainText(
      "3.20 USD",
    );
    if (shots)
      await page.screenshot({ path: shots + "/compare.png", fullPage: true });
    await page.goto(
      "/sessions/compare?preset=custom&a=" +
        sessions.join(",") +
        "&b=" +
        sessions[1],
    );
    await expect(page.getByText(/1 hand overlaps/)).toBeVisible();
  } finally {
    await context.close();
  }
});

test("groups recorded play times across imports without inventing a timezone", async ({
  browser,
  request,
}) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const origin = "http://127.0.0.1:3100";
  try {
    await registerTestUser(page, request, testEmail());
    const template = readFileSync(
      "src/application/poker/parsing/fixtures/six-max.txt",
      "utf8",
    );
    for (const time of ["2026/01/14 23:55:00", "2026/01/15 00:05:00"]) {
      const id = randomUUID();
      const bytes = Buffer.from(
        template
          .replace("SYN-six", "source-clock-" + id)
          .replace("2026/01/14 19:00:00 -0500", time),
      );
      const path = "/api/hand-imports/" + id;
      const batch = await page.request.post("/api/hand-imports", {
        headers: { origin },
        data: {
          id,
          attested: true,
          files: [
            {
              name: "source-clock.txt",
              size: bytes.length,
              sha256: createHash("sha256").update(bytes).digest("hex"),
            },
          ],
        },
      });
      expect(batch.ok()).toBe(true);
      const upload = await page.request.put(path + "?file=0", {
        headers: { origin, "Content-Type": "text/plain" },
        data: bytes,
      });
      expect(upload.ok()).toBe(true);
      const complete = await page.request.post(path, { headers: { origin } });
      expect(complete.ok()).toBe(true);
    }

    await page.goto("/sessions");
    const button = page.getByRole("button", { name: "Group imported hands" });
    await expect(page.getByText(/No grouped sessions match/)).toBeVisible();
    await button.click();
    await expect(
      page.getByText("1 imported session groups created."),
    ).toBeVisible();
    await expect(page.getByText("1 sessions · 2 observed hands")).toBeVisible();
    await expect(
      page.getByText("Source time · timezone unknown"),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Historical trends" }),
    ).toBeVisible();
    await button.click();
    await expect(page.getByText(/No unassigned complete hands/)).toBeVisible();
    await page.goto("/sessions?sessionScope=latest");
    await expect(page.getByText("1 sessions · 2 observed hands")).toBeVisible();
    await page.getByRole("link", { name: "Imported · Érable" }).click();
    await expect(
      page.getByText(
        /2026-01-14 23:55:00.*2026-01-15 00:05:00.*timezone unknown/,
      ),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
