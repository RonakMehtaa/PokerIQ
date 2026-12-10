import "server-only";
import { getAuthConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";
import { StatisticsRepository } from "@/data/supabase/statistics-repository";
import { ImportError, isUuid } from "@/application/poker/imports/model";

export async function statistics(method = "GET", origin?: string | null) {
  const config = getAuthConfig();
  if (!config)
    throw new ImportError(
      503,
      "stats_unavailable",
      "Statistics are unavailable in this environment.",
    );
  if (method !== "GET" && origin !== config.origin)
    throw new ImportError(
      403,
      "stats_origin",
      "Run calculations from the PokerIQ workspace.",
    );
  const db = await createSupabaseServerClient(config, method !== "GET");
  const result = await db.auth.getClaims();
  if (result.error || !isUuid(result.data?.claims.sub))
    throw new ImportError(401, "stats_auth", "Sign in to open statistics.");
  return new StatisticsRepository(db);
}
