import "server-only";
import { library } from "@/application/poker/library/http";
import { DiagnosticsRepository } from "@/data/supabase/diagnostics-repository";
import { AnalysisRepository } from "@/data/supabase/analysis-repository";
export async function diagnosticStudy(method = "GET", origin?: string | null) {
  const { db, owner } = await library(method, origin);
  return {
    db,
    repository: new DiagnosticsRepository(db, owner),
    analysis: new AnalysisRepository(db, owner),
  };
}
