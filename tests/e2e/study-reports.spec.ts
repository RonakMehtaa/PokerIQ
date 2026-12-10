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
      readFileSync(
        "src/application/poker/parsing/fixtures/six-max.txt",
        "utf8",
      ).replace("SYN-six", "study-" + id),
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
    await post("/api/statistics?version=advanced");

    await page.goto("/players");
    await page.getByLabel("Search players").fill("Maple");
    await page.getByRole("button", { name: "Apply filters" }).click();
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
