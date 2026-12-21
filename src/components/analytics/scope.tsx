import Link from "next/link";
import type { ReactNode } from "react";
import type { StatisticsRepository } from "@/data/supabase/statistics-repository";
import {
  analyticalScope,
  analyticalScopeVersion,
  analyticalRanges,
} from "@/application/poker/analytics/scope";
import {
  positionNames,
  positionsInOrder,
  unitName,
  type Query,
} from "@/application/poker/statistics/study";
import { analyticalDimensions } from "@/application/poker/statistics/filters";
import { cn } from "@/lib/utils";

type Options = Awaited<ReturnType<StatisticsRepository["analyticalOptions"]>>;
const sources = [
  ["import", "Imported"],
  ["live", "Live Poker"],
  ["manual", "Manual"],
] as const;
const modes = [
  ["cash", "Cash"],
  ["tournament", "Tournament"],
] as const;
const field =
  "min-h-8 w-full min-w-0 rounded-md border border-border bg-background px-2 text-xs text-foreground";
const human = (value: string) =>
  value.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
type Filters = ReturnType<typeof analyticalScope>["params"];

export function ScopeControls({
  path,
  query,
  options,
  units,
  view,
  defaultLabel,
  allowOpponents = false,
  allowStealPosition = false,
  hidePlayer = false,
  showTableSize = false,
  observed,
  hideSessions = false,
  hideDates = false,
  cashOnly = false,
  sharedOnly = false,
}: {
  path: string;
  query: Query;
  options: Options;
  units: string[];
  view?: Record<string, string | undefined>;
  defaultLabel?: string;
  allowOpponents?: boolean;
  allowStealPosition?: boolean;
  hidePlayer?: boolean;
  showTableSize?: boolean;
  observed?: number;
  hideSessions?: boolean;
  hideDates?: boolean;
  cashOnly?: boolean;
  sharedOnly?: boolean;
}) {
  const { params } = analyticalScope(query);
  const recognized = options.players.filter((p) =>
    options.heroIds.includes(p.id),
  );
  const players = allowOpponents ? options.players : recognized;
  const name = (p: Options["players"][number]) => p.alias ?? p.source_key;
  const defaultHero =
    recognized.length === 1 ? name(recognized[0]) : "Recognized hero";
  const hero = players.find((p) => p.id === params.player);
  const batches = options.batches.map((b) => [b.id, b.label] as const);
  const sessions = options.sessions.map(
    (s) => [s.id, s.label ?? "Unnamed session"] as const,
  );
  const names: Record<string, string> = {
    ...positionNames,
    ...Object.fromEntries(modes),
    ...Object.fromEntries(sources),
    ...Object.fromEntries(batches),
    ...Object.fromEntries(sessions),
  };
  const listedUnits = [
    ...new Set([...units, ...(params.unit ? [params.unit] : [])]),
  ];
  const chips = [
    ...(defaultLabel ? [defaultLabel] : []),
    ...(cashOnly && params.mode !== "cash" ? ["Cash only"] : []),
    hideDates
      ? "Dates set per sample"
      : params.undated === "true"
        ? "No verified UTC time"
        : params.from || params.to
          ? `${params.from ?? "Any start"} – ${params.to ?? "Present"} UTC`
          : "All dates",
    ...(params.undated === "include" ? ["Includes unknown times"] : []),
    ...(params.sessionScope ? ["Latest session"] : []),
    ...(params.sessions
      ? params.sessions.split(",").map((id) => names[id] ?? "Selected session")
      : []),
    ...(observed === undefined
      ? []
      : [`${observed.toLocaleString("en-US")} observed hands`]),
    ...[
      params.mode,
      params.source,
      params.position,
      params.session,
      params.batch,
    ].flatMap((value) => (value ? [names[value] ?? human(value)] : [])),
    ...(params.unit ? [unitName(params.unit)] : []),
    ...(params.capacity ? [`${params.capacity}-max`] : []),
    ...(showTableSize && params.tableSize
      ? [`${params.tableSize} dealt in`]
      : []),
    ...(params.pot ? [human(params.pot)] : []),
    ...(params.depth ? [`Stack ${params.depth}`] : []),
    ...(params.relative || params.flopPosition
      ? [
          names[params.relative ?? params.flopPosition ?? ""] ??
            human(params.relative ?? params.flopPosition ?? ""),
        ]
      : []),
    ...(params.small || params.big
      ? [`Blinds ${params.small ?? "any"}/${params.big ?? "any"}`]
      : []),
    ...(params.stealPosition && allowStealPosition
      ? [`Steal opener · ${positionNames[params.stealPosition]}`]
      : []),
    ...(params.starting ? [params.starting] : []),
    ...(params.currency ? [params.currency] : []),
  ];

  function select(
    key: keyof Filters,
    label: string,
    choices: readonly (readonly [string, string])[],
    empty = "Any",
  ) {
    const value = params[key];
    return (
      <label className="grid gap-1 text-xs text-muted-foreground">
        {label}
        <select className={field} name={key} defaultValue={value ?? ""}>
          <option value="">{empty}</option>
          {value && !choices.some(([v]) => v === value) && (
            <option value={value}>{human(names[value] ?? value)}</option>
          )}
          {choices.map(([v, title]) => (
            <option key={v} value={v}>
              {title}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function input(key: keyof Filters, label: string, type = "text") {
    return (
      <label className="grid gap-1 text-xs text-muted-foreground">
        {label}
        <input
          name={key}
          defaultValue={params[key]}
          className={field}
          type={type}
          maxLength={19}
        />
      </label>
    );
  }
  const reset = Object.entries(view ?? {}).filter(
    (item): item is [string, string] => Boolean(item[1]),
  );
  const resetHref = reset.length
    ? path + "?" + new URLSearchParams(reset)
    : path;
  return (
    <details className="group rounded-lg border border-border bg-card">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 px-3.5 py-2 text-xs focus-visible:outline-2 focus-visible:outline-ring">
        <span className="mr-1 font-semibold text-foreground">Scope</span>
        {!hidePlayer && (
          <span className="rounded border border-primary/25 bg-primary/10 px-2 py-1 font-medium text-primary">
            {hero
              ? name(hero)
              : params.player === "all"
                ? "All players"
                : defaultHero}
          </span>
        )}
        {chips.map((chip, i) => (
          <span
            key={i}
            className="max-w-48 truncate rounded border border-border bg-background/40 px-2 py-1 text-muted-foreground"
            title={chip}
          >
            {chip}
          </span>
        ))}
        <span className="ml-auto font-semibold text-primary group-open:hidden">
          Edit filters
        </span>
        <span className="ml-auto hidden font-semibold text-primary group-open:inline">
          Close filters
        </span>
      </summary>
      <form action={path} className="space-y-4 border-t border-border p-3.5">
        <input name="scope" type="hidden" value={analyticalScopeVersion} />
        {Object.entries(view ?? {}).map(
          ([key, value]) =>
            value && <input key={key} type="hidden" name={key} value={value} />,
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
          {!hidePlayer &&
            select(
              "player",
              "Hero / player",
              [
                ...(allowOpponents
                  ? ([["all", "All identified players"]] as const)
                  : []),
                ...players.map((p) => [p.id, name(p)] as const),
              ],
              defaultHero,
            )}
          {cashOnly ? (
            <input name="mode" type="hidden" value="cash" />
          ) : (
            select("mode", "Game format", modes, "Cash and tournament")
          )}
          {(!sharedOnly || listedUnits.length > 0) &&
            select(
              "unit",
              "Financial unit",
              listedUnits.map((u) => [u, unitName(u)] as const),
              "Automatic",
            )}
          {!hideDates && (
            <>
              {select(
                "range",
                "Date range",
                Object.entries(analyticalRanges),
                "Use dates below",
              )}
              {select(
                "undated",
                "Unknown timestamps",
                [
                  ["include", "Include with dated hands"],
                  ["true", "No verified UTC time only"],
                ],
                "Default for date range",
              )}
              {input("from", "From (UTC)", "date")}
              {input("to", "Through (UTC)", "date")}
            </>
          )}
          {select(
            "position",
            "Position",
            positionsInOrder.map((p) => [p, positionNames[p]] as const),
          )}
          {select(
            "capacity",
            "Table capacity",
            Array.from(
              { length: 9 },
              (_, i) => [String(i + 2), `${i + 2}-max`] as const,
            ),
          )}
          {showTableSize &&
            select(
              "tableSize",
              "Players dealt in",
              analyticalDimensions.tableSize.map(
                (value) =>
                  [value, value === "unknown" ? "Unknown" : value] as const,
              ),
            )}
          {input("small", "Small blind (minor units / chips)")}
          {input("big", "Big blind (minor units / chips)")}
          {select("source", "Source", sources)}
          {!hideSessions &&
            select(
              "sessionScope",
              "Session preset",
              [["latest", "Latest session"]],
              "Any session",
            )}
          {!hideSessions && (
            <label className="grid gap-1 text-xs text-muted-foreground">
              Sessions (select up to 10)
              <select
                className={field + " min-h-20 py-1"}
                name="sessions"
                multiple
                defaultValue={
                  params.sessions?.split(",") ??
                  (params.session ? [params.session] : [])
                }
              >
                {sessions.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
                {(
                  params.sessions?.split(",") ??
                  (params.session ? [params.session] : [])
                )
                  .filter((id) => !sessions.some(([value]) => id === value))
                  .map((id) => (
                    <option key={id} value={id}>
                      Selected session
                    </option>
                  ))}
              </select>
            </label>
          )}
          {select("batch", "Import batch", batches)}
          {!sharedOnly &&
            select(
              "pot",
              "Pot type",
              analyticalDimensions.pot.map((v) => [v, human(v)] as const),
            )}
          {!sharedOnly &&
            select(
              "depth",
              "Effective stack (BB)",
              analyticalDimensions.depth.map((v) => [v, human(v)] as const),
            )}
          {!sharedOnly &&
            select(
              "flopCohort",
              "Flop cohort",
              analyticalDimensions.flopCohort.map(
                (v) => [v, human(v)] as const,
              ),
            )}
          {!sharedOnly &&
            select(
              "flopPosition",
              "First flop position",
              analyticalDimensions.flopPosition.map(
                (v) => [v, names[v] ?? human(v)] as const,
              ),
            )}
          {!sharedOnly &&
            select(
              "aggressor",
              "Final preflop aggressor",
              analyticalDimensions.aggressor.map((v) => [v, human(v)] as const),
            )}
          {!sharedOnly &&
            select(
              "relative",
              "Action position (advanced metrics)",
              analyticalDimensions.relative.map(
                (v) => [v, names[v] ?? human(v)] as const,
              ),
            )}
          {allowStealPosition &&
            select(
              "stealPosition",
              "Steal opener position",
              analyticalDimensions.stealPosition.map(
                (position) => [position, positionNames[position]] as const,
              ),
            )}
          {select(
            "sample",
            "Sample selection",
            [["descriptive", "Include selective observations"]],
            "Representative imports",
          )}
          {input("currency", "Currency code")}
          {!sharedOnly && input("starting", "Starting-hand class")}
        </div>
        {Object.entries(params)
          .filter(
            ([key]) =>
              (!allowStealPosition || key !== "stealPosition") &&
              (!showTableSize || key !== "tableSize") &&
              [
                ...(hideSessions
                  ? ["session", "sessions", "sessionScope"]
                  : []),
                "coverage",
                "tableSize",
                "flopPlayers",
                "street",
                "stealPosition",
                "cardCoverage",
              ].includes(key),
          )
          .map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
        <div className="flex gap-3">
          <button
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
            type="submit"
          >
            Apply filters
          </button>
          <Link
            className="rounded-md border border-border px-3 py-1.5 text-sm"
            href={resetHref}
          >
            Reset filters
          </Link>
        </div>
      </form>
    </details>
  );
}

export function AnalyticalHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </header>
  );
}

export const tableStyles =
  "w-full border-collapse text-left text-sm tabular-nums [&_th]:whitespace-nowrap [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_thead]:bg-muted/40 [&_td]:border-t [&_td]:border-border [&_td]:px-3 [&_td]:py-2";
export function financialColor(value: string | null) {
  return cn(
    value &&
      !/^0(?:\.0+)?$/.test(value) &&
      (value.startsWith("-") ? "text-destructive" : "text-primary"),
  );
}
