import Link from "next/link";
import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import {
  matrixKeys,
  overviewMetrics,
  positionMetrics,
  preflopGroups,
  showdownMetrics,
  streetMetrics,
  tabs,
  type Tab,
} from "@/application/poker/analytics/metrics";
import { statistics } from "@/application/poker/statistics/http";
import {
  drillParam,
  type StatsFilters,
} from "@/application/poker/statistics/filters";
import {
  coverageLabel,
  exclusionLabel,
  formatMetric,
} from "@/application/poker/statistics/format";
import {
  compareMetric,
  definitionFor,
  isClass,
  matrix,
  matrixMetric,
  positionNames,
  positionsInOrder,
  studyGroups,
  unitName,
  type Query,
} from "@/application/poker/statistics/study";
import {
  statisticsDefinitions as definitions,
  type MetricResult,
  type StatisticsMetric,
} from "@/domain/poker/statistics/aggregate";
import { replayUrl } from "@/application/poker/replay/queue";
import { money } from "@/application/poker/finance/report";
import {
  AnalyticalHeader,
  ScopeControls,
  tableStyles,
} from "@/components/analytics/scope";
import { ContinueEvidence } from "@/components/analytics/readiness";
import LegacyStatistics from "@/components/statistics/legacy-workspace";
import { StartingMatrix } from "@/components/study/matrix";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "My Statistics" };
const action = "text-primary underline underline-offset-2";
const buckets = {
  denominator: "Eligible",
  numerator: "Successful",
  misses: "Non-success",
  exclusions: "Excluded",
} as const;
const tabPath = "/statistics";
const title = (key: StatisticsMetric) => definitions[key].title;

