import { replayUrl } from "@/application/poker/replay/queue";
import Link from "next/link";
import { statistics } from "@/application/poker/statistics/http";
import {
  analyticalDimensions,
  drillParam,
  statsFilters,
} from "@/application/poker/statistics/filters";
import {
  coverageLabel,
  decimal,
  exclusionLabel,
  formatMetric,
} from "@/application/poker/statistics/format";
import { coreVersion, financeMetrics } from "@/domain/poker/statistics/model";
import {
  advancedGroups,
  advancedVersion,
} from "@/domain/poker/statistics/advanced-model";
import {
  statisticsDefinitions as definitions,
  type MetricResult,
} from "@/domain/poker/statistics/aggregate";
import { positions } from "@/domain/poker/hand";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Recalculate } from "@/components/statistics/recalculate";

const field =
  "min-h-11 w-full min-w-0 rounded-md border border-border bg-background px-2 text-base";
const dimensionLabels = {
  tableSize: "Dealt-in players",
  pot: "Preflop pot",
  flopCohort: "Flop cohort",
  flopPlayers: "Players seeing flop",
  flopPosition: "First flop decision position (all metrics)",
  relative: "Action position (advanced)",
  aggressor: "Final preflop aggressor",
  depth: "Effective stack (BB)",
  street: "Action street (advanced)",
  stealPosition: "Steal opener position (advanced)",
  cardCoverage: "Known hole cards",
};
const valueLabels: Record<string, string> = {
  ip: "In position",
  oop: "Out of position",
  BTN_SB: "Heads-up BTN/SB",
  under20: "<20",
  "20to39": "20–39",
  "40to79": "40–79",
  "80to119": "80–119",
  "120plus": "120+",
  single_raised: "Single-raised",
  three_bet: "3-bet",
  four_bet_plus: "4-bet or higher",
  heads_up: "Heads-up",
  multiway: "Multiway",
  no_flop: "No flop",
};
const mainOrder = [
  "hands",
  "vpip",
  "pfr",
  "three_bet",
  "four_bet",
  "cold_four_bet",
  "fold_to_three_bet",
  "af",
  "afq",
];
export default async function StatisticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const filters = statsFilters(raw);
  const metric = drillParam(raw.metric);
  const unit =
    typeof raw.unit === "string" &&
    /^(?:[A-Z]{3}:[0-6]|chips:[a-f0-9-]{36})$/.test(raw.unit)
      ? raw.unit
      : undefined;
  const drillFilters = unit ? { ...filters, unit } : filters;
  const bucket =
    raw.bucket === "numerator" || raw.bucket === "exclusions"
      ? raw.bucket
      : "denominator";
  const page = Math.max(
    1,
    Math.min(
      400,
      typeof raw.page === "string" ? parseInt(raw.page, 10) || 1 : 1,
    ),
  );
  const repo = await statistics();
  const [{ sample, results }, advanced, options, drill, sessions] =
    await Promise.all([
      repo.report(filters),
      repo.report(filters, true),
      repo.options(),
      metric ? repo.drill(drillFilters, metric, bucket, (page - 1) * 24) : [],
      repo.sessionResults(filters),
    ]);
  const query = Object.entries(raw).filter(
    (pair): pair is [string, string] =>
      typeof pair[1] === "string" &&
      !["metric", "bucket", "page", "unit"].includes(pair[0]),
  );
  function url(next: Record<string, string> = {}) {
    return (
      "/statistics?" +
      new URLSearchParams({ ...Object.fromEntries(query), ...next })
    );
  }
  function select(
    name: string,
    label: string,
    choices: readonly (readonly [string, string])[],
    empty = "Any",
  ) {
    return (
      <label className="grid min-w-0 gap-1 text-sm">
        {label}
        <select
          name={name}
          defaultValue={typeof raw[name] === "string" ? raw[name] : ""}
          className={field}
        >
          <option value="">{empty}</option>
          {choices.map(([value, title]) => (
            <option key={value} value={value}>
              {title}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function input(name: string, label: string, type = "text") {
    return (
      <label className="grid min-w-0 gap-1 text-sm">
        {label}
        <input
          name={name}
          type={type}
          defaultValue={typeof raw[name] === "string" ? raw[name] : ""}
          maxLength={20}
          className={field}
        />
      </label>
    );
  }
  const pending = BigInt(sample.pending) > 0n || BigInt(sample.failed) > 0n;

  function metricRow(r: MetricResult) {
    const def = definitions[r.metric];
    return (
      <div
        key={r.metric + "/" + r.unit}
        className="grid min-w-0 gap-2 border-t border-border px-3 py-3 sm:grid-cols-[1.2fr_1fr_1.4fr]"
      >
        <div>
          <p className="text-sm font-semibold">{def.title}</p>
          <p className="text-xs text-muted-foreground">
            {r.qualified.toString()} / {r.selected.toString()} qualified
            player-hands
          </p>
        </div>
        <div>
          <p className="font-semibold tabular-nums">{formatMetric(r)}</p>
          <p className="break-words text-xs text-muted-foreground">
            {def.kind === "bb100"
              ? `${r.numerator} net minor units · ${r.denominator} eligible hands`
              : `${r.numerator} / ${r.denominator}`}{" "}
            · {r.opportunities.toString()} {r.opportunityUnit} opportunities
          </p>
        </div>
        <details className="min-w-0">
          <summary className="cursor-pointer text-sm text-primary">
            Evidence and exclusions
          </summary>
          <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
            {Object.entries(r.exclusions).map(([reason, count]) => (
              <li key={reason}>
                {exclusionLabel[reason] ?? reason} · {count.toString()}
              </li>
            ))}
            {!Object.keys(r.exclusions).length && (
              <li>All selected evidence considered.</li>
            )}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">
            {Object.entries(r.coverage)
              .map(([kind, count]) => `${coverageLabel[kind]} ${count}`)
              .join(" · ") || "Coverage unavailable"}
          </p>
          <div className="mt-1 flex flex-wrap gap-2 text-sm">
            {(["numerator", "denominator", "exclusions"] as const).map(
              (type) => (
                <Link
                  key={type}
                  href={url({
                    metric: r.metric,
                    bucket: type,
                    ...(r.unit ? { unit: r.unit } : {}),
                  })}
                  className="inline-flex min-h-11 items-center text-primary underline"
                >
                  {type}
                </Link>
              ),
            )}
          </div>
        </details>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-5xl min-w-0 space-y-4">
      <header>
        <h1 className="text-2xl font-semibold sm:text-3xl">Statistics</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Post-session study from your persisted hands · {coreVersion} ·{" "}
          {advancedVersion}
        </p>
      </header>
      {filters.batch && (
        <p className="text-sm text-muted-foreground">
          Showing this import.{" "}
          <Link
            href="/statistics?view=evidence"
            className="text-primary underline"
          >
            Show all hands
          </Link>
        </p>
      )}
      <form className="space-y-3 rounded-lg border border-border bg-card p-3">
        <input type="hidden" name="view" value="evidence" />
        {filters.batch && (
          <input type="hidden" name="batch" value={filters.batch} />
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {select(
            "player",
            "Player",
            [
              ["all", "All identified players"],
              ...options.players.map(
                (p) =>
                  [
                    p.id,
                    `${p.alias ?? p.source_key} · ${p.namespace}`,
                  ] as const,
              ),
            ],
            "Hero",
          )}
          {select("mode", "Game", [
            ["cash", "Cash"],
            ["tournament", "Tournament"],
          ])}
          {select("source", "Source", [
            ["import", "Imported"],
            ["manual", "Manual"],
            ["live", "Live"],
          ])}
          {select("undated", "Date coverage", [["true", "Undated only"]])}
          {input("from", "From (UTC)", "date")}
          {input("to", "Through (UTC)", "date")}
        </div>
        <details
          open={
            Boolean(
              raw.position ||
              raw.currency ||
              raw.session ||
              raw.small ||
              raw.big ||
              raw.coverage ||
              raw.sample ||
              raw.capacity,
            ) || undefined
          }
        >
          <summary className="cursor-pointer py-2 text-sm font-medium">
            Stakes and sample filters
          </summary>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {input("small", "Small blind (minor units)")}
            {input("big", "Big blind (minor units)")}
            {input("currency", "Currency code")}
            {select("position", "Position", [
              ["unknown", "Unknown"],
              ...positions.map((p) => [p, p] as const),
            ])}
            {select(
              "session",
              "Session",
              options.sessions.map((s) => [s.id, s.label ?? "Unnamed session"]),
            )}
            {select(
              "capacity",
              "Table capacity",
              Array.from(
                { length: 9 },
                (_, i) => [String(i + 2), `${i + 2} seats`] as const,
              ),
            )}
            {select("coverage", "Coverage", Object.entries(coverageLabel))}
            {select(
              "sample",
              "Frequency sample",
              [["descriptive", "Descriptive · include selected hands"]],
              "Imported sample",
            )}
          </div>
        </details>
        <details
          open={
            Boolean(
              filters.starting ||
              Object.keys(analyticalDimensions).some((key) => filters[key]),
            ) || undefined
          }
        >
          <summary className="cursor-pointer py-2 text-sm font-medium">
            Advanced dimensions
          </summary>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Object.entries(analyticalDimensions).map(([key, values]) => (
              <div key={key}>
                {select(
                  key,
                  dimensionLabels[key as keyof typeof dimensionLabels],
                  values.map((value) => [value, valueLabels[value] ?? value]),
                )}
              </div>
            ))}
            {input("starting", "Starting hand class (e.g. AKs)")}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Hand dimensions apply to both calculation versions. Action filters
            scope advanced evidence to matching decisions.
          </p>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            className={buttonVariants("default", "min-h-11")}
          >
            Apply filters
          </button>
          <Link
            href="/statistics?view=evidence"
            className={buttonVariants("outline", "min-h-11")}
          >
            Clear filters
          </Link>
        </div>
      </form>
      <Card className="space-y-2 p-3">
        <h2 className="font-semibold">Calculation status</h2>
        <p className="text-sm">
          <strong>{sample.recorded}</strong> recorded hands ·{" "}
          <strong>{sample.selected}</strong> selected player-hands
        </p>
        <p className="text-sm text-muted-foreground">
          {sample.pending} awaiting calculation · {sample.failed} failed.{" "}
          {pending
            ? "Shown values are provisional."
            : "Current for the selected player-hands."}
        </p>
        <p className="text-sm text-muted-foreground">
          {filters.sample === "descriptive"
            ? "Descriptive sample includes supported selectively recorded hands."
            : "Frequency sample includes supported imported evidence."}
        </p>
        {!!sample.coverage.length && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {sample.coverage.map((c) => (
              <li key={c.coverage}>
                {coverageLabel[c.coverage] ?? c.coverage} · {c.count}
              </li>
            ))}
          </ul>
        )}
        <Recalculate />
        <p className="text-sm text-muted-foreground">
          Advanced metrics · {advanced.sample.pending} pending ·{" "}
          {advanced.sample.failed} failed
          {Number(advanced.sample.pending) + Number(advanced.sample.failed) > 0
            ? " · Provisional"
            : ""}
          .
        </p>
        <Recalculate advanced />
      </Card>
      {metric && (
        <Card id="statistics-drill" className="space-y-2 p-3">
          <div className="flex flex-wrap justify-between gap-2">
            <h2 className="font-semibold">
              {definitions[metric].title} · {bucket}
            </h2>
            <Link
              href={replayUrl(raw, {
                queue: "stats",
                metric,
                bucket,
                unit: typeof raw.unit === "string" ? raw.unit : undefined,
                page: undefined,
              })}
              className="min-h-11 text-sm text-primary underline"
            >
              Replay supporting hands
            </Link>
            <Link href={url()} className="text-sm text-primary">
              Close drill-down
            </Link>
          </div>
          {drill.length === 0 && (
            <p className="text-sm text-muted-foreground">No matched hands.</p>
          )}
          {drill.map((r, i) => (
            <p key={r.hand_id + ":" + i} className="break-words text-sm">
              <Link
                className="text-primary underline"
                href={
                  "/hand-history/" + r.hand_id + "?revision=" + r.revision_id
                }
              >
                Open hand
              </Link>{" "}
              · seat {r.seat_index} ·{" "}
              {r.outcome
                ? (exclusionLabel[r.outcome] ?? r.outcome)
                : `${r.numerator}/${r.denominator}`}
              {r.supporting_sequences?.length
                ? ` · actions ${r.supporting_sequences.map((x) => x + 1).join(", ")}`
                : ""}
            </p>
          ))}
          <div className="flex gap-3 text-sm">
            {page > 1 && (
              <Link
                href={url({
                  metric,
                  bucket,
                  page: String(page - 1),
                  ...(unit ? { unit } : {}),
                })}
              >
                Previous
              </Link>
            )}
            {drill.length === 24 && (
              <Link
                href={url({
                  metric,
                  bucket,
                  page: String(page + 1),
                  ...(unit ? { unit } : {}),
                })}
              >
                Next
              </Link>
            )}
          </div>
        </Card>
      )}
      <Card>
        <h2 className="p-3 font-semibold">Core frequencies</h2>
        {mainOrder
          .flatMap((key) => results.filter((r) => r.metric === key))
          .map(metricRow)}
        <details>
          <summary className="cursor-pointer p-3 text-sm font-medium">
            Street aggression and fold-to-3-bet cohorts
          </summary>
          {results
            .filter((r) => !mainOrder.includes(r.metric) && r.unit === null)
            .map(metricRow)}
        </details>
      </Card>
      <Card>
        <h2 className="p-3 font-semibold">Hand results by unit</h2>
        {sample.units.length === 0 && (
          <p className="px-3 pb-3 text-sm text-muted-foreground">
            Unavailable until hands match the selection.
          </p>
        )}
        {sample.units.map((group) => (
          <section key={group.unit}>
            <h3 className="border-t border-border bg-muted/40 px-3 py-2 text-sm font-medium">
              {group.unit.startsWith("chips:") ? (
                <Link
                  href={"/hand-history?tournament=" + group.unit.slice(6)}
                  className="text-primary underline"
                >
                  Tournament chip results
                </Link>
              ) : (
                group.unit.split(":")[0] +
                " · " +
                group.unit.split(":")[1] +
                " decimal places"
              )}
            </h3>
            {financeMetrics
              .flatMap((key) =>
                results.filter(
                  (r) => r.unit === group.unit && r.metric === key,
                ),
              )
              .map(metricRow)}
          </section>
        ))}
      </Card>
      {Object.entries(advancedGroups).map(([title, keys]) => (
        <Card key={title}>
          <details open={keys.some((key) => key === metric) || undefined}>
            <summary className="cursor-pointer p-3 font-semibold">
              {title}
            </summary>
            {title === "Positional breakdown" && (
              <div className="space-y-2 p-3 text-sm">
                <p className="text-muted-foreground">
                  Choose a preflop position to scope every metric. Filter by
                  action position to study postflop aggression or continuation
                  bets.
                </p>
                <div className="flex flex-wrap gap-3">
                  {[...positions, "unknown"].map((position) => (
                    <Link
                      key={position}
                      href={url({ position })}
                      className="text-primary underline"
                    >
                      {position}
                    </Link>
                  ))}
                </div>
                {filters.position &&
                  [...results, ...advanced.results]
                    .filter((r) =>
                      [
                        "vpip",
                        "pfr",
                        "rfi",
                        "three_bet",
                        "four_bet",
                        "cold_call",
                        "steal_attempt",
                        "sb_fold_steal",
                        "bb_fold_steal",
                        "cbet_flop",
                        "wtsd",
                        "net",
                        "bb100",
                      ].includes(r.metric),
                    )
                    .map(metricRow)}
              </div>
            )}
            {advanced.results
              .filter((result) => keys.some((key) => key === result.metric))
              .map(metricRow)}
          </details>
        </Card>
      ))}
      <Card className="space-y-2 p-3">
        <h2 className="font-semibold">Finalized cash sessions</h2>
        <p className="text-sm text-muted-foreground">
          Recorded buy-ins, cash-out, expenses, and playing time for the latest
          25 matching cash sessions. Hand-level filters do not change session
          results.
        </p>
        {sessions.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No finalized cash sessions match this selection.
          </p>
        )}
        {sessions.map((s) => (
          <div
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-sm"
          >
            <Link
              className="text-primary underline"
              href={"/live-poker?session=" + s.id}
            >
              {s.label ?? "Unnamed session"}
            </Link>
            <span>
              {decimal(
                s.net === null ? null : { numerator: s.net, denominator: 1n },
                s.scale,
                1n,
                s.scale,
              )}{" "}
              {s.currency} · {decimal(s.hourly, s.scale, 1n, s.scale)}{" "}
              {s.currency}/hr
            </span>
          </div>
        ))}
      </Card>
    </div>
  );
}
