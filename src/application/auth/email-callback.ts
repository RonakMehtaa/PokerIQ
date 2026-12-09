import { NextResponse, type NextRequest } from "next/server";
import { getAuthConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";

export async function completeEmailAuth(
  request: NextRequest,
  flow: "verify" | "recover",
) {
  const config = getAuthConfig();
  const origin = config?.origin ?? request.nextUrl.origin;
  function finish(path: string) {
    const result = NextResponse.redirect(new URL(path, origin), 303);
    result.headers.set("Cache-Control", "private, no-store");
    result.headers.set("Referrer-Policy", "no-referrer");
    return result;
  }

  if (!config) return finish("/login");
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const client = await createSupabaseServerClient(config, true);

  if (code && code.length <= 512 && !tokenHash) {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (!error && data.session) {
      return finish(flow === "recover" ? "/reset-password" : "/");
    }
  }

  if (
    flow === "verify" &&
    !code &&
    tokenHash &&
    tokenHash.length <= 512 &&
    type === "invite"
  ) {
    const { data, error } = await client.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (!error && data.session) return finish("/reset-password");
  }

  return finish("/verify-email?status=invalid");
}
