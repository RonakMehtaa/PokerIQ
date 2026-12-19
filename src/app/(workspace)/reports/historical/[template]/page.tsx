import Link from "next/link";
import { notFound } from "next/navigation";
import { analysis } from "@/application/poker/analysis/http";
import {
  dimensions,
  metrics,
  validateConfig,
} from "@/application/poker/analysis/model";
import { analysisUrl, readDrill } from "@/application/poker/analysis/report";
import {
  isTemplate,
  makeTemplate,
  templateHref,
  templatePath,
  templates,
  templateQuery,
  type TemplateId,
} from "@/application/poker/analysis/templates";
import { analyticalScope } from "@/application/poker/analytics/scope";
import { isUuid } from "@/application/poker/imports/model";
import { statistics } from "@/application/poker/statistics/http";
import { positions } from "@/domain/poker/hand";
import type { Query } from "@/application/poker/statistics/study";
import { AnalyticalHeader, ScopeControls } from "@/components/analytics/scope";
import { ContinueEvidence } from "@/components/analytics/readiness";
import {
  ReadyResults,
  measures,
  type Measure,
} from "@/components/analysis/ready-results";
import { SaveTemplate } from "@/components/analysis/save-template";
import { inputClass, Select } from "@/components/study/shared";
import { reportLink } from "@/components/statistics/report";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Historical report" };
export const maxDuration = 30;

const measureOptions: Record<TemplateId, readonly Measure[]> = {
  situation: ["hands", "net", "net_bb", "bb100"],
  "preflop-action": [
    "hands",
    "net",
    "net_bb",
    "bb100",
    "rfi",
    "cold_call",
    "three_bet",
  ],
  "blind-defense": ["hands", "net", "net_bb", "bb100"],
  "starting-hands": [
    "hands",
    "net_bb",
    "bb100",
    "vpip",
    "pfr",
    "rfi",
    "cold_call",
    "three_bet",
  ],
  position: ["hands", "net", "net_bb", "bb100", "cbet_flop", "wtsd"],
  "pot-type": ["hands", "net", "net_bb", "bb100", "cbet_flop", "wtsd"],
  "stack-depth": [
    "hands",
    "net",
    "net_bb",
    "bb100",
    "rfi",
    "three_bet",
    "cbet_flop",
  ],
  "board-texture": ["hands", "cbet_flop"],
  river: ["hands", "net", "net_bb", "bb100", "wtsd"],
};

