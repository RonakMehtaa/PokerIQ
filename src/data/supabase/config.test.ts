import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { getAuthConfig } from "./config";

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubEnv("POKERIQ_ALLOW_REGISTRATION", undefined);
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_example");
  vi.stubEnv("POKERIQ_APP_URL", "https://pokeriq.example");
});
afterEach(() => vi.unstubAllEnvs());

describe("authentication configuration", () => {
  it("uses HTTPS cookies and closes registration by default", () => {
    expect(getAuthConfig()).toMatchObject({
      secure: true,
      allowRegistration: false,
    });
  });

  it("fails closed in preview even when production settings were copied there", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(getAuthConfig()).toBeNull();
  });

  it("rejects privileged keys and untrusted callback origins", () => {
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_secret_example");
    expect(getAuthConfig()).toBeNull();
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_example");
    vi.stubEnv("POKERIQ_APP_URL", "http://pokeriq.example");
    expect(getAuthConfig()).toBeNull();
  });
});
