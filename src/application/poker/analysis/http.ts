import "server-only";
import { library } from "@/application/poker/library/http";
import { AnalysisRepository } from "@/data/supabase/analysis-repository";

export async function analysis(method = "GET", origin?: string | null) {
  const { db, owner } = await library(method, origin);
  return new AnalysisRepository(db, owner);
}
