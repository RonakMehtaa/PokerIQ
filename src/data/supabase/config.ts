import "server-only";

function trustedUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    )
      return null;
    if (url.protocol === "https:") return url;
    if (
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
      return url;
  } catch {
    return null;
  }
  return null;
}

function isPublicKey(key: string) {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    const parts = key.split(".");
    return (
      parts.length === 3 &&
      JSON.parse(Buffer.from(parts[1], "base64url").toString()).role === "anon"
    );
  } catch {
    return false;
  }
}

export function getAuthConfig() {
  // Preview deployments must never use production user data, even if an environment variable is mis-scoped.
  if (process.env.VERCEL_ENV === "preview") return null;

  const providerUrl = trustedUrl(process.env.SUPABASE_URL);
  const origin = trustedUrl(process.env.POKERIQ_APP_URL);
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!providerUrl || !origin || !key || !isPublicKey(key)) return null;

  return {
    providerUrl: providerUrl.origin,
    key,
    origin: origin.origin,
    secure: origin.protocol === "https:",
    allowRegistration: process.env.POKERIQ_ALLOW_REGISTRATION === "true",
  };
}

export type AuthConfig = NonNullable<ReturnType<typeof getAuthConfig>>;
