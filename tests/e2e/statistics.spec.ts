import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { registerTestUser, testEmail } from "./auth-mail";

test("calculates persisted evidence from a completed hand and drills into a counted action", async ({
  page,
  browser,
}) => {
  const id = randomUUID();
  const native = "stats-" + id;
  const bytes = Buffer.from(
    readFileSync("src/application/poker/parsing/fixtures/six-max.txt", "utf8")
      .replace("SYN-six", native)
      .replace(/Cedar/g, "Metric hero " + id),
  );
  const origin = "http://127.0.0.1:3100";
  const request = page.request;
  const manifest = await request.post("/api/hand-imports", {
    headers: { origin },
    data: {
      id,
      attested: true,
      files: [
        {
          name: "statistics.txt",
          size: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        },
      ],
    },
  });
  expect(manifest.ok(), await manifest.text()).toBe(true);
  const upload = await request.put("/api/hand-imports/" + id + "?file=0", {
    headers: { origin, "Content-Type": "text/plain" },
    data: bytes,
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  const step = await request.post("/api/hand-imports/" + id, {
    headers: { origin },
  });
  expect(step.ok(), await step.text()).toBe(true);
  await page.goto("/statistics?view=evidence");
  await page
    .getByRole("combobox", { name: "Player", exact: true })
    .selectOption({ label: "Metric hero " + id + " · pokercraft" });
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    page.getByText(
      "1 awaiting calculation · 0 failed. Shown values are provisional.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Calculate next batch" }).click();
  await expect(
    page.getByText(
      "0 awaiting calculation · 0 failed. Current for the selected player-hands.",
    ),
  ).toBeVisible({ timeout: 20000 });
  const metric = (name: string) =>
    page.getByText(name, { exact: true }).locator("../..");
  await expect(metric("VPIP")).toContainText("100.00%");
  await expect(metric("PFR")).toContainText("1 / 1");
  await expect(metric("Known net")).toContainText("3.20 USD");
  await expect(metric("BB/100")).toContainText("320.00 bb/100");
  await expect(metric("Aggression factor")).toContainText("Unavailable");
  await metric("VPIP").getByText("Evidence and exclusions").click();
  await metric("VPIP")
    .getByRole("link", { name: "numerator", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "VPIP · numerator" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Open hand", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Hand " + native }),
  ).toBeVisible();
  await page.goBack();
  await page.getByRole("link", { name: "Close drill-down" }).click();
  await page.getByRole("button", { name: "Calculate advanced batch" }).click();
  await expect(
    page.getByText("Advanced metrics · 0 pending · 0 failed."),
  ).toBeVisible({ timeout: 20000 });
  await page.getByText("Continuation bets", { exact: true }).click();
  const cbet = metric("Continuation bet · flop");
  await expect(cbet).toContainText("1 / 1");
  await cbet.getByText("Evidence and exclusions").click();
  await cbet.getByRole("link", { name: "numerator", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Continuation bet · flop · numerator" }),
  ).toBeVisible();
  await expect(page.getByText("actions 11")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("Advanced dimensions", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Action position (advanced)", exact: true })
    .selectOption("oop");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await page.getByText("Continuation bets", { exact: true }).click();
  await expect(cbet).toContainText("Unavailable");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const anonymous = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  try {
    const forbidden = await anonymous.request.post(origin + "/api/statistics", {
      headers: { origin },
    });
    expect(forbidden.status()).toBe(401);
  } finally {
    await anonymous.close();
  }
});

test("assesses the selected hero history with reproducible evidence and an explicit baseline", async ({
  browser,
  request,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const origin = "http://127.0.0.1:3100";
  const screenshots = process.env.POKERIQ_M130_SHOTS;
  const shot = async (name: string) => {
    if (screenshots)
      await page.screenshot({
        path: screenshots + "/" + name + ".png",
        fullPage: true,
      });
  };
  try {
    await registerTestUser(page, request, testEmail());
    await page.goto("/statistics");
    await expect(
      page.getByRole("heading", { name: "No hands in this scope" }),
    ).toBeVisible();
    await shot("insufficient");
    const template = readFileSync(
      "src/application/poker/parsing/fixtures/six-max.txt",
      "utf8",
    );
    const id = randomUUID();
    const openingFixture = readFileSync(
      "src/application/poker/parsing/fixtures/walk.txt",
      "utf8",
    )
      .replace("walk", "assessment-walk-" + id)
      .replace("2026-01-14", "2026-01-13")
      .replace("POST\tOne", "HERO\tOne\t7s 2c\nPOST\tOne");
    const bytes = Buffer.from(
      ["2026/01/14", "2026/01/15"]
        .map((day, i) =>
          template
            .replace("SYN-six", "assessment-" + id + "-" + i)
            .replace("2026/01/14", day)
            .replace("19:00:00", "18:00:00"),
        )
        .concat(openingFixture)
        .join("\n\n"),
    );
    const headers = { origin };
    const path = "/api/hand-imports/" + id;
    const manifest = await page.request.post("/api/hand-imports", {
      headers,
      data: {
        id,
        attested: true,
        files: [
          {
            name: "assessment-synthetic.txt",
            size: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
          },
        ],
      },
    });
    expect(manifest.ok()).toBe(true);
    expect(
      (
        await page.request.put(path + "?file=0", {
          headers: { origin, "Content-Type": "text/plain" },
          data: bytes,
        })
      ).ok(),
    ).toBe(true);
    expect((await page.request.post(path, { headers })).ok()).toBe(true);
    const scoped = "/statistics?batch=" + id + "&from=2026-01-15&to=2026-01-15";
    await page.goto(scoped);
    await expect(
      page.getByText("Evidence pending", { exact: true }),
    ).toBeVisible();
    await shot("pending");
    expect((await page.request.post("/api/statistics", { headers })).ok()).toBe(
      true,
    );
    expect(
      (
        await page.request.post("/api/statistics?version=advanced", { headers })
      ).ok(),
    ).toBe(true);
    const groupsResponse = await page.request.post(
      path + "?action=group-sessions",
      { headers },
    );
    expect(groupsResponse.ok()).toBe(true);
    const groups = (await groupsResponse.json()).sessions as string[];
    expect(groups).toHaveLength(3);
    await page.goto("/sessions");
    const sessionLink = await page
      .getByRole("link", { name: "Imported · Érable", exact: true })
      .first()
      .getAttribute("href");
    const session = new URL(sessionLink!, origin).pathname.split("/").at(-1);
    await page.goto("/statistics?session=" + session);
    await expect(
      page.getByRole("heading", { name: "Game Assessment" }),
    ).toBeVisible();
    await expect(page.getByText(/^1 observed hands/)).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /3.20 USD across 1 reconciled/ }),
    ).toBeVisible();
    await shot("small-session");
    const ledger = page.getByRole("article", { name: /3.20 USD across/ });
    await ledger.getByText("Evidence and limitations", { exact: true }).click();
    const report = ledger.getByRole("link", { name: "Open supporting report" });
    await expect(report).toBeVisible();
    await expect(ledger.getByRole("link", { name: /Hand 1/ })).toHaveAttribute(
      "href",
      /revision=/,
    );
    await shot("expanded");
    const target = await report.getAttribute("href");
    const drill = await context.newPage();
    await drill.goto(origin + target);
    await expect(drill.getByText(/3.20 USD/).first()).toBeVisible();
    await drill.close();

    const baseline = scoped + "&baselineFrom=2026-01-14&baselineTo=2026-01-14";
    await page.goto(baseline);
    await expect(
      page.getByRole("heading", { name: "Compared with your baseline" }),
    ).toBeVisible();
    await expect(page.getByText(/No measured rate moved/)).toBeVisible();
    await page.goto(scoped + "&baselineFrom=2026-01-13&baselineTo=2026-01-13");
    await expect(page.getByText(/samples differ in/)).toBeVisible();
    await shot("comparison");
    await page.goto(scoped + "&baselineFrom=2026-01-15&baselineTo=2026-01-15");
    await expect(page.getByText(/samples share 1 hands/)).toBeVisible();
    for (const [width, height] of [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
    await page.getByRole("button", { name: "Toggle color theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await shot("comparison-light");
  } finally {
    await context.close();
  }
});
