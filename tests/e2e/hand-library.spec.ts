import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext } from "@playwright/test";
const origin = "http://127.0.0.1:3100";
const headers = { origin };
async function importFile(request: APIRequestContext, text: string) {
  const data = Buffer.from(text),
    id = randomUUID(),
    sha256 = createHash("sha256").update(data).digest("hex");
  const start = await request.post("/api/hand-imports", {
    headers,
    data: {
      id,
      attested: true,
      files: [{ name: "library.txt", size: data.length, sha256 }],
    },
  });
  expect(start.ok(), await start.text()).toBe(true);
  const upload = await request.put("/api/hand-imports/" + id + "?file=0", {
    headers: { ...headers, "Content-Type": "text/plain" },
    data,
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  for (let i = 0; i < 12; i++) {
    const step = await request.post("/api/hand-imports/" + id, { headers });
    expect(step.ok(), await step.text()).toBe(true);
    const batch = (await step.json()) as { status: string };
    if (batch.status.startsWith("complete")) return;
  }
  throw new Error("Import did not finish.");
}
test("filters an imported hand, inspects provenance and resolves alternate evidence", async ({
  page,
}) => {
  const key = "library-" + randomUUID();
  const raw = readFileSync(
    "src/application/poker/parsing/fixtures/six-max.txt",
    "utf8",
  ).replace("SYN-six", key);
  await importFile(page.request, raw);
  await importFile(
    page.request,
    raw.replace("Érable", "Updated practice venue"),
  );
  await page.goto("/hand-history?q=" + key + "&shape=suited&starting=AQ");
  await expect(page.getByText("1 hand", { exact: true })).toBeVisible();
  await page
    .locator("a[href^='/hand-history/']")
    .filter({ hasText: "2026" })
    .filter({ visible: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Hand " + key }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Inspect conflicting source" }).click();
  await expect(
    page.getByText("Updated practice venue", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Accept validated alternative" })
    .click();
  await expect(page.getByRole("link", { name: "Revision 2" })).toBeVisible();
  await page.getByRole("link", { name: "Revision 1", exact: true }).click();
  await expect(page.getByText(/Historical revision/)).toBeVisible();
  await page.getByRole("link", { name: "View original source record" }).click();
  await expect(page.locator("pre").filter({ hasText: "Érable" })).toBeVisible();
});
test("recovers a mobile draft, saves a partial hand, adds review notes, edits and deletes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/hand-history");
  await page.getByRole("link", { name: "Build hand" }).click();
  await page.getByRole("button", { name: "Occupy seat", exact: true }).click();
  await page.getByLabel("Player alias").fill("Practice hero");
  await page.getByLabel("Hero seat").selectOption("1");
  await page.reload();
  await expect(page.getByText("Local draft restored.")).toBeVisible();
  await expect(page.getByLabel("Player alias")).toHaveValue("Practice hero");
  await page.getByRole("button", { name: "Save reconstruction" }).click();
  await expect(
    page.getByRole("heading", { name: "Table and players" }),
  ).toBeVisible();
  await expect(
    page.getByText("Practice hero", { exact: false }).first(),
  ).toBeVisible();
  await page
    .getByLabel("Notes", { exact: true })
    .fill("Check the river sizing");
  await page.getByRole("button", { name: "Review later", exact: true }).click();
  await page.getByRole("button", { name: "Save notes and tags" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
  await page.getByRole("link", { name: "Edit reconstruction" }).click();
  await page.getByLabel("Starting stack").fill("100.25");
  await page.getByRole("button", { name: "Save reconstruction" }).click();
  await expect(page.getByRole("link", { name: "Revision 2" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByText("Delete hand", { exact: true }).click();
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Permanently delete" }).click();
  await expect(page).toHaveURL("/hand-history");
});

test("paginates filtered hands on the server", async ({ page }) => {
  const prefix = "paged-" + randomUUID();
  const fixture = readFileSync(
    "src/application/poker/parsing/fixtures/walk.txt",
    "utf8",
  );
  const batch = Array.from({ length: 26 }, (_, i) =>
    fixture.replace("PokerIQ/1\twalk", "PokerIQ/1\t" + prefix + "-" + i),
  ).join("");
  await importFile(page.request, batch);
  await page.goto("/hand-history?q=" + prefix);
  await expect(page.getByText("26 hands", { exact: true })).toBeVisible();
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(25);
  await page.getByRole("link", { name: "Next", exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(3);
});
