import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import { scopedSample } from "@/application/poker/analysis/scoped-sample";
import Link from "next/link";
import { analysis } from "@/application/poker/analysis/http";
import {
  defaultConfig,
  pageSize,
  path,
  validateConfig,
} from "@/application/poker/analysis/model";
import { decode, encode, readDrill } from "@/application/poker/analysis/report";
import { isUuid } from "@/application/poker/imports/model";
import type { Query } from "@/application/poker/statistics/study";
import { AnalysisEditor } from "@/components/analysis/editor";
import { AnalysisResults } from "@/components/analysis/results";

export const metadata = { title: "Advanced Analysis" };
export const maxDuration = 30;
export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const active = isUuid(query.saved) ? query.saved : undefined;
  const repo = await analysis();
  const [saved, selected, options] = await Promise.all([
    repo.saved(),
    active ? repo.one(active).catch(() => null) : null,
    repo.filterOptions(),
  ]);
  let config = {
    ...defaultConfig,
    sample: scopedSample(analyticalScope(query).params),
  };
  let message = "";
  try {
    if (active && !selected)
      throw new Error("This saved configuration is unavailable.");
    if (query.a !== undefined) config = decode(query.a);
    else if (selected) config = validateConfig(selected.definition);
    encode(config);
  } catch (error) {
    config = defaultConfig;
    message =
      error instanceof Error
        ? error.message
        : "This saved configuration is unavailable.";
  }
  const page =
    typeof query.page === "string" && /^\d{1,4}$/.test(query.page)
      ? Math.min(Number(query.page), 2083)
      : 0;
  const drill = readDrill(query, config);
  const result = message
    ? null
    : await repo
        .report(config, page * pageSize, pageSize, drill)
        .catch((error) => {
          message =
            error instanceof Error
              ? error.message
              : "This report could not be loaded.";
          return null;
        });
  return (
    <div className="mx-auto min-w-0 max-w-[100rem] space-y-4">
      <header className="space-y-1">
        <Link
          href={analyticalUrl("/reports", query)}
          className="text-xs text-primary underline"
        >
          Reports
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Advanced Analysis
        </h1>
        <p className="text-sm text-muted-foreground">
          Explore completed hands, build custom reports, and compare historical
          samples.
        </p>
      </header>
      {config.cashOnly && (
        <p className="text-sm text-muted-foreground">
          Cash games only · diagnostic report scope
        </p>
      )}
      <AnalysisEditor
        key={encode(config) + (active ?? "")}
        initial={config}
        saved={saved}
        options={options}
        active={selected?.id}
      >
        {message && (
          <div
            role="alert"
            className="rounded-lg border border-border p-3 text-sm"
          >
            {message}{" "}
            <Link className="text-primary underline" href={path}>
              Open a new analysis
            </Link>
          </div>
        )}
        {result && (
          <AnalysisResults
            config={config}
            report={result}
            drill={drill}
            page={page}
          />
        )}
      </AnalysisEditor>
    </div>
  );
}
