import "server-only";
import { analysisUrl } from "@/application/poker/analysis/report";
import { defaultConfig, type Config } from "@/application/poker/analysis/model";
import { diagnostics } from "@/application/poker/diagnostics/compute";
import { defaultDiagnostic } from "@/application/poker/diagnostics/model";
import { diagnosticStudy } from "@/application/poker/diagnostics/http";
import { readAssessment } from "@/data/supabase/intelligence-repository";
import { assess, composition } from "./engine";
import type { Finding, Scope } from "./model";

export async function gameAssessment(scope: Scope) {
  const { db, repository } = await diagnosticStudy();
  const evidence = await readAssessment(db, scope);
  const a = evidence.samples.a,
    b = evidence.samples.b;
  if (
    scope.baseline &&
    a &&
    b &&
    scope.current.population === "representative" &&
    !evidence.overlap &&
    !composition(evidence).length &&
    a.completed_sessions >= 12 &&
    b.completed_sessions >= 12 &&
    a.selected + b.selected <= 6000 &&
    scope.params.mode !== "tournament" &&
    evidence.mix.every(
      (row) => row.dimension !== "game format" || row.context === "cash",
    )
  ) {
    const config = {
      ...defaultDiagnostic(),
      a: scope.current,
      b: scope.baseline,
    };
    const snapshot = await repository.snapshot(config).catch(() => null);
    if (
      snapshot?.samples.a?.hands === a.selected &&
      snapshot?.samples.b?.hands === b.selected
    )
      return assess(evidence, scope, diagnostics(snapshot, config).results);
  }
  return assess(evidence, scope);
}

export function findingReport(finding: Finding) {
  const report = finding.report;
  if (!report) return null;
  const config: Config = {
    ...defaultConfig,
    kind: "report",
    name: finding.title,
    template: "situation",
    sample: finding.scope.current,
    ...(finding.category === "change" &&
      finding.scope.baseline && {
        compare: finding.scope.baseline,
        contexts: true,
      }),
    groups: report.dimension ? [report.dimension] : [],
    metrics: ["hands", report.metric],
  };
  return analysisUrl(config, {
    ...(report.value && { first: report.value }),
    ...(report.unit && {
      metric: report.metric,
      unit: report.unit,
      bucket: "denominator",
    }),
  });
}
