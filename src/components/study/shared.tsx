import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Recalculate } from "@/components/statistics/recalculate";
import {
  coverageLabel,
  exclusionLabel,
  formatMetric,
} from "@/application/poker/statistics/format";
import { analyticalDimensions } from "@/application/poker/statistics/filters";
import {
  definitionFor,
  parameters,
  positionNames,
  positionsInOrder,
  shortName,
  studyUrl,
  unitName,
  type GroupStatus,
  type Query,
} from "@/application/poker/statistics/study";
import {
  statisticsDefinitions,
  type MetricResult,
  type StatisticsMetric,
} from "@/domain/poker/statistics/aggregate";

const tabs = [
  ["/players/hero", "Hero profile"],
  ["/players", "Player directory"],
  ["/reports/positions", "Positions"],
  ["/reports/starting-hands", "Starting hands"],
  ["/players/compare", "Comparison"],
] as const;

export function StudyNav({ path, query }: { path: string; query: Query }) {
  return (
    <nav
      aria-label="Study reports"
      className="flex flex-wrap items-center gap-1 border-b border-border pb-2"
    >
      {tabs.map(([href, title]) => (
        <Link
          key={href}
          href={studyUrl(href, query)}
          aria-current={path === href ? "page" : undefined}
          className={buttonVariants(
            path === href ? "default" : "outline",
            "px-3 min-h-10",
          )}
        >
          {title}
        </Link>
      ))}
    </nav>
  );
}

export type Choice = readonly [string, string];
export const inputClass =
  "min-h-10 min-w-0 w-full rounded-md border border-border bg-background px-2 text-sm";
