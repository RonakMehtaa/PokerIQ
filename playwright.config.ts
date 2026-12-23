import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";
const localSupabaseUrl = "http://127.0.0.1:54321";

if (process.env.SUPABASE_URL && process.env.SUPABASE_URL !== localSupabaseUrl) {
  throw new Error(
    "Playwright requires the isolated local Supabase stack on port 54321.",
  );
}

export default defineConfig({
  testDir: "./tests/e2e",
  use: {
    baseURL,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    { name: "auth setup", testMatch: "**/auth.setup.ts" },
    { name: "authentication", testMatch: "**/authentication.spec.ts" },
    {
      name: "workspace",
      testMatch: [
        "**/navigation.spec.ts",
        "**/overview.spec.ts",
        "**/hand-imports.spec.ts",
        "**/hand-library.spec.ts",
        "**/hand-lab.spec.ts",
        "**/live-poker.spec.ts",
        "**/statistics.spec.ts",
        "**/archives.spec.ts",
        "**/study-reports.spec.ts",
        "**/finance.spec.ts",
        "**/replay.spec.ts",
        "**/equity.spec.ts",
        "**/variance.spec.ts",
        "**/analysis.spec.ts",
        "**/diagnostics.spec.ts",
        "**/pwa.spec.ts",
      ],
      dependencies: ["auth setup"],
      use: { storageState: "playwright/.auth/user.json" },
    },
    ...(process.env.POKERIQ_WEBKIT === "1"
      ? [
          {
            name: "live-webkit",
            testMatch: [
              "**/live-poker.spec.ts",
              "**/archives.spec.ts",
              "**/study-reports.spec.ts",
              "**/finance.spec.ts",
              "**/replay.spec.ts",
              "**/equity.spec.ts",
              "**/variance.spec.ts",
              "**/analysis.spec.ts",
              "**/diagnostics.spec.ts",
              "**/pwa.spec.ts",
            ],
            dependencies: ["auth setup"],
            use: {
              ...devices["iPhone 15"],
              storageState: "playwright/.auth/user.json",
            },
          },
        ]
      : []),
  ],
  webServer: {
    command: "npm start -- --hostname 127.0.0.1 --port 3100",
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    env: {
      SUPABASE_URL: localSupabaseUrl,
      POKERIQ_APP_URL: baseURL,
      POKERIQ_ALLOW_REGISTRATION: "true",
    },
  },
});
