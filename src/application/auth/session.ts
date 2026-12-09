import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { getAuthConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";

export const getIdentity = cache(async () => {
  const config = getAuthConfig();
  if (!config) return null;

  const client = await createSupabaseServerClient(config);
  const { data, error } = await client.auth.getClaims();
  if (error || !data?.claims.sub) return null;

  const { sub, email } = data.claims;
  return { id: sub, email: typeof email === "string" ? email : null };
});

export async function requireIdentity() {
  const identity = await getIdentity();
  if (!identity) redirect("/login");
  return identity;
}
