import { analyticalScope } from "@/application/poker/analytics/scope";
import { scopedSample } from "@/application/poker/analysis/scoped-sample";
import Link from "next/link";
import { diagnosticStudy } from "@/application/poker/diagnostics/http";
import {
  decodeDiagnostic,
  defaultDiagnostic,
  validateDiagnostic,
} from "@/application/poker/diagnostics/model";
import { rateGroups, type Rate } from "@/domain/poker/diagnostics/definitions";
import { metrics, type Metric } from "@/application/poker/analysis/model";
import { isUuid } from "@/application/poker/imports/model";
import { DiagnosticsWorkspace } from "@/components/diagnostics/workspace";
import type { Query } from "@/application/poker/statistics/study";

export async function DiagnosticsPage({
  query,
  metric,
}: {
  query: Query;
  metric?: Metric;
}) {
  const { repository, analysis } = await diagnosticStudy();
  const [study, options] = await Promise.all([
    repository.list(),
    analysis.filterOptions(),
  ]);
  const review = isUuid(query.review)
    ? study.reviews.find((r) => r.id === query.review && r.metric === metric)
    : undefined;
  const fallback = defaultDiagnostic();
  const scope = analyticalScope(query).params;
  if (Object.keys(scope).length) {
    fallback.a = scopedSample(scope);
    fallback.b = undefined;
  }
  if (metric) {
    const rateCategory = (
      Object.keys(rateGroups) as (keyof typeof rateGroups)[]
    ).find((k) => (rateGroups[k] as readonly Rate[]).includes(metric as Rate));
    fallback.category =
      rateCategory ??
      (metric === "hands"
        ? "quality"
        : ["adjusted", "covered_adjustment"].includes(metric)
          ? "variance"
          : "financial");
  }
  let initial = fallback,
    message = "";
  try {
    if (query.review && !review)
      throw new Error("This saved observation is unavailable.");
    if (review) initial = validateDiagnostic(review.configuration);
    else if (query.d) initial = decodeDiagnostic(query.d);
  } catch (error) {
    message =
      error instanceof Error
        ? error.message
        : "The diagnostic view is unavailable.";
  }
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header className="space-y-1">
        <Link
          href="/reports/analysis"
          className="text-xs text-primary underline"
        >
          Advanced Analysis
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Study Diagnostics
        </h1>
        <p className="text-sm text-muted-foreground">
          {metric
            ? "Evidence detail · " + metrics[metric].title
            : "Compare historical cash-game observations and organize completed-hand review."}
        </p>
      </header>
      <DiagnosticsWorkspace
        key={String(query.d ?? "") + (metric ?? "") + (review?.id ?? "")}
        initial={initial}
        options={options}
        study={study}
        metric={metric}
        review={review}
        auto={
          !message &&
          Boolean(query.d || review || metric || Object.keys(scope).length)
        }
        message={message}
      />
    </div>
  );
}
