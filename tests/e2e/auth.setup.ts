import { test } from "@playwright/test";
import { registerTestUser, testEmail } from "./auth-mail";

test("prepare a verified local workspace user", async ({ page, request }) => {
  await registerTestUser(page, request, testEmail());
  await page.context().storageState({ path: "playwright/.auth/user.json" });
});
