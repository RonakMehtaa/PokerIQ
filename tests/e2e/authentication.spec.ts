import { expect, test } from "@playwright/test";
import {
  initialPassword,
  openAuthEmail,
  registerTestUser,
  testEmail,
} from "./auth-mail";

test("protects routes and rejects forged return and callback destinations", async ({
  page,
}) => {
  await page.goto("/sessions");
  await expect(page).toHaveURL(/\/login\?next=%2Fsessions$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.goto(
    "/auth/callback?code=invalid&next=https%3A%2F%2Foutside.example",
  );
  await expect(page).toHaveURL(/\/verify-email\?status=invalid$/);
  await page.goto("/reset-password");
  await expect(
    page.getByRole("button", { name: "Update password" }),
  ).toHaveCount(0);
});

test("verifies email, persists sessions, signs out, and resets the password", async ({
  page,
  request,
}) => {
  const email = testEmail();
  await registerTestUser(page, request, email);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.locator('summary[aria-label="Account menu"]').click();
  await page.getByRole("link", { name: "Account settings" }).click();
  await expect(
    page.getByRole("heading", { name: "Account settings" }),
  ).toBeVisible();
  await expect(page.locator("dd")).toHaveText(email);
  await page.locator('summary[aria-label="Account menu"]').click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.goto("/sessions");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(
    page.getByRole("heading", { name: "Forgot password?" }),
  ).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText(
    "If this address can receive",
  );
  await openAuthEmail(page, request, email, /reset/i);

  const newPassword = initialPassword + "-reset";
  await expect(
    page.getByRole("heading", { name: "Reset password" }),
  ).toBeVisible();
  await page.getByLabel("New password").fill(newPassword);
  await page.getByLabel("Confirm password").fill(newPassword);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByRole("status")).toContainText("Password updated");
  await page.goto("/login?next=%2Fsessions");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(newPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Sessions", level: 1 }),
  ).toBeVisible();
});