export function Select({
  name,
  label,
  options,
  value,
  empty,
}: {
  name: string;
  label: string;
  options: readonly Choice[];
  value?: string;
  empty?: string;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-xs font-medium">
      {label}
      <select name={name} className={inputClass} defaultValue={value ?? ""}>
        {empty && <option value="">{empty}</option>}
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function StudyFilters({
  path,
  query,
  sessions = [],
  players,
  children,
  keep = {},
}: {
  path: string;
  query: Query;
  sessions?: readonly Choice[];
  players?: readonly Choice[];
  children?: ReactNode;
  keep?: Record<string, string>;
}) {
  const values = parameters(query);
  const input = (
    name: string,
    label: string,
    type = "text",
    maxLength = 20,
  ) => (
    <label className="grid min-w-0 gap-1 text-xs font-medium">
      {label}
      <input
        className={inputClass}
        type={type}
        name={name}
        defaultValue={values[name]}
        maxLength={maxLength}
      />
    </label>
  );
  const selects = (
    name: string,
    label: string,
    options: readonly Choice[],
    empty = "Any",
  ) => (
    <Select
      name={name}
      label={label}
      options={options}
      value={values[name]}
      empty={empty}
    />
  );
  const additional = [
    "currency",
    "small",
    "big",
    "position",
    "session",
    "tableSize",
    "capacity",
    "coverage",
    "depth",
    "pot",
  ].some((key) => values[key]);
  return (
    <form
      action={path}
      className="space-y-2 rounded-lg border border-border bg-card p-3"
    >
      {Object.entries(keep).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      {!players && values.player && (
        <input type="hidden" name="player" value={values.player} />
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {players && selects("player", "Player", players, "Hero")}
        {selects("mode", "Game", [
          ["cash", "Cash"],
          ["tournament", "Tournament"],
        ])}
        {input("from", "From (UTC)", "date")}
        {input("to", "Through (UTC)", "date")}
        {selects("source", "Source", [
          ["import", "Imported"],
          ["manual", "Manual"],
          ["live", "Live"],
        ])}
        {selects(
          "sample",
          "Sampling",
          [["descriptive", "Recorded sample"]],
          "Representative histories",
        )}
      </div>
      <details open={additional || undefined}>
        <summary className="cursor-pointer py-1 text-xs font-semibold">
          More filters
        </summary>
        <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4 lg:grid-cols-5">
          {input("currency", "Currency code", "text", 3)}
          {input("small", "Small blind (minor units)")}
          {input("big", "Big blind (minor units)")}
          {selects(
            "position",
            "Preflop position",
            positionsInOrder.map((key) => [key, positionNames[key]]),
          )}
          {selects(
            "tableSize",
            "Dealt-in table size",
            analyticalDimensions.tableSize.map((key) => [
              key,
              key === "unknown" ? "Unknown" : key + " players",
            ]),
          )}
          {selects(
            "capacity",
            "Table capacity",
            Array.from({ length: 9 }, (_, i) => [
              String(i + 2),
              String(i + 2) + " seats",
            ]),
          )}
          {selects("session", "Session", sessions)}
          {selects("coverage", "Coverage", Object.entries(coverageLabel))}
          {selects(
            "depth",
            "Effective stack",
            [
              "Under 20 BB",
              "20–39 BB",
              "40–79 BB",
              "80–119 BB",
              "120+ BB",
              "Unknown",
            ].map((label, i) => [analyticalDimensions.depth[i], label]),
          )}
          {selects(
            "pot",
            "Pot type",
            analyticalDimensions.pot.map((key) => [
              key,
              key.replaceAll("_", " "),
            ]),
          )}
        </div>
      </details>
      {children && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{children}</div>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={buttonVariants("default", "min-h-10")} type="submit">
          Apply filters
        </button>
        <Link href={path} className={buttonVariants("outline", "min-h-10")}>
          Reset filters
        </Link>
      </div>
    </form>
  );
}

export function SampleNote({ query }: { query: Query }) {
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {query.sample === "descriptive"
        ? "Recorded sample includes supported selective live and manual observations. Frequencies describe those observations, not the player’s complete play."
        : "Playing frequencies use eligible representative import evidence. Recorded counts include matching hands from other sources. Reconciled financial results are labeled separately."}
    </p>
  );
}

export function StudyStatus({ status }: { status: GroupStatus }) {
  const incomplete = [
    status.core_pending,
    status.core_failed,
    status.advanced_pending,
    status.advanced_failed,
  ].some((value) => Number(value) > 0);
  if (!incomplete) return null;
  return (
    <Card className="space-y-2 p-3">
      <h2 className="text-sm font-semibold">Statistics derivation</h2>
      <p className="text-xs text-muted-foreground">
        Core {status.core_pending} pending, {status.core_failed} failed ·
        Advanced {status.advanced_pending} pending, {status.advanced_failed}{" "}
        failed. Results are provisional.
      </p>
      <div className="flex flex-wrap gap-2">
        <Recalculate />
        <Recalculate advanced />
      </div>
    </Card>
  );
}

export function titleFor(metric: StatisticsMetric) {
  return shortName[metric] ?? statisticsDefinitions[metric].title;
}

export type Drill = Record<string, string | undefined>;
export function MetricDetails({
  result,
  query,
  scope,
  card = false,
  showName = true,
}: {
  result?: MetricResult;
  query: Query;
  scope: Drill;
  card?: boolean;
  showName?: boolean;
}) {
  if (!result)
    return <span className="text-xs text-muted-foreground">Unavailable</span>;
  const title = titleFor(result.metric);
  return (
    <details
      className={
        card ? "min-w-0 rounded-lg border border-border bg-card p-3" : "min-w-0"
      }
    >
      <summary className="cursor-pointer space-x-2 text-sm font-medium">
        {showName && (
          <span
            className={card ? "mb-1 block text-xs text-muted-foreground" : ""}
          >
            {title}
          </span>
        )}
        <span
          className={
            card ? "text-xl font-semibold tabular-nums" : "tabular-nums"
          }
        >
          {formatMetric(result)}
        </span>
        {result.incomplete && (
          <span className="text-xs text-muted-foreground">Provisional</span>
        )}
        {result.value && result.denominator < 20n && (
          <span className="text-xs text-muted-foreground">Small sample</span>
        )}
      </summary>
      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
        <p>{definitionFor(result.metric, title)}</p>
        <p>
          {result.numerator.toString()} / {result.denominator.toString()} ·{" "}
          {result.opportunities.toString()} {result.opportunityUnit}{" "}
          opportunities · {result.qualified.toString()} qualified hands
        </p>
        {result.unit && <p>{unitName(result.unit)}</p>}
        {Object.keys(result.coverage).length > 0 && (
          <p>
            Coverage ·{" "}
            {Object.entries(result.coverage)
              .map(([key, n]) => `${coverageLabel[key]} ${n}`)
              .join(" · ")}
          </p>
        )}
        {Object.keys(result.exclusions).length > 0 && (
          <p>
            Excluded ·{" "}
            {Object.entries(result.exclusions)
              .map(([key, n]) => `${exclusionLabel[key] ?? key} ${n}`)
              .join(" · ")}
          </p>
        )}
        <div className="flex flex-wrap gap-x-3">
          {(["numerator", "denominator", "exclusions"] as const).map(
            (bucket) => (
              <Link
                key={bucket}
                className="py-2 text-primary underline"
                href={studyUrl("/players/hands", query, {
                  ...scope,
                  metric: result.metric,
                  bucket,
                  unit: result.unit ?? undefined,
                })}
              >
                {bucket}
              </Link>
            ),
          )}
        </div>
      </div>
    </details>
  );
}

export function Pagination({
  page,
  more,
  href,
}: {
  page: number;
  more: boolean;
  href: (page: number) => string;
}) {
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center gap-3 text-sm"
    >
      {page > 1 && (
        <Link
          href={href(page - 1)}
          className={buttonVariants("outline", "min-h-10")}
        >
          Previous
        </Link>
      )}
      <span className="text-muted-foreground">Page {page}</span>
      {more && page < 400 && (
        <Link
          href={href(page + 1)}
          className={buttonVariants("outline", "min-h-10")}
        >
          Next
        </Link>
      )}
    </nav>
  );
}

export const tableClass =
  "w-full border-collapse text-left text-sm [&_td]:border-t [&_td]:border-border [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_th]:font-semibold";
