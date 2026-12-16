import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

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
