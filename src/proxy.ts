import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isWorkspacePath } from "@/application/auth/destinations";
import { getAuthConfig } from "@/data/supabase/config";
import { authCookieOptions } from "@/data/supabase/server";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const auth = getAuthConfig();
  let response = NextResponse.next({ request });
  let authenticated = false;

  if (auth) {
    const client = createServerClient(auth.providerUrl, auth.key, {
      cookieOptions: authCookieOptions(auth),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(changes) {
          for (const { name, value } of changes)
            request.cookies.set(name, value);
          const refreshed = NextResponse.next({ request });
          for (const cookie of response.cookies.getAll())
            refreshed.cookies.set(cookie);
          for (const { name, value, options } of changes)
            refreshed.cookies.set(name, value, options);
          response = refreshed;
        },
      },
    });
    const { data, error } = await client.auth.getClaims();
    authenticated = !error && Boolean(data?.claims.sub);
  }

  if (isWorkspacePath(pathname) && !authenticated) {
    const login = new URL("/login", auth?.origin ?? request.nextUrl.origin);
    if (pathname !== "/") login.searchParams.set("next", pathname);
    const redirected = NextResponse.redirect(login);
    for (const cookie of response.cookies.getAll())
      redirected.cookies.set(cookie);
    response = redirected;
  }

  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|offline-logger|manifest\\.webmanifest|api/health|auth/callback|auth/recovery|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
