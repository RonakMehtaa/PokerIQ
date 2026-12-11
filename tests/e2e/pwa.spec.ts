import { randomUUID } from "node:crypto";
import {
  devices,
  expect,
  test,
  type Locator,
  type Page,
} from "@playwright/test";
import { initialPassword, registerTestUser, testEmail } from "./auth-mail";
import type { LiveSession } from "../../src/application/poker/live/model";

const origin = "http://127.0.0.1:3100";
const passphrase = "Synthetic offline passphrase 123";
const headers = { origin };
async function startCash(page: Page) {
  const started = await page.request.post("/api/live-poker", {
    headers,
    data: {
      action: "start",
      request: randomUUID(),
      mode: "cash",
      values: {
        venue: "Offline synthetic room",
        currency: "CAD",
        scale: 2,
        capacity: 6,
        small: "1",
        big: "2",
        initial: "200",
      },
    },
  });
  expect(started.ok(), await started.text()).toBe(true);
  return ((await started.json()) as LiveSession[])[0];
}
async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(initialPassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
}
test("installable shell only caches public assets and syncs durable private drafts after reconnect", async ({
  browser,
  browserName,
  request,
}) => {
  test.setTimeout(140000);
  const mobile =
    browserName === "webkit"
      ? devices["iPhone 15"]
      : {
          viewport: { width: 390, height: 844 },
          hasTouch: true,
          isMobile: true,
        };
  const context = await browser.newContext({
    ...mobile,
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const act = async (node: Locator) => {
    await node.tap();
  };
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const email = testEmail();
  try {
    await registerTestUser(page, request, email);
    await expect(
      page.getByRole("heading", { name: "Get started with PokerIQ" }),
    ).toBeVisible();
    await act(button("Dismiss getting started"));
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Get started with PokerIQ" }),
    ).toHaveCount(0);
    const session = await startCash(page);
    await page.goto("/live-poker");
    await expect(
      page.getByRole("heading", { name: "Offline synthetic room" }),
    ).toBeVisible();
    await expect
      .poll(
        () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
        { timeout: 15000 },
      )
      .toBe(true);
    const manifest = await page.request.get("/manifest.webmanifest");
    expect(await manifest.json()).toMatchObject({
      name: "PokerIQ",
      start_url: "/",
      display: "standalone",
    });
    const assets = await page.evaluate(async () => {
      const names = (await caches.keys()).filter((name) =>
        name.startsWith("pokeriq-shell-"),
      );
      return Promise.all(
        names.map(async (name) =>
          (await (await caches.open(name)).keys()).map(
            (request) => new URL(request.url).pathname,
          ),
        ),
      );
    });
    expect(assets.flat()).toContain("/offline-logger");
    expect(
      assets
        .flat()
        .every(
          (path) =>
            path === "/offline-logger" ||
            path.startsWith("/pwa/") ||
            path.startsWith("/_next/static/"),
        ),
    ).toBe(true);
    await act(page.getByText("Offline logging", { exact: true }));
    await page.getByLabel("Offline passphrase").fill(passphrase);
    await act(button("Prepare offline logger"));
    await expect(
      page.getByText("This cash session is ready in the offline logger."),
    ).toBeVisible();
    await act(
      page.getByRole("link", { name: "Open offline logger", exact: true }),
    );
    await page.getByLabel("Offline passphrase").fill(passphrase);
    await act(button("Unlock offline logger"));
    await expect(button("New offline hand")).toBeVisible();

    await context.setOffline(true);
    await expect(
      page.getByText("Offline · 0 pending on this device"),
    ).toBeVisible();
    await act(button("New offline hand"));
    await act(button("BTN"));
    await act(button("Raise to"));
    await act(button("$15"));
    await expect(
      page.getByRole("list", { name: "Preflop timeline" }),
    ).toContainText("Hero — Raise to $15");
    await expect(
      page.getByText("Offline draft saved on this device", { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Offline Logger" }),
    ).toBeVisible();
    await page.getByLabel("Offline passphrase").fill("Invalid test passphrase");
    await act(button("Unlock offline logger"));
    await expect(
      page.getByRole("alert").filter({ hasText: "did not unlock" }),
    ).toBeVisible();
    await page.getByLabel("Offline passphrase").fill(passphrase);
    await act(button("Unlock offline logger"));
    await act(button("Resume offline draft"));
    await expect(
      page.getByRole("list", { name: "Preflop timeline" }),
    ).toContainText("Hero — Raise to $15");
    await act(button("Queue entire hand"));
    await expect(
      page.getByText("Hand saved on this device · pending synchronization."),
    ).toBeVisible();
    const ciphertextOnly = await page.evaluate(
      () =>
        new Promise<boolean>((resolve, reject) => {
          const req = indexedDB.open("pokeriq-offline-v1", 1);
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const all = db.transaction("vaults").objectStore("vaults").getAll();
            all.onsuccess = () => {
              resolve(
                all.result.length === 1 &&
                  all.result[0].cipher instanceof ArrayBuffer &&
                  !JSON.stringify(all.result).includes("draft"),
              );
              db.close();
            };
          };
        }),
    );
    expect(ciphertextOnly).toBe(true);
    await context.clearCookies();
    await context.setOffline(false);
    await expect(page.getByText(/Authentication required/)).toBeVisible();
    await expect(page.getByText(/Last server-confirmed save/)).toHaveCount(0);
    await signIn(page, email);
    await page.goto("/offline-logger");
    await page.getByLabel("Offline passphrase").fill(passphrase);
    await act(button("Unlock offline logger"));
    await act(button("Sync pending hands"));
    await expect(page.getByText(/Last server-confirmed save/)).toBeVisible();
    await expect(
      page.getByText("No hands awaiting synchronization."),
    ).toBeVisible();
    const saved = await page.request.get(
      "/api/live-poker?session=" + session.id,
    );
    const count = (await saved.json()).count;
    expect(count).toBe(1);
    await page.goto("/offline-logger");
    await page.getByLabel("Offline passphrase").fill(passphrase);
    await act(button("Unlock offline logger"));
    await expect(
      page.getByText("No hands awaiting synchronization."),
    ).toBeVisible();
    expect(
      (
        await (
          await page.request.get("/api/live-poker?session=" + session.id)
        ).json()
      ).count,
    ).toBe(1);

    // New queue item conflicts if the online session is closed before foreground sync.
    await context.setOffline(true);
    await act(button("New offline hand"));
    await act(button("Fold"));
    await act(button("Queue entire hand"));
    const ended = await page.request.post("/api/live-poker", {
      headers,
      data: {
        action: "end",
        request: randomUUID(),
        session: session.id,
        version: session.version,
        values: { cashOut: "205" },
      },
    });
    expect(ended.ok(), await ended.text()).toBe(true);
    await context.setOffline(false);
    await expect(page.getByText(/Conflict requiring review/)).toBeVisible();
    await expect(button("Export hand for recovery")).toBeVisible();
    await page.goto("/settings");
    await act(page.getByLabel("Account menu"));
    page.once("dialog", (dialog) => void dialog.accept());
    await act(button("Sign out"));
    await expect(
      page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    await page.goto("/offline-logger");
    await expect(
      page.getByText(/prepare an active cash session/),
    ).toBeVisible();
    await expect(page.getByLabel("Offline passphrase")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("records the three-street mobile logger scenario and starts the next hand", async ({
  browser,
  browserName,
  request,
}) => {
  test.setTimeout(60000);
  const context = await browser.newContext({
    ...(browserName === "webkit"
      ? devices["iPhone 15"]
      : {
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
        }),
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  try {
    await registerTestUser(page, request, testEmail());
    const session = await startCash(page);
    await page.goto("/live-poker");
    await page.getByRole("button", { name: "Log Hand", exact: true }).tap();
    let taps = 0;
    const tap = async (name: string, role: "button" | "summary" = "button") => {
      taps++;
      const control =
        role === "button"
          ? page.getByRole("button", { name, exact: true })
          : page
              .locator("summary")
              .filter({ hasText: new RegExp("^" + name + "$") });
      await control.tap();
    };
    const step = (street: string) =>
      page.getByRole("list", { name: street + " timeline" });
    const time = performance.now();
    await tap("BTN");
    await tap("Raise to");
    await tap("More amounts", "summary");
    await tap("$12");
    const call = page
      .getByRole("button", { name: /^Call(?: \$[0-9.]+)?$/ })
      .first();
    if ((await call.textContent())?.trim() === "Call") {
      taps++;
      await call.tap();
      await tap("More amounts", "summary");
      await tap("$12");
    } else {
      taps++;
      await call.tap();
    }
    await expect(step("Preflop").getByRole("listitem")).toHaveText([
      /Hero — Raise to \$12/,
      /Opponent — Call/,
    ]);
    await tap("Board cards", "summary");
    await tap("Flop 1 unknown");
    await tap("A");
    await tap("Hearts");
    await tap("K");
    await tap("Clubs");
    await tap("5");
    await tap("Spades");
    await tap("Flop");
    await tap("Bet");
    await tap("$15");
    await tap("Call");
    await tap("$15");
    await expect(step("Flop").getByRole("listitem")).toHaveText([
      /Hero — Bet \$15/,
      /Opponent — Call\s*\$15/,
    ]);
    await tap("8");
    await tap("Diamonds");
    await tap("Turn");
    await tap("Bet");
    await tap("$20");
    await tap("Fold");
    await expect(step("Turn").getByRole("listitem")).toHaveText([
      /Hero — Bet \$20/,
      /Opponent — Fold/,
    ]);
    await tap("Save hand and start next");
    await expect(
      page.getByRole("status").filter({ hasText: "1 recorded" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Card 1 unknown", exact: true }),
    ).toBeVisible();
    const row = (
      await (
        await page.request.get("/api/live-poker?session=" + session.id)
      ).json()
    ).hands[0];
    expect(row.draft.board.slice(0, 4)).toEqual(["Ah", "Kc", "5s", "8d"]);
    expect(row.draft.actions).toHaveLength(6);
    console.log(
      "M10 scenario A",
      browserName,
      taps,
      "taps",
      Math.round(performance.now() - time),
      "ms automated",
    );
    for (const viewport of [
      { width: 320, height: 640 },
      { width: 375, height: 667 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(viewport);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(viewport.width);
    }
  } finally {
    await context.close();
  }
});
