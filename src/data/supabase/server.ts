import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { AuthConfig } from "./config";

export function authCookieOptions(config: AuthConfig) {
  return {
    httpOnly: true,
    secure: config.secure,
    sameSite: "lax",
    path: "/",
  } as const;
}

export async function createSupabaseServerClient(
  config: AuthConfig,
  writable = false,
) {
  const jar = await cookies();
  return createServerClient(config.providerUrl, config.key, {
    cookieOptions: authCookieOptions(config),
    cookies: {
      getAll: () => jar.getAll(),
      setAll(changes) {
        // Server Components are read-only. The request proxy handles refresh writes.
        if (!writable) return;
        for (const { name, value, options } of changes)
          jar.set(name, value, options);
      },
    },
  });
}
