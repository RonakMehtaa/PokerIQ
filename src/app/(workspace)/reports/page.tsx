import { statistics } from "@/application/poker/statistics/http";
import { analyticalUrl } from "@/application/poker/analytics/scope";
import Link from "next/link";
import { ChartNoAxesCombined, Grid3X3, TrendingUp } from "lucide-react";
import { varianceUrl } from "@/application/poker/math/http";
import { analysis } from "@/application/poker/analysis/http";
import {
  templateHref,
  templatePath,
  templates,
  isTemplate,
  type TemplateId,
} from "@/application/poker/analysis/templates";
import { AnalyticalHeader, ScopeControls } from "@/components/analytics/scope";
import { ReportPanel, reportLink } from "@/components/statistics/report";
import { buttonVariants } from "@/components/ui/button";
import type { Query } from "@/application/poker/statistics/study";

export const metadata = { title: "Reports" };
const categories = [
  "Profitability",
  "Preflop decisions",
  "Postflop decisions",
  "Starting hands",
  "Positional analysis",
  "Pot and stack analysis",
  "Showdown",
  "Variance",
];

export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const repo = await analysis();
  const [saved, options] = await Promise.all([
    repo.saved(),
    statistics().then((stats) => stats.analyticalOptions()),
  ]);
  const ready = saved.flatMap((item) => {
    const value = item.definition;
    return value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      "template" in value &&
      isTemplate(value.template)
      ? [{ ...item, template: value.template }]
      : [];
  });
  return (
    <div className="mx-auto max-w-[1450px] min-w-0 space-y-4">
      <AnalyticalHeader
        title="Reports"
        description="Start with a historical question, then narrow the scope to the hands you want to study."
        action={
          <Link
            href={analyticalUrl("/reports/analysis", query)}
            className={buttonVariants("outline", "min-h-9")}
          >
            Custom report builder
          </Link>
        }
      />
      <ScopeControls
        path="/reports"
        query={query}
        options={options}
        units={[]}
      />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {categories.map((category) => {
          const reports = (
            Object.entries(templates) as [
              TemplateId,
              (typeof templates)[TemplateId],
            ][]
          ).filter(([, preset]) => preset.category === category);
          const Icon =
            category === "Variance"
              ? TrendingUp
              : category === "Starting hands"
                ? Grid3X3
                : ChartNoAxesCombined;
          return (
            <section
              key={category}
              className="rounded-lg border border-border bg-card p-3.5"
            >
              <h2 className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <Icon aria-hidden="true" className="size-4" />
                {category}
              </h2>
              <div className="mt-2 divide-y divide-border">
                {reports.map(([id, preset]) => (
                  <Link
                    href={templateHref(id, query)}
                    className="block rounded py-2 hover:text-primary"
                    key={id}
                  >
                    <h3 className="text-base font-semibold">{preset.title}</h3>
                    <p className="text-sm text-muted-foreground">
                      {preset.description}
                    </p>
                  </Link>
                ))}
                {category === "Variance" && (
                  <Link
                    href={varianceUrl(query)}
                    className="block rounded py-2 hover:text-primary"
                  >
                    <h3 className="text-base font-semibold">All-in variance</h3>
                    <p className="text-sm text-muted-foreground">
                      Compare actual results with the supported runout
                      adjustment and see what the evidence covers.
                    </p>
                  </Link>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <ReportPanel
        title="Saved reports"
        action={
          <Link
            href={analyticalUrl("/reports/analysis", query)}
            className={reportLink + " text-xs"}
          >
            Custom reports and saved searches
          </Link>
        }
      >
        {ready.length ? (
          <ul className="divide-y divide-border px-3.5 pb-2">
            {ready.map((item) => (
              <li key={item.id} className="py-2 text-sm">
                <Link
                  className={reportLink}
                  href={templatePath(item.template) + "?saved=" + item.id}
                >
                  {item.name}
                </Link>
                <span className="ml-2 text-xs text-muted-foreground">
                  {templates[item.template].category}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3.5 pb-3 text-sm text-muted-foreground">
            Save a report to reopen its filters and grouping here.
          </p>
        )}
      </ReportPanel>
    </div>
  );
}
