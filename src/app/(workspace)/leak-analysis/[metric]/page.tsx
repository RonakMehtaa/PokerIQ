import { notFound } from "next/navigation";
import { DiagnosticsPage } from "@/components/diagnostics/page";
import { metrics, type Metric } from "@/application/poker/analysis/model";
import type { Query } from "@/application/poker/statistics/study";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ metric: string }>;
  searchParams: Promise<Query>;
}) {
  const { metric } = await params;
  if (!Object.hasOwn(metrics, metric)) notFound();
  return (
    <DiagnosticsPage query={await searchParams} metric={metric as Metric} />
  );
}
