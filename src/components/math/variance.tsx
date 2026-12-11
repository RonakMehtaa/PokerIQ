import Link from "next/link";
import { ProfitChart } from "@/components/finance/chart";
import { Summary } from "@/components/finance/shared";
import { money, unitText } from "@/application/poker/finance/report";
import {
  microMoney,
  type VarianceReport,
} from "@/application/poker/math/report";
import { varianceUrl } from "@/application/poker/math/http";
import type { Query } from "@/application/poker/statistics/study";
import { buttonVariants } from "@/components/ui/button";

const seriesNames = {
  actual: "Actual reconciled results",
  adjusted: "All-in adjusted results",
  delta: "Covered runout adjustment",
};
export function VarianceChart({
  report,
  query,
  linkPath,
}: {
  report: VarianceReport;
  query: Query;
  linkPath?: string;
}) {
  const selected =
    query.series === "actual" || query.series === "delta"
      ? query.series
      : "adjusted";
  const unit = report.unit;
  const divisor = 10 ** (Number(unit?.split(":")[1] ?? 0) + 6);
  const series = report.series[selected].map((point) => ({
    ...point,
    delta: Number(point.increment) / divisor,
    total: Number(point.cumulative) / divisor,
    shownDelta: microMoney(point.increment, unit),
    shownTotal: microMoney(point.cumulative, unit),
    shownSpan: microMoney(point.spanDelta, unit),
    href: varianceUrl(query, {
      unit: unit ?? undefined,
      day: point.day,
      page: undefined,
    }),
  }));
  const totals = report.totals;
  const coverage = totals.eligible
    ? ((100 * totals.adjusted) / totals.eligible).toFixed(1) + "%"
    : "Unavailable";
  return (
    <section aria-label="All-in variance chart" className="min-w-0 space-y-3">
      <h2 className="text-lg font-semibold">All-in variance</h2>
      <p className="text-sm text-muted-foreground">
        Both result series use the same reconciled cash-hand sample. Pending,
        excluded and ordinary hands retain their actual result. Session cash
        flow is reported separately.
      </p>
      <nav className="flex flex-wrap gap-2" aria-label="Variance series">
        {Object.entries(seriesNames).map(([id, label]) => (
          <Link
            key={id}
            href={varianceUrl(
              query,
              {
                unit: unit ?? undefined,
                series: id,
                ...(linkPath ? { variance: "1" } : {}),
              },
              linkPath,
            )}
            className={buttonVariants(
              selected === id ? "default" : "outline",
              "min-h-11",
            )}
            aria-current={selected === id ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      <ProfitChart
        points={series}
        basis={seriesNames[selected]}
        unit={unitText(unit)}
        style="cumulative"
      />
      <Summary
        entries={[
          {
            label: "Actual reconciled net",
            value: money(totals.actual, unit),
            basis: `${totals.reconciled} reconciled hands`,
          },
          {
            label: "Adjusted net",
            value: microMoney(totals.adjusted_net, unit),
            basis: "Same reconciled sample",
          },
          {
            label: "Covered adjustment",
            value: microMoney(totals.delta, unit),
            basis: `${totals.adjusted} hands adjusted`,
          },
          {
            label: "Coverage",
            value: coverage,
            basis: `${totals.adjusted} of ${totals.eligible} eligible hero hands`,
          },
        ]}
      />
    </section>
  );
}
