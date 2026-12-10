import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const initialPassword = "PokerIQ-local-12345";
const mailbox = "http://127.0.0.1:54324";

export function testEmail() {
  return `pokeriq-${crypto.randomUUID()}@example.com`;
}

export async function openAuthEmail(
  page: Page,
  request: APIRequestContext,
  email: string,
  subject: RegExp,
) {
  let messageId: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await request.get(`${mailbox}/api/v1/search`, {
          params: { query: `to:${email}` },
        });
        if (!response.ok()) return false;
        const { messages } = (await response.json()) as {
          messages: { ID: string; Subject: string }[];
        };
        messageId = messages.find((item) => subject.test(item.Subject))?.ID;
        return Boolean(messageId);
      },
      { timeout: 15_000 },
    )
    .toBe(true);

  const message = await request.get(`${mailbox}/api/v1/message/${messageId}`);
  const { HTML, Text } = (await message.json()) as {
    HTML: string;
    Text: string;
  };
  const link = (HTML || Text).match(
    /https?:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+/,
  )?.[0];
  expect(link, "Supabase verification link in the local email").toBeTruthy();
  const url = new URL(link!.replaceAll("&amp;", "&"));
  expect(["127.0.0.1", "localhost"]).toContain(url.hostname);
  await page.goto(url.toString());
}

export async function registerTestUser(
  page: Page,
  request: APIRequestContext,
  email: string,
) {
  await page.goto("/register");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("New password").fill(initialPassword);
  const confirmation = page.getByLabel("Confirm password");
  await confirmation.fill(initialPassword);
  await confirmation.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  await openAuthEmail(page, request, email, /confirm/i);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
}
