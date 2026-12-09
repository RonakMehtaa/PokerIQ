import "server-only";
import { getAuthConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";
import { LibraryRepository } from "@/data/supabase/library-repository";
import { ImportError, isUuid } from "../imports/model";

export async function library(method = "GET", origin?: string | null) {
  const cfg = getAuthConfig();
  if (!cfg)
    throw new ImportError(
      503,
      "library_unavailable",
      "The hand library is unavailable in this environment.",
    );
  if (method !== "GET" && origin !== cfg.origin)
    throw new ImportError(
      403,
      "origin",
      "Submit changes from the PokerIQ workspace.",
    );
  const db = await createSupabaseServerClient(cfg, method !== "GET");
  const claims = await db.auth.getClaims();
  if (claims.error || !isUuid(claims.data?.claims.sub))
    throw new ImportError(
      401,
      "unauthorized",
      "Sign in to open the hand library.",
    );
  return {
    repo: new LibraryRepository(db, claims.data.claims.sub),
    owner: claims.data.claims.sub,
    db,
  };
}