export default async function HistoricalReport({
  params,
  searchParams,
}: {
  params: Promise<{ template: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ template }, raw] = await Promise.all([params, searchParams]);
  if (!isTemplate(template)) notFound();
  const id = template,
    preset = templates[id],
    path = templatePath(id);
  const [repo, statRepo] = await Promise.all([analysis(), statistics()]);
  let query = raw;
  let savedError = "";
  if (isUuid(raw.saved)) {
    try {
      const config = validateConfig((await repo.one(raw.saved)).definition);
      if (config.template !== id)
        throw new Error("This configuration belongs to a different report.");
      query = templateQuery(config);
    } catch (error) {
      savedError =
        error instanceof Error ? error.message : "Saved report unavailable.";
    }
  }
  const { params: scope } = analyticalScope(query);
  const config = makeTemplate(id, query);
  const drill = readDrill(query, config);
  const [data, options] = await Promise.all([
    repo
      .report(config, 0, 12, drill, false, id === "situation")
      .then((report) => ({ report, error: "" }))
      .catch((error: unknown) => ({
        report: null,
        error: error instanceof Error ? error.message : "Report unavailable.",
      })),
    statRepo.analyticalOptions(),
  ]);
  const allUnits = (data.report?.summaries.a ?? [])
    .filter((row) => row.metric === "net")
    .map((row) => row.unit)
    .filter(Boolean);
  const available = measureOptions[id].filter(
    (key) => key !== "cbet_flop" || config.metrics.includes("cbet_flop"),
  );
  const measure =
    available.find((value) => value === query.measure) ??
    (id === "starting-hands"
      ? "hands"
      : available.includes("net_bb")
        ? "net_bb"
        : "hands");
  const choices = preset.groups.map((key) => [key, dimensions[key]] as const);
  const extras = [
    "action",
    "opener",
    "opponent",
    "size",
    "potBand",
    "sprBand",
    "potMin",
    "potMax",
    "sprMin",
    "sprMax",
  ] as const;
  const view = {
    group: config.groups[0],
    breakdown: config.groups[1],
    measure,
    sort: typeof query.sort === "string" ? query.sort : undefined,
    ...Object.fromEntries(
      extras.flatMap((key) =>
        typeof query[key] === "string" ? [[key, query[key]]] : [],
      ),
    ),
  };
  const state =
    templateHref(id, query, {
      group: undefined,
      breakdown: undefined,
      measure: undefined,
      sort: undefined,
      cell: undefined,
      ...Object.fromEntries(extras.map((key) => [key, undefined])),
    }).split("?")[1] ?? "";
  const explicit = (key: string) =>
    typeof query[key] === "string" ? query[key] : undefined;
  return (
    <div className="mx-auto max-w-[1500px] min-w-0 space-y-3.5">
      <Link
        href={templateHref(id, query).replace(path, "/reports")}
        className={reportLink + " text-sm"}
      >
        Report library
      </Link>
      <AnalyticalHeader
        title={preset.title}
        description={preset.description}
        action={
          <Link
            href={analysisUrl(config)}
            className={buttonVariants("outline", "min-h-9")}
          >
            Customize in report builder
          </Link>
        }
      />
      <ScopeControls
        key={state}
        path={path}
        query={scope}
        options={options}
        units={allUnits}
        observed={data.report?.count_a}
        view={view}
        showTableSize
      />
      <form
        key={JSON.stringify(view)}
        action={path}
        className="space-y-2 rounded-lg border border-border bg-card p-3"
      >
        {[...new URLSearchParams(state)].map(([key, value]) => (
          <input type="hidden" name={key} value={value} key={key} />
        ))}
        <div className="flex flex-wrap items-end gap-2">
          {id !== "starting-hands" && (
            <>
              <Select
                label="Group by"
                name="group"
                value={config.groups[0]}
                options={choices}
              />
              <Select
                label="Break down by"
                name="breakdown"
                value={config.groups[1]}
                empty="None"
                options={choices}
              />
            </>
          )}
          <Select
            label="Chart measure"
            name="measure"
            value={measure}
            options={available.map(
              (value) => [value, measures[value]] as const,
            )}
          />
          <Select
            label="Sort situations"
            name="sort"
            value={explicit("sort") ?? "hands"}
            options={[
              ["hands", "Most hands"],
              ["result", "Highest selected result"],
              ["label", "Group name"],
            ]}
          />
          <button
            type="submit"
            className={buttonVariants("default", "min-h-9")}
          >
            Update report
          </button>
        </div>
        <details open={extras.some((key) => Boolean(query[key])) || undefined}>
          <summary className="cursor-pointer text-xs font-semibold text-primary">
            Decision and size filters
          </summary>
          <div className="grid grid-cols-2 gap-2 pt-2 md:grid-cols-4">
            <Select
              label="Primary preflop action"
              name="action"
              value={explicit("action")}
              empty="Any"
              options={[
                ["open_raise", "Open raise"],
                ["open_limp", "Open limp"],
                ["cold_call", "Cold call"],
                ["limp_call", "Limp-call"],
                ["three_bet", "Three-bet"],
                ["four_bet", "Four-bet"],
                ["blind_call", "Blind call vs steal"],
                ["other_voluntary", "Other voluntary entry"],
                ["no_voluntary_entry", "No voluntary entry"],
                ["unknown", "Unclassified"],
              ]}
            />
            <Select
              label="First recorded raiser"
              name="opener"
              value={explicit("opener")}
              empty="Any"
              options={positions.map((key) => [key, key] as const)}
            />
            <Select
              label="Recorded opponent"
              name="opponent"
              value={explicit("opponent")}
              empty="Any"
              options={options.players
                .filter((player) => !options.heroIds.includes(player.id))
                .map(
                  (player) =>
                    [player.id, player.alias ?? player.source_key] as const,
                )}
            />
            <Select
              label="First raise size"
              name="size"
              value={explicit("size")}
              empty="Any"
              options={[
                ["under2_5", "Under 2.5 BB"],
                ["2_5to3_5", "2.5–<3.5 BB"],
                ["3_5plus", "3.5 BB or more"],
              ]}
            />
            {(
              [
                ["potMin", "Min final pot (BB)"],
                ["potMax", "Max final pot (BB)"],
                ["sprMin", "Min heads-up flop SPR"],
                ["sprMax", "Max heads-up flop SPR"],
              ] as const
            ).map(([key, label]) => (
              <label className="grid gap-1 text-xs" key={key}>
                {label}
                <input
                  type="number"
                  min="0"
                  max="99999"
                  step="0.001"
                  className={inputClass}
                  name={key}
                  defaultValue={explicit(key)}
                />
              </label>
            ))}
          </div>
        </details>
      </form>
      {savedError && (
        <p role="alert" className="rounded-lg border border-border p-3 text-sm">
          {savedError}
        </p>
      )}
      {data.error && (
        <p role="alert" className="rounded-lg border border-border p-3 text-sm">
          {data.error}
        </p>
      )}
      {data.report && (
        <>
          <ReadyResults
            id={id}
            report={data.report}
            config={config}
            query={query}
            measure={measure}
          />
          {data.report.pending_a > 0 && (
            <ContinueEvidence batch={scope.batch} />
          )}
        </>
      )}
      <SaveTemplate config={config} />
      <details className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium text-foreground">
          Definitions and evidence coverage
        </summary>
        <p className="mt-2">{preset.note}</p>
        <p className="mt-1">
          Current active completed hands are counted once per grouping. A rate
          uses raw eligible opportunities, and financial columns preserve
          currency and tournament chips. A zero has qualifying evidence. A dash
          or unavailable result indicates a missing measure.
        </p>
        <ul className="mt-2 space-y-1">
          {config.metrics.map((key) => (
            <li key={key}>
              <strong>{metrics[key].title}</strong> · {metrics[key].description}
              . {metrics[key].denominator}.
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
