import "server-only";
import type { Aggregate, Scope } from "@/application/poker/intelligence/model";
import { ImportError } from "@/application/poker/imports/model";
import { jsonEvidence, type PokerClient } from "./hand-repository";

export async function readAssessment(db: PokerClient, scope: Scope) {
  const { data, error } = await db.rpc("poker_assessment_evidence", {
    p_a: jsonEvidence(scope.current)!,
    ...(scope.baseline && { p_b: jsonEvidence(scope.baseline)! }),
  });
  if (error?.code === "54000" || error?.code === "57014")
    throw new ImportError(
      503,
      "assessment_scope",
      "Choose a shorter date range or fewer sessions and retry.",
    );
  if (error || !data)
    throw new ImportError(
      503,
      "assessment_unavailable",
      "The assessment is temporarily unavailable. Your detailed statistics are still accessible.",
    );
  return data as unknown as Aggregate;
}
