import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { registerTestUser, testEmail } from "./auth-mail";

test("profiles, positional reports and the heatmap share historical evidence and filters", async ({
  browser,
  request,
  browserName,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const origin = "http://127.0.0.1:3100";
  const dir = process.env.POKERIQ_STUDY_SHOTS;
  try {
    await registerTestUser(page, request, testEmail());
    const id = randomUUID();
    const bytes = Buffer.from(
      readFileSync("src/application/poker/parsing/fixtures/six-max.txt", "utf8")
        .replace("SYN-six", "study-" + id)
        .replaceAll("Ash", "a1b2c3d4"),
    );
    const post = async (url: string, data?: unknown) => {
      const response = await page.request.post(url, {
        headers: { origin },
        data,
      });
      expect(response.ok(), await response.text()).toBe(true);
      return response;
    };
    await post("/api/hand-imports", {
      id,
      attested: true,
      files: [
        {
          name: "study.txt",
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
    await page.goto("/reports/starting-hands");
    await expect(page.getByText(/Advanced 1 pending/)).toBeVisible();
    await post("/api/statistics");
    await page.goto("/players");
    const maple = page.getByRole("row", { name: /^Maple/ });
    await expect(maple).toContainText("1 with incomplete stats");
    await expect(maple).toContainText("0 / 1");
    await expect(
      page.getByRole("link", { name: "Player ID a1b2c3d4", exact: true }),
    ).toBeVisible();
    if (dir)
      await page.screenshot({
        path: `${dir}/pending-${browserName}.png`,
        fullPage: true,
      });
    await page.getByRole("button", { name: "Continue calculations" }).click();
    await expect(maple).not.toContainText("incomplete stats");
    await expect(
      page.getByRole("link", { name: "Maple", exact: true }),
    ).toBeVisible();
    await page.goto("/hand-history?q=study-" + id);
    await page
      .locator("a[href^='/hand-history/']")
      .filter({ hasText: "2026", visible: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Table and players" }),
    ).toBeVisible();
    await expect(page.getByText(/4 · Player ID a1b2c3d4 ·/)).toBeVisible();
    await expect(page.getByText(/2 · Maple ·/)).toBeVisible();
    await page.goto("/players");
    if (dir)
      await page.screenshot({
        path: `${dir}/directory-full.png`,
        fullPage: true,
      });
    await page.getByLabel("Search players").fill("Maple");
    await page.getByRole("button", { name: "Find players" }).click();
    await expect(
      page.getByRole("link", { name: "Maple", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Cedar", exact: true }),
    ).toHaveCount(0);
    if (dir)
      await page.screenshot({
        path: `${dir}/directory-${browserName}.png`,
        fullPage: true,
      });
    await page.getByRole("link", { name: "Maple", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Maple", exact: true }),
    ).toBeVisible();
    const profile = page.url();
    const metrics = page.getByRole("region", {
      name: "Player summary metrics",
    });
    await expect(metrics.getByRole("link", { name: /^VPIP/ })).toContainText(
      "0 / 1",
    );
    for (const [width, height] of [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (dir)
        await page.screenshot({
          path: `${dir}/player-${width}.png`,
          fullPage: true,
        });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const [label, panel, capture] of [
      ["Preflop", "Preflop decisions by seat", "preflop"],
      ["Postflop", "Postflop action position · Heads-up flops", "postflop"],
      ["Encounters", "Historical encounters with hero", "encounters"],
      ["Revealed cards", "Revealed starting hands", "unrevealed"],
    ] as const) {
      await page
        .getByRole("navigation", { name: "Player profile views" })
        .getByRole("link", { name: label, exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: panel, exact: true }),
      ).toBeVisible();
      if (label === "Revealed cards")
        await expect(
          page.getByText("0 known / 1 observed", { exact: true }),
        ).toBeVisible();
      if (dir)
        await page.screenshot({
          path: `${dir}/${capture}-${browserName}.png`,
          fullPage: true,
        });
    }
    await page.goto(profile);
    await page.getByRole("link", { name: "Compare with hero" }).click();
    await expect(
      page.getByRole("heading", { name: "Player comparison" }),
    ).toBeVisible();
    await expect(
      page.getByRole("table").getByRole("link", { name: "Maple", exact: true }),
    ).toBeVisible();
    if (dir)
      await page.screenshot({ path: `${dir}/comparison-${browserName}.png` });

    await page.goto("/players/hero?mode=cash");
    await expect(
      page.getByRole("heading", { name: "Hero profile" }),
    ).toBeVisible();
    if (dir)
      await page.screenshot({ path: `${dir}/profile-${browserName}.png` });
    await page
      .getByText("Evidence definitions and sample details", { exact: true })
      .click();
    await page.getByRole("link", { name: "Positions", exact: true }).click();
    await expect(page).toHaveURL(/mode=cash/);
    await expect(
      page.getByRole("heading", { name: "Positional report" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Button", exact: true }),
    ).toBeVisible();
    if (dir)
      await page.screenshot({ path: `${dir}/positions-${browserName}.png` });
    await page
      .getByRole("link", { name: "Starting hands", exact: true })
      .click();
    await expect(page).toHaveURL(/mode=cash/);
    await expect(page.getByRole("gridcell")).toHaveCount(169);
    await expect(page.getByText(/Known cards 1 \/ 1/)).toBeVisible();
    await page.getByRole("link", { name: /^AQs, / }).click();
    await expect(
      page.getByRole("heading", { name: "AQs", exact: true }),
    ).toBeVisible();
    if (dir)
      await page.screenshot({
        path: `${dir}/starting-hands-${browserName}.png`,
        fullPage: true,
      });
    await page.getByRole("link", { name: "Browse class hands" }).click();
    await expect(page.getByRole("link", { name: "study-" + id })).toBeVisible();
    await page.getByRole("link", { name: "Back to study report" }).click();
    await expect(page).toHaveURL(/cell=AQs/);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("grid")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    const selected = page.getByRole("link", { name: /^AQs, / });
    await selected.focus();
    await selected.press("ArrowLeft");
    await expect(page.getByRole("link", { name: /^AKs, / })).toBeFocused();
    await page.getByRole("button", { name: /toggle color theme/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    if (dir)
      await page.screenshot({
        path: `${dir}/mobile-light-${browserName}.png`,
        fullPage: true,
      });
  } finally {
    await context.close();
  }
});

test("revealed cards and encounters show current opponent evidence across imports", async ({
  browser,
}) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const origin = "http://127.0.0.1:3100";
  const dir = process.env.POKERIQ_STUDY_SHOTS;
  try {
    await registerTestUser(page, page.request, testEmail());
    const ids = [];
    const post = async (path: string, data?: unknown) => {
      const response = await page.request.post(path, {
        headers: { origin },
        data,
      });
      expect(response.ok(), await response.text()).toBe(true);
    };
    for (const date of ["2026-01-14", "2026-01-18"]) {
      const id = randomUUID();
      ids.push(id);
      const bytes = Buffer.from(
        readFileSync(
          "src/application/poker/parsing/fixtures/variance-flop.txt",
          "utf8",
        )
          .replace("variance-flop", "player-" + id)
          .replace("2026-01-14", date),
      );
      await post("/api/hand-imports", {
        id,
        attested: true,
        files: [
          {
            name: `sample-${date}.txt`,
            size: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
          },
        ],
      });
      const upload = await page.request.put(
        "/api/hand-imports/" + id + "?file=0",
        {
          headers: { origin, "Content-Type": "text/plain" },
          data: bytes,
        },
      );
      expect(upload.ok(), await upload.text()).toBe(true);
      await post("/api/hand-imports/" + id);
    }
    await post("/api/statistics");
    await post("/api/statistics?version=advanced");
    await page.goto("/players?role=opponent");
    const birch = page.getByRole("link", { name: "Birch", exact: true });
    await expect(birch).toHaveCount(1);
    await expect(birch.locator("../..")).toContainText("2");
    await page.goto("/players?role=opponent&min=25");
    await expect(
      page.getByText("No players match this study sample.", { exact: true }),
    ).toBeVisible();
    await page.goto("/players?role=opponent");
    await birch.click();
    await expect(
      page.getByRole("heading", { name: "Birch", exact: true }),
    ).toBeVisible();
    const playerUrl = page.url();
    await page.getByRole("link", { name: "Encounters", exact: true }).click();
    const head = page.getByRole("row", { name: /^Heads-up contested pots/ });
    await expect(head).toContainText("200.00 USD");
    await expect(head.getByRole("cell").nth(1)).toHaveText("2");
    await page
      .getByRole("link", { name: "Heads-up contested pots", exact: true })
      .click();
    await expect(
      page.getByRole("link", { name: "player-" + ids[0], exact: true }),
    ).toBeVisible();
    if (dir)
      await page.screenshot({
        path: `${dir}/encounters-covered.png`,
        fullPage: true,
      });
    await page
      .getByRole("link", { name: "Revealed cards", exact: true })
      .click();
    await expect(page.getByRole("gridcell")).toHaveCount(169);
    await expect(
      page.getByText("2 known / 2 observed", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("link", { name: "KQs, 2 observed", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "KQs · 2 revealed", exact: true }),
    ).toBeVisible();
    if (dir)
      await page.screenshot({ path: `${dir}/revealed.png`, fullPage: true });
    await page.goto(playerUrl + "&batch=" + ids[0]);
    await expect(
      page.getByRole("region", { name: "Player evidence readiness" }),
    ).toContainText("1 observed hand");
    const outsider = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    try {
      const foreign = await outsider.newPage();
      await registerTestUser(foreign, foreign.request, testEmail());
      const response = await foreign.goto(playerUrl + "&tab=encounters");
      expect([200, 404]).toContain(response?.status());
      await expect(
        foreign.getByRole("heading", { name: "Page not found" }),
      ).toBeVisible();
    } finally {
      await outsider.close();
    }
  } finally {
    await context.close();
  }
});