export default async function MyStatistics({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  if (query.view === "evidence")
    return <LegacyStatistics searchParams={Promise.resolve(query)} />;
  const tab: Tab =
    typeof query.tab === "string" && Object.hasOwn(tabs, query.tab)
      ? (query.tab as Tab)
      : "overall";
  const street =
    tab === "flop" || tab === "turn" || tab === "river" ? tab : undefined;
  const scope = analyticalScope(query);
  const filters: StatsFilters = {
    ...scope.filters,
    ...(street ? { street } : {}),
  };
  const metric = drillParam(query.metric);
  const selected = isClass(query.cell) ? query.cell : undefined;
  const bucket =
    typeof query.bucket === "string" && Object.hasOwn(buckets, query.bucket)
      ? (query.bucket as keyof typeof buckets)
      : "denominator";
  const page = Math.max(
    1,
    Math.min(
      400,
      typeof query.page === "string" ? Number.parseInt(query.page, 10) || 1 : 1,
    ),
  );
  const subject = filters.player ?? "hero";
  const matrixView = matrixMetric(query.matrix);
  const unit = scope.params.unit;
  const drillFilters = {
    ...filters,
    ...(selected && tab === "starting" ? { starting: selected } : {}),
    ...(unit ? { unit } : {}),
  };
  const classFilters = { ...filters };
  delete classFilters.starting;
  const repo = await statistics();
  const positionView = tab === "position" || tab === "preflop";
  const [core, advanced, options, drill, position, starting, showdown] =
    await Promise.all([
      repo.report(filters),
      repo.report(filters, true),
      repo.analyticalOptions(),
      metric ? repo.drill(drillFilters, metric, bucket, (page - 1) * 24) : null,
      positionView
        ? repo.study(filters, "position", [subject], positionMetrics)
        : null,
      tab === "starting"
        ? repo.study(classFilters, "starting", [subject], matrixKeys)
        : null,
      tab === "showdown" ? repo.analyticalOverview(filters, "money") : null,
    ]);
  const sampleCount = Number(core.sample.selected);
  const pending =
    Number(core.sample.pending) || Number(advanced.sample.pending);
  const failed = Number(core.sample.failed) || Number(advanced.sample.failed);
  const units = [
    ...new Set(core.sample.units.flatMap((u) => (u.unit ? [u.unit] : []))),
  ];
  const reportUnit = unit ?? (units.length === 1 ? units[0] : undefined);
  const results = [...core.results, ...advanced.results];
  const current = {
    tab,
    cell: selected,
    matrix: tab === "starting" ? matrixView : undefined,
  };
  const href = (extra: Record<string, string | undefined> = {}) =>
    analyticalUrl(tabPath, query, { ...current, ...extra });
  const metricHref = (key: StatisticsMetric) =>
    href({ metric: key }) + "#statistics-drill";
  const pick = (
    values: MetricResult[],
    key: StatisticsMetric,
    groupUnit = reportUnit,
  ) =>
    values.find(
      (value) =>
        value.metric === key && (!value.unit || value.unit === groupUnit),
    );
  const groups: Record<string, readonly StatisticsMetric[]> =
    tab === "preflop"
      ? preflopGroups
      : street
        ? streetMetrics(street, Boolean(filters.relative))
        : tab === "showdown"
          ? { "Showdown evidence": showdownMetrics }
          : tab === "overall"
            ? { "Frequency and financial results": overviewMetrics }
            : {};
  function metricTable(heading: string, keys: readonly StatisticsMetric[]) {
    return (
      <Card key={heading} className="min-w-0 overflow-hidden">
        <h2 className="px-3.5 py-3 font-semibold">{heading}</h2>
        <div className="overflow-x-auto">
          <table className={tableStyles}>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Value</th>
                <th>Evidence</th>
                <th>Definition and coverage</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const result = pick(results, key);
                const financial = definitions[key].financial;
                const amountHint = financial && units.length > 1 && !unit;
                return (
                  <tr key={key}>
                    <th
                      scope="row"
                      className="border-t border-border text-left"
                    >
                      <Link
                        href={metricHref(key)}
                        className="font-semibold text-primary"
                      >
                        {title(key)}
                      </Link>
                    </th>
                    <td className="whitespace-nowrap font-semibold">
                      {result?.value ? formatMetric(result) : "Unavailable"}
                    </td>
                    <td className="whitespace-nowrap text-xs">
                      {result ? (
                        <>
                          {definitions[key].kind === "sum"
                            ? `${result.qualified} qualified`
                            : key === "bb100"
                              ? `${result.denominator} eligible hands`
                              : `${result.numerator} / ${result.denominator}`}
                          {String(result.opportunities) !==
                            String(result.denominator) &&
                            definitions[key].kind !== "sum" && (
                              <span className="block text-muted-foreground">
                                {result.opportunities} opportunities
                              </span>
                            )}
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          {amountHint
                            ? "Choose a financial unit"
                            : pending
                              ? "Awaiting evidence"
                              : "No eligible evidence"}
                        </span>
                      )}
                    </td>
                    <td className="min-w-52 text-xs text-muted-foreground">
                      {definitionFor(key, title(key))}
                      {result && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-primary">
                            Evidence and exclusions
                          </summary>
                          <p className="mt-1">
                            {result.qualified.toString()} qualified player-hands
                          </p>
                          {Object.entries(result.exclusions)
                            .filter(([, n]) => n > 0n)
                            .map(([reason, n]) => (
                              <p key={reason}>
                                {exclusionLabel[reason] ?? reason} ·{" "}
                                {n.toString()}
                              </p>
                            ))}
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    );
  }

  const positioned = position ? studyGroups(position, positionMetrics) : null;
  const sortKey = positionMetrics.find((key) => key === query.sort);
  const ascending = query.direction === "asc";
  const columnState =
    typeof query.columns === "string" ? query.columns : undefined;
  const positionColumns = positionMetrics.filter(
    (key) =>
      key === "hands" ||
      columnState === undefined ||
      columnState.split(",").includes(key),
  );
  const displayedPositions = [...positionsInOrder]
    .filter((pos) => positioned?.has(pos))
    .sort((a, b) =>
      sortKey && positioned
        ? compareMetric(
            pick(positioned.get(a)!.metrics, sortKey),
            pick(positioned.get(b)!.metrics, sortKey),
            ascending,
          )
        : 0,
    );
  const classes = starting ? studyGroups(starting, matrixKeys) : null;
  const matrixCells = classes
    ? matrix.map((name) => {
        const group = classes.get(name);
        const measured =
          matrixView === "recorded"
            ? undefined
            : group?.metrics.find(
                (row) =>
                  row.metric === matrixView &&
                  (!row.unit || row.unit === reportUnit),
              );
        const value =
          matrixView === "recorded"
            ? (group?.recorded.toString() ?? "—")
            : measured?.value
              ? formatMetric(measured)
              : "—";
        return {
          name,
          value,
          style: group?.recorded
            ? "bg-primary/15"
            : "bg-muted/30 text-muted-foreground",
          sample: "",
          spoken:
            name + ", " + (value === "—" ? "no eligible observations" : value),
          href: href({ cell: name }),
        };
      })
    : [];
  const replayBase = {
    ...scope.params,
    scope: "1",
    tab,
    ...(street ? { street } : {}),
    ...(tab === "starting" && selected ? { starting: selected } : {}),
    ...(selected ? { cell: selected } : {}),
    ...(tab === "starting" ? { matrix: matrixView } : {}),
    metric: metric ?? undefined,
    bucket,
  };
  const drillValue = metric ? pick(results, metric) : undefined;
  const shownCount =
    drillValue &&
    (bucket === "numerator"
      ? drillValue.numerator
      : bucket === "denominator"
        ? drillValue.denominator
        : bucket === "misses" &&
            definitions[drillValue.metric].kind === "percent"
          ? drillValue.denominator - drillValue.numerator
          : null);

  return (
    <div className="mx-auto min-w-0 max-w-[1500px] space-y-3.5">
      <AnalyticalHeader
        title="My Statistics"
        description="Playing frequencies, eligible opportunities, and supporting hands."
        action={
          <Link
            className={buttonVariants("outline", "min-h-9")}
            href={analyticalUrl("/", query)}
          >
            Overview
          </Link>
        }
      />
      {filters.batch && <p className="sr-only">Showing this import.</p>}
      <ScopeControls
        path={tabPath}
        query={query}
        options={options}
        units={units}
        view={current}
        allowOpponents
      />
      <nav
        className="flex min-w-0 flex-wrap gap-1.5 border-b border-border pb-2"
        aria-label="Statistics views"
      >
        {(Object.entries(tabs) as [Tab, string][]).map(([id, label]) => (
          <Link
            key={id}
            aria-current={id === tab ? "page" : undefined}
            className={`rounded-md border px-3 py-1.5 text-sm ${id === tab ? "border-primary/35 bg-primary/10 font-semibold text-primary" : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"}`}
            href={analyticalUrl(tabPath, query, { tab: id, street: undefined })}
          >
            {label}
          </Link>
        ))}
      </nav>
      {sampleCount === 0 ? (
        <Card className="space-y-2 p-4">
          <h2 className="font-semibold">No hands in this scope</h2>
          <p className="text-sm text-muted-foreground">
            Import completed hands or reset the scope to see eligible results.
          </p>
          <div className="flex gap-3 text-sm">
            <Link href="/import-data" className={action}>
              Import hands
            </Link>
            <Link href="/statistics" className={action}>
              Reset scope
            </Link>
          </div>
        </Card>
      ) : (
        <section
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm"
          aria-label="Statistics coverage"
        >
          <p>
            <strong>
              {Number(core.sample.recorded).toLocaleString("en-US")}
            </strong>{" "}
            observed hands{" "}
            <span className="text-muted-foreground">
              ·{" "}
              {Number(core.sample.selected) -
                Number(core.sample.pending) -
                Number(core.sample.failed)}{" "}
              core ready ·{" "}
              {Math.max(
                0,
                Number(advanced.sample.selected) -
                  Number(advanced.sample.pending) -
                  Number(advanced.sample.failed),
              )}{" "}
              advanced ready
            </span>
          </p>
          {pending || failed ? (
            <ContinueEvidence batch={scope.params.batch} />
          ) : (
            <span className="text-xs text-muted-foreground">
              Rates describe the selected sample.
            </span>
          )}
        </section>
      )}
      {metric && (
        <Card id="statistics-drill" className="scroll-mt-20 space-y-3 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-semibold">
                {title(metric)} · {bucket}
              </h2>
              <p className="text-xs text-muted-foreground">
                {shownCount != null
                  ? `${shownCount} matching opportunities in scope.`
                  : "Supporting evidence for the selected scope."}
              </p>
            </div>
            <div className="flex gap-3 text-xs">
              <Link
                className={action}
                href={replayUrl(replayBase, { queue: "stats" })}
              >
                Replay supporting hands
              </Link>
              <Link className={action} href={href()}>
                Close drill-down
              </Link>
            </div>
          </div>
          <nav
            aria-label="Evidence buckets"
            className="flex flex-wrap gap-2 text-xs"
          >
            {(Object.entries(buckets) as [keyof typeof buckets, string][])
              .filter(
                ([key]) =>
                  key !== "misses" || definitions[metric].kind === "percent",
              )
              .map(([key, label]) => (
                <Link
                  className={`rounded border border-border px-2 py-1.5 ${key === bucket ? "bg-primary/10 text-primary" : ""}`}
                  key={key}
                  aria-current={key === bucket ? "true" : undefined}
                  href={href({ metric, bucket: key }) + "#statistics-drill"}
                >
                  {label}
                </Link>
              ))}
          </nav>
          {drill?.length ? (
            <div className="overflow-x-auto">
              <table className={tableStyles}>
                <thead>
                  <tr>
                    <th>Hand</th>
                    <th>Seat</th>
                    <th>Evidence</th>
                    <th>Replay</th>
                  </tr>
                </thead>
                <tbody>
                  {drill.map((row, i) => (
                    <tr key={row.hand_id + ":" + i}>
                      <td>
                        <Link
                          href={
                            "/hand-history/" +
                            row.hand_id +
                            "?revision=" +
                            row.revision_id
                          }
                          className={action}
                        >
                          Open hand
                        </Link>
                      </td>
                      <td>{row.seat_index}</td>
                      <td>
                        {row.outcome
                          ? (exclusionLabel[row.outcome] ?? row.outcome)
                          : `${row.numerator} / ${row.denominator}`}
                        {row.supporting_sequences?.length
                          ? ` · actions ${row.supporting_sequences.map((n) => n + 1).join(", ")}`
                          : ""}
                      </td>
                      <td>
                        <Link
                          className={action}
                          href={replayUrl(replayBase, {
                            queue: "stats",
                            hand: row.hand_id,
                            revision: row.revision_id,
                            page: undefined,
                          })}
                        >
                          Replay
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No matching hands.</p>
          )}
          <div className="flex gap-3 text-xs">
            {page > 1 && (
              <Link
                className={action}
                href={
                  href({ metric, bucket, page: String(page - 1) }) +
                  "#statistics-drill"
                }
              >
                Previous
              </Link>
            )}
            {drill?.length === 24 && (
              <Link
                className={action}
                href={
                  href({ metric, bucket, page: String(page + 1) }) +
                  "#statistics-drill"
                }
              >
                Next
              </Link>
            )}
          </div>
        </Card>
      )}
      {showdown?.unit && (
        <Card className="space-y-2 p-3.5">
          <h2 className="font-semibold">
            Reconciled results · {unitName(showdown.unit)}
          </h2>
          <dl className="grid grid-cols-3 gap-2 text-sm">
            {(
              [
                ["Showdown", showdown.financial.showdown],
                ["Non-showdown", showdown.financial.nonshowdown],
                ["Unclassified", showdown.financial.unclassified],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold">{money(value, showdown.unit)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            {showdown.financial.reconciled} settled hands. W$SD counts positive
            awards at confirmed showdowns. Net includes awards and returns minus
            contributions.
          </p>
        </Card>
      )}
      {Object.entries(groups).map(([group, keys]) => metricTable(group, keys))}
      {positioned && (
        <Card className="min-w-0 overflow-hidden">
          <div className="flex items-start justify-between gap-2 p-3.5">
            <div>
              <h2 className="font-semibold">Positional breakdown</h2>
              <p className="text-xs text-muted-foreground">
                {scope.params.capacity
                  ? scope.params.capacity + "-max"
                  : "All table sizes"}{" "}
                · Heads-up BTN/SB is displayed separately.
              </p>
            </div>
            <Link
              className={action + " text-xs"}
              href={analyticalUrl("/reports/positions", query)}
            >
              Detailed positions
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-3 px-3.5 pb-3 text-xs">
            <details className="min-w-0">
              <summary className="cursor-pointer text-primary">Columns</summary>
              <div className="flex flex-wrap gap-2 pt-1">
                {positionMetrics
                  .filter((key) => key !== "hands")
                  .map((key) => {
                    const enabled = positionColumns.includes(key);
                    const next = enabled
                      ? positionColumns.filter((column) => column !== key)
                      : [...positionColumns, key];
                    return (
                      <Link
                        key={key}
                        className={action}
                        href={href({
                          columns: next.join(","),
                          sort: sortKey,
                          direction: ascending ? "asc" : "desc",
                        })}
                      >
                        {enabled ? "Hide " : "Show "}
                        {title(key)}
                      </Link>
                    );
                  })}
              </div>
            </details>
            {(
              [
                ["stakes", "Stakes"],
                ["pot", "Pot type"],
                ["depth", "Stack depth"],
                ["day", "Date"],
              ] as const
            ).map(([group, label]) => (
              <Link
                key={group}
                className={action}
                href={analyticalUrl("/reports/profitability", query, {
                  basis: "hand",
                  group,
                })}
              >
                {label}
              </Link>
            ))}
          </div>
          <div className="overflow-auto">
            <table className={tableStyles}>
              <thead>
                <tr>
                  <th>Position</th>
                  {positionColumns.map((key) => (
                    <th
                      key={key}
                      aria-sort={
                        key === sortKey
                          ? ascending
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                    >
                      <Link
                        className={action}
                        href={href({
                          columns: columnState,
                          sort: key,
                          direction:
                            sortKey === key && !ascending ? "asc" : "desc",
                        })}
                      >
                        {key === "hands" ? "Observed" : title(key)}
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {displayedPositions.map((pos) => {
                  const group = positioned.get(pos)!;
                  return (
                    <tr key={pos}>
                      <td>
                        <Link
                          className={action}
                          href={
                            analyticalUrl(tabPath, query, {
                              tab: "overall",
                              position: pos,
                              metric: "hands",
                            }) + "#statistics-drill"
                          }
                        >
                          {positionNames[pos] ?? pos}
                        </Link>
                      </td>
                      {positionColumns.map((key) => (
                        <td key={key}>
                          {key === "hands"
                            ? group.recorded.toString()
                            : pick(group.metrics, key)?.value
                              ? formatMetric(pick(group.metrics, key)!)
                              : "—"}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!displayedPositions.length && (
              <p className="p-3 text-sm text-muted-foreground">
                No qualifying positions in this scope.
              </p>
            )}
          </div>
        </Card>
      )}
      {classes && (
        <section className="min-w-0 space-y-3">
          <Card className="flex flex-wrap items-center justify-between gap-2 p-3.5">
            <div>
              <h2 className="font-semibold">Starting-hand matrix</h2>
              <p className="text-xs text-muted-foreground">
                Select a class to see its sample and supporting hands.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              {(["recorded", "vpip", "pfr", "net", "bb100"] as const).map(
                (key) => (
                  <Link
                    className={action}
                    aria-current={matrixView === key ? "true" : undefined}
                    key={key}
                    href={href({ matrix: key, cell: undefined })}
                  >
                    {key === "recorded" ? "Observed" : title(key)}
                  </Link>
                ),
              )}
              <Link
                className={action}
                href={analyticalUrl("/reports/starting-hands", query)}
              >
                Detailed matrix
              </Link>
            </div>
          </Card>
          <StartingMatrix selected={selected} cells={matrixCells} />
          {selected && (
            <Card className="space-y-2 p-3.5">
              <h3 className="font-semibold">
                {selected} · {classes.get(selected)?.recorded.toString() ?? "0"}{" "}
                observed
              </h3>
              <Link
                className={action}
                href={
                  href({ metric: "hands", cell: selected }) +
                  "#statistics-drill"
                }
              >
                Supporting hands
              </Link>
            </Card>
          )}
        </section>
      )}
      {tab === "overall" && (
        <details className="rounded-md border border-border p-3 text-xs text-muted-foreground">
          <summary className="cursor-pointer">
            Coverage by source and calculation details
          </summary>
          <p className="mt-2">
            {core.sample.coverage
              .map(
                ({ coverage, count }) =>
                  `${coverageLabel[coverage] ?? coverage} ${count}`,
              )
              .join(" · ")}
          </p>
          <Link href={href({ view: "evidence" })} className={action}>
            Open detailed evidence workspace
          </Link>
        </details>
      )}
    </div>
  );
}
