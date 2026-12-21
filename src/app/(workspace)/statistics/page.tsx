import { GameAssessmentPage } from "@/components/intelligence/game-assessment";
import { assessmentControls } from "@/application/poker/intelligence/scope";
import Link from "next/link";
import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import {
  matrixKeys,
  summaryMetrics,
  postflopComparisons,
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
  decimal,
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
import { advancedGroups } from "@/domain/poker/statistics/advanced-model";
import { replayUrl } from "@/application/poker/replay/queue";
import { money } from "@/application/poker/finance/report";
import {
  AnalyticalHeader,
  ScopeControls,
  tableStyles,
} from "@/components/analytics/scope";
import { ContinueEvidence } from "@/components/analytics/readiness";
import LegacyStatistics from "@/components/statistics/legacy-workspace";
import {
  StartingStudy,
  matrixViews,
} from "@/components/statistics/starting-study";
import {
  countLabel,
  frequencyLabel,
  historicalObservations,
  netBigBlinds,
  percentLabel,
  plainMetric,
  shortMetric,
} from "@/application/poker/statistics/presentation";
import {
  FrequencyBar,
  MoneyBars,
  Observations,
  OpportunityCount,
  PositionChart,
  ReportPanel,
  reportLink,
  reportTable,
  tabStyle,
} from "@/components/statistics/report";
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
const title = (key: StatisticsMetric) =>
  shortMetric[key] ?? definitions[key].title;
const primaryViews = [
  "overall",
  "preflop",
  "flop",
  "showdown",
  "starting",
] as const;
export default async function MyStatistics({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  if (query.view === "evidence")
    return <LegacyStatistics searchParams={Promise.resolve(query)} />;
  if (
    query.tab === "assessment" ||
    (!query.tab &&
      !query.metric &&
      !query.cell &&
      !query.view &&
      query.player !== "all")
  )
    return <GameAssessmentPage query={query} />;
  const tab: Tab =
    typeof query.tab === "string" && Object.hasOwn(tabs, query.tab)
      ? (query.tab as Tab)
      : "overall";
  const street =
    tab === "flop" || tab === "turn" || tab === "river" ? tab : undefined;
  const scope = analyticalScope(query);
  const filters: StatsFilters = { ...scope.filters };
  const stealOpener = tab === "preflop" ? filters.stealPosition : undefined;
  delete filters.stealPosition;
  if (street) filters.street = street;
  else delete filters.street;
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
  const requestedMatrix =
    query.matrix === "net_bb" || query.matrix === "net"
      ? "net_bb"
      : matrixMetric(query.matrix);
  const matrixView =
    matrixViews.find(([key]) => key === requestedMatrix)?.[0] ?? "recorded";
  const compare =
    street &&
    typeof query.compare === "string" &&
    Object.hasOwn(postflopComparisons, query.compare)
      ? (query.compare as keyof typeof postflopComparisons)
      : street
        ? "relative"
        : undefined;
  const comparisonMetrics = street
    ? ([
        `cbet_${street}`,
        `fold_cbet_${street}`,
        `check_raise_${street}`,
      ] as const)
    : [];
  const comparison = compare ? postflopComparisons[compare] : undefined;
  const canCompare =
    comparison &&
    compare &&
    !filters[compare] &&
    (compare !== "relative" ||
      !filters.flopCohort ||
      filters.flopCohort === "heads_up");
  const unit = scope.params.unit;
  const stealMetric = advancedGroups["Steals and blind defense"].some(
    (key) => key === metric,
  );
  const drillFilters = {
    ...filters,
    ...(stealOpener && stealMetric ? { stealPosition: stealOpener } : {}),
    ...(selected && tab === "starting" ? { starting: selected } : {}),
    ...(unit ? { unit } : {}),
  };
  const classFilters = { ...filters };
  delete classFilters.starting;
  const repo = await statistics();
  const positionView =
    ["overall", "position", "preflop"].includes(tab) ||
    (tab === "starting" && selected);
  const [
    core,
    advanced,
    options,
    drill,
    position,
    starting,
    showdown,
    comparisonData,
    stealData,
  ] = await Promise.all([
    repo.report(filters),
    repo.report(filters, true),
    repo.analyticalOptions(),
    metric ? repo.drill(drillFilters, metric, bucket, (page - 1) * 24) : null,
    positionView
      ? repo.study(
          tab === "starting" ? drillFilters : filters,
          "position",
          [subject],
          positionMetrics,
        )
      : null,
    tab === "starting"
      ? repo.study(classFilters, "starting", [subject], matrixKeys)
      : null,
    tab === "showdown" ? repo.analyticalOverview(filters, "money") : null,
    canCompare && compare === "relative"
      ? repo.study(
          { ...filters, flopCohort: "heads_up" },
          "relative",
          [subject],
          comparisonMetrics,
        )
      : canCompare && comparison && compare
        ? Promise.all(
            comparison.cohorts.map(([value]) =>
              repo.study(
                { ...filters, [compare]: value },
                "player",
                [subject],
                comparisonMetrics,
              ),
            ),
          )
        : null,
    stealOpener
      ? repo.report({ ...filters, stealPosition: stealOpener }, true)
      : null,
  ]);
  const sampleCount = Number(core.sample.selected);
  const pending =
    Number(core.sample.pending) || Number(advanced.sample.pending);
  const failed = Number(core.sample.failed) || Number(advanced.sample.failed);
  const units = [
    ...new Set(core.sample.units.flatMap((u) => (u.unit ? [u.unit] : []))),
  ];
  const reportUnit = unit ?? (units.length === 1 ? units[0] : undefined);
  const cashUnits = units.filter((key) => !key.startsWith("chips:"));
  const blindUnit = unit ?? (cashUnits.length === 1 ? cashUnits[0] : undefined);
  const results = [
    ...core.results,
    ...advanced.results.map((result) =>
      stealData &&
      advancedGroups["Steals and blind defense"].some(
        (key) => key === result.metric,
      )
        ? (stealData.results.find(({ metric }) => metric === result.metric) ??
          result)
        : result,
    ),
  ];
  const current = {
    tab,
    cell: tab === "starting" ? selected : undefined,
    compare,
    matrix: tab === "starting" ? matrixView : undefined,
  };
  const href = (extra: Record<string, string | undefined> = {}) =>
    analyticalUrl(tabPath, query, { ...current, ...extra });
  const metricHref = (key: StatisticsMetric) =>
    href({ metric: key }) + "#statistics-drill";
  const pick = (
    values: MetricResult[],
    key: StatisticsMetric,
    groupUnit = key === "bb100" ? blindUnit : reportUnit,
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
            ? { "Additional summary metrics": ["afq", "wwsf", "net", "bb100"] }
            : {};
  function metricTable(heading: string, keys: readonly StatisticsMetric[]) {
    return (
      <ReportPanel key={heading} title={heading}>
        <div className="overflow-x-auto">
          <table className={reportTable}>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Result</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const result = pick(results, key);
                const kind = definitions[key].kind;
                return (
                  <tr key={key}>
                    <td>
                      <Link href={metricHref(key)} className={reportLink}>
                        {title(key)}
                      </Link>
                      {plainMetric[key] && (
                        <span className="ml-1.5 text-xs text-muted-foreground">
                          {plainMetric[key]}
                        </span>
                      )}
                      <details className="text-xs text-muted-foreground">
                        <summary className="w-fit cursor-pointer">
                          Definition
                        </summary>
                        <p className="mt-1 max-w-64">
                          {definitionFor(key, title(key))}
                        </p>
                        {result && <p>Version {result.version}</p>}
                      </details>
                    </td>
                    <td className="whitespace-nowrap font-semibold">
                      {result?.value ? formatMetric(result) : "—"}
                    </td>
                    <td className="text-xs text-muted-foreground">
                      {result ? (
                        kind === "percent" ? (
                          <OpportunityCount result={result} />
                        ) : kind === "sum" ? (
                          `${countLabel(result.qualified)} covered`
                        ) : (
                          `${countLabel(result.denominator)} ${key === "bb100" ? "hands" : "calls"}`
                        )
                      ) : definitions[key].financial &&
                        units.length > 1 &&
                        !unit ? (
                        "Choose a financial unit"
                      ) : pending ? (
                        "Awaiting evidence"
                      ) : (
                        "Unavailable"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ReportPanel>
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
      (tab === "position"
        ? columnState === undefined || columnState.split(",").includes(key)
        : key !== "net"),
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
        const key = matrixView === "net_bb" ? "bb100" : matrixView;
        const measured =
          key === "recorded" ? undefined : pick(group?.metrics ?? [], key);
        const net = netBigBlinds(measured);
        const observed = Boolean(group?.recorded);
        const value =
          matrixView === "recorded"
            ? observed
              ? countLabel(group!.recorded)
              : "·"
            : !observed
              ? "·"
              : !measured?.value
                ? "—"
                : matrixView === "net_bb"
                  ? decimal(net ?? null, 1)
                  : matrixView === "bb100"
                    ? decimal(measured.value, 1)
                    : percentLabel(measured);
        const positive = (measured?.value?.numerator ?? 0n) > 0n;
        const negative = (measured?.value?.numerator ?? 0n) < 0n;
        return {
          name,
          value,
          style: !observed
            ? "bg-muted/20 text-muted-foreground"
            : value === "—"
              ? "bg-muted/65"
              : negative
                ? "bg-destructive/15"
                : positive || matrixView === "recorded"
                  ? "bg-primary/15"
                  : "bg-muted/35",
          sample: "",
          spoken:
            name +
            ", " +
            (!observed ? "unobserved" : value === "—" ? "unavailable" : value),
          href: href({ cell: name, starting: undefined }) + "#starting-class",
        };
      })
    : [];
  const replayBase = {
    ...scope.params,
    scope: "1",
    tab,
    compare,
    street,
    stealPosition: stealOpener && stealMetric ? stealOpener : undefined,

    ...(tab === "starting" && selected ? { starting: selected } : {}),
    ...(selected ? { cell: selected } : {}),
    ...(tab === "starting" ? { matrix: matrixView } : {}),
    metric: metric ?? undefined,
    bucket,
  };
  const selectedClass = selected ? classes?.get(selected) : undefined;
  const drillValue = metric
    ? pick(
        selected && tab === "starting"
          ? (selectedClass?.metrics ?? [])
          : results,
        metric,
      )
    : undefined;
  const evidenceHref = (key: StatisticsMetric, position?: string) =>
    href({ metric: key, position: position ?? scope.params.position }) +
    "#statistics-drill";
  const positions = displayedPositions.map(
    (position) => [position, positioned!.get(position)!] as const,
  );
  const observations = historicalObservations(results, positioned);
  const cohortGroups =
    comparisonData && !Array.isArray(comparisonData)
      ? studyGroups(comparisonData, comparisonMetrics)
      : null;
  const coverage = core.sample.coverage.map(
    ({ coverage, count }) =>
      `${coverageLabel[coverage] ?? coverage} ${countLabel(count)}`,
  );
  const hasSmallSample = results.some(
    (result) =>
      summaryMetrics.some((key) => result.metric === key) &&
      result.denominator > 0n &&
      result.denominator < 20n,
  );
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
        description="Review how you played and open the hands behind each result."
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
        allowStealPosition={tab === "preflop"}
      />
      <nav
        className="flex min-w-0 flex-wrap gap-1.5 border-b border-border pb-2"
        aria-label="Statistics views"
      >
        <Link
          className={tabStyle(false)}
          href={analyticalUrl(tabPath, query, {
            tab: "assessment",
            ...assessmentControls(query),
          })}
        >
          Game Assessment
        </Link>
        {primaryViews.map((id) => {
          const active = id === tab || (id === "flop" && Boolean(street));
          return (
            <Link
              key={id}
              aria-current={active ? "page" : undefined}
              className={tabStyle(active)}
              href={analyticalUrl(tabPath, query, {
                tab: id,
                street: undefined,
                stealPosition: id === "preflop" ? stealOpener : undefined,
              })}
            >
              {id === "flop" ? "Postflop" : tabs[id]}
            </Link>
          );
        })}
        <Link
          className={tabStyle(tab === "position") + " ml-auto"}
          aria-current={tab === "position" ? "page" : undefined}
          href={analyticalUrl(tabPath, query, {
            tab: "position",
            street: undefined,
          })}
        >
          Position report
        </Link>
      </nav>
      {street && (
        <nav aria-label="Postflop street" className="flex items-center gap-1">
          {(["flop", "turn", "river"] as const).map((id) => (
            <Link
              key={id}
              className={tabStyle(id === street)}
              aria-current={id === street ? "page" : undefined}
              href={href({ tab: id, street: undefined })}
            >
              {tabs[id]}
            </Link>
          ))}
        </nav>
      )}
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
            <strong>{countLabel(core.sample.recorded)}</strong> observed hands
            <span className="text-muted-foreground">
              {" "}
              · {countLabel(core.sample.selected)} player-hands in scope
            </span>
          </p>
          {pending || failed ? (
            <span className="flex flex-wrap items-center gap-2 text-xs">
              {pending ? (
                <span>Evidence pending</span>
              ) : (
                <span>Evidence needs attention</span>
              )}
              <ContinueEvidence batch={scope.params.batch} />
            </span>
          ) : hasSmallSample && tab === "overall" ? (
            <span className="text-xs text-muted-foreground">
              Small sample for some metrics. Read these as observed results.
            </span>
          ) : null}
        </section>
      )}
      {metric && (
        <Card id="statistics-drill" className="scroll-mt-20 space-y-3 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-semibold">
                {title(metric)} · {buckets[bucket]}
              </h2>
              <p className="text-xs text-muted-foreground">
                {shownCount != null
                  ? `${countLabel(shownCount)} matching ${drillValue?.denominatorUnit === "decision" ? "decisions" : "hands"} in scope.`
                  : "Supporting evidence for the selected scope."}
              </p>
              {drillValue && definitions[metric].kind === "percent" && (
                <p className="mt-1 text-xs text-muted-foreground">
                  <strong className="text-foreground">
                    {drillValue.value
                      ? formatMetric(drillValue)
                      : "Unavailable"}
                  </strong>{" "}
                  · {frequencyLabel(drillValue)} successful / eligible
                  {drillValue.denominator > 0n && (
                    <>
                      {" "}
                      ·{" "}
                      {countLabel(
                        drillValue.denominator - drillValue.numerator,
                      )}{" "}
                      other decisions
                    </>
                  )}
                </p>
              )}
              <details className="mt-1 text-xs text-muted-foreground">
                <summary className="cursor-pointer">
                  Definition and evidence details
                </summary>
                <p>{definitionFor(metric, title(metric))}</p>
                {drillValue && <p>Version {drillValue.version}</p>}
                {drillValue && definitions[metric].kind === "ratio" && (
                  <p>
                    {countLabel(drillValue.numerator)} bets or raises ·{" "}
                    {countLabel(drillValue.denominator)} calls ·{" "}
                    {countLabel(drillValue.opportunities)} eligible actions
                  </p>
                )}
                {Object.entries(drillValue?.exclusions ?? {})
                  .filter(([, count]) => count > 0n)
                  .map(([reason, count]) => (
                    <p key={reason}>
                      {exclusionLabel[reason] ?? reason} · {countLabel(count)}
                    </p>
                  ))}
              </details>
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
      {tab === "overall" && sampleCount > 0 && (
        <>
          <section
            aria-label="Summary metrics"
            className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7"
          >
            {summaryMetrics.map((key) => {
              const result = pick(results, key);
              return (
                <Link
                  key={key}
                  href={metricHref(key)}
                  className="min-w-0 rounded-lg border border-border bg-card px-3 py-2.5 hover:border-primary/50"
                >
                  <h2 className="text-xs font-semibold text-primary">
                    {title(key)}
                  </h2>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums">
                    {result?.value ? formatMetric(result) : "—"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {plainMetric[key]}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {key === "af" &&
                    result?.opportunities &&
                    !result.denominator
                      ? `${countLabel(result.numerator)} bets or raises · no calls`
                      : result?.denominator
                        ? key === "af"
                          ? `${countLabel(result.denominator)} calls`
                          : frequencyLabel(result)
                        : "0 eligible"}
                  </p>
                </Link>
              );
            })}
          </section>
          <div className="grid gap-3 lg:grid-cols-[1.15fr_1fr]">
            <PositionChart rows={positions} href={evidenceHref} />
            <Observations observations={observations} href={evidenceHref} />
          </div>
        </>
      )}
      {tab === "preflop" && sampleCount > 0 && (
        <div className="grid gap-3 lg:grid-cols-[1.15fr_1fr]">
          <PositionChart rows={positions} href={evidenceHref} />
          <ReportPanel title="Preflop context">
            <div className="space-y-2 px-3.5 pb-3 text-sm text-muted-foreground">
              <p>
                Use scope filters to select a seat position, a table size, or an
                effective stack depth.
              </p>
              <p>
                For steal success and blind responses, select the steal opener
                below or in scope filters.
              </p>
              <nav
                aria-label="Steal opener position"
                className="flex flex-wrap gap-1"
              >
                {(
                  [
                    [undefined, "All openers"],
                    ["CO", "Cutoff"],
                    ["BTN", "Button"],
                    ["SB", "Small blind"],
                    ["BTN_SB", "Heads-up BTN/SB"],
                  ] as const
                ).map(([value, label]) => (
                  <Link
                    key={label}
                    className={tabStyle(stealOpener === value)}
                    aria-current={stealOpener === value ? "true" : undefined}
                    href={href({ stealPosition: value })}
                  >
                    {label}
                  </Link>
                ))}
              </nav>
              {stealOpener && (
                <p>
                  Only steal and blind response metrics use the selected opener.
                </p>
              )}
            </div>
          </ReportPanel>
        </div>
      )}
      {comparison && street && sampleCount > 0 && (
        <ReportPanel
          title={tabs[street] + " context comparison"}
          action={
            <span className="text-xs text-muted-foreground">
              {comparison.description}
            </span>
          }
        >
          <nav
            aria-label="Postflop comparison"
            className="flex flex-wrap gap-1 px-3 pb-2"
          >
            {Object.entries(postflopComparisons).map(([key, option]) => (
              <Link
                key={key}
                className={tabStyle(compare === key)}
                aria-current={compare === key ? "true" : undefined}
                href={href({ compare: key })}
              >
                {option.label}
              </Link>
            ))}
          </nav>
          {canCompare ? (
            <div className="overflow-x-auto">
              <table className={reportTable}>
                <thead>
                  <tr>
                    <th>Context</th>
                    {comparisonMetrics.map((key) => (
                      <th key={key}>{title(key)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.cohorts.map(([key, label], index) => {
                    const group =
                      cohortGroups?.get(key) ??
                      (Array.isArray(comparisonData) && comparisonData[index]
                        ? studyGroups(
                            comparisonData[index],
                            comparisonMetrics,
                          ).get(subject)
                        : undefined);
                    const context = {
                      ...(compare === "relative"
                        ? { flopCohort: "heads_up" }
                        : {}),
                      [compare!]: key,
                    };
                    return (
                      <tr key={key}>
                        <td className="font-medium">{label}</td>
                        {comparisonMetrics.map((metric) => {
                          const result = pick(group?.metrics ?? [], metric);
                          return (
                            <td key={metric} className="min-w-28">
                              <Link
                                className="block rounded focus-visible:outline-primary"
                                aria-label={`${label}, ${title(metric)}, ${result?.denominator ? frequencyLabel(result) : "no eligible opportunities"}`}
                                href={
                                  href({ ...context, metric }) +
                                  "#statistics-drill"
                                }
                              >
                                <FrequencyBar value={result} />
                              </Link>
                              <p className="mt-0.5 text-right text-xs text-muted-foreground">
                                {result?.denominator
                                  ? frequencyLabel(result)
                                  : "0 eligible"}
                              </p>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-3.5 pb-3 text-sm text-muted-foreground">
              Your scope narrows this comparison.{" "}
              <Link
                className={reportLink}
                href={href({
                  [compare!]: undefined,
                  ...(compare === "relative" ? { flopCohort: undefined } : {}),
                })}
              >
                Clear the comparison filter
              </Link>
            </p>
          )}
        </ReportPanel>
      )}
      {tab === "showdown" && sampleCount > 0 && (
        <>
          <ReportPanel title="Reaching showdown and winning awards">
            <div className="space-y-2 px-3.5 pb-3 sm:grid sm:grid-cols-3 sm:gap-4 sm:space-y-0">
              {(["wtsd", "wsd", "wwsf"] as const).map((key) => {
                const result = pick(results, key);
                return (
                  <div key={key}>
                    <Link
                      className={reportLink + " text-sm"}
                      href={metricHref(key)}
                    >
                      {title(key)} · {plainMetric[key]}
                    </Link>
                    <div className="mt-1">
                      <FrequencyBar value={result} />
                    </div>
                    {result && (
                      <p className="text-xs text-muted-foreground">
                        <OpportunityCount result={result} />
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </ReportPanel>
          <ReportPanel
            title="Net results by showdown"
            action={
              showdown?.unit && (
                <span className="text-xs text-muted-foreground">
                  {unitName(showdown.unit)}
                </span>
              )
            }
          >
            {showdown?.unit && BigInt(showdown.financial.reconciled) > 0n ? (
              <MoneyBars
                rows={[
                  {
                    label: "Showdown",
                    value: showdown.financial.showdown,
                    href:
                      href({ metric: "showdowns", bucket: "numerator" }) +
                      "#statistics-drill",
                  },
                  {
                    label: "Non-showdown",
                    value: showdown.financial.nonshowdown,
                  },
                  {
                    label: "Unclassified result",
                    value: showdown.financial.unclassified,
                  },
                ]}
                format={(value) => money(value, showdown.unit!)}
              />
            ) : (
              <p className="px-3.5 pb-2 text-sm text-muted-foreground">
                {units.length > 1 && !unit
                  ? "Choose a financial unit in Scope."
                  : "No reconciled results in this scope."}
              </p>
            )}
            <p className="px-3.5 pb-3 text-xs text-muted-foreground">
              W$SD and WWSF count positive pot awards, including shares of a
              split pot. Net results are awards and returns minus contributions.
              <Link className={reportLink + " ml-1"} href={metricHref("net")}>
                Review reconciled hands
              </Link>
            </p>
          </ReportPanel>
        </>
      )}
      {tab !== "overall" &&
        Object.keys(groups).length > 0 &&
        (tab === "showdown" ? (
          <details className="rounded-lg border border-border bg-card p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Detailed showdown metrics
            </summary>
            <div className="pt-2">
              {Object.entries(groups).map(([group, keys]) =>
                metricTable(group, keys),
              )}
            </div>
          </details>
        ) : (
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {Object.entries(groups).map(([group, keys]) =>
              metricTable(group, keys),
            )}
          </div>
        ))}
      {positioned && tab !== "starting" && (
        <Card className="min-w-0 overflow-hidden">
          <div className="flex items-start justify-between gap-2 p-3.5">
            <div>
              <h2 className="font-semibold">Positional breakdown</h2>
              <p className="text-xs text-muted-foreground">
                {scope.params.capacity
                  ? scope.params.capacity + "-max"
                  : "All table sizes"}{" "}
                · Heads-up BTN/SB is displayed separately.
                {blindUnit &&
                  !blindUnit.startsWith("chips:") &&
                  ` Big-blind results use ${blindUnit.split(":")[0]} cash.`}
              </p>
            </div>
            <Link
              className={action + " text-xs"}
              href={analyticalUrl("/reports/positions", query)}
            >
              Detailed positions
            </Link>
          </div>
          {tab === "position" && (
            <div className="flex flex-wrap items-center gap-3 px-3.5 pb-3 text-xs">
              <details className="min-w-0">
                <summary className="cursor-pointer text-primary">
                  Columns
                </summary>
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
          )}
          <div className="overflow-auto">
            <table className={reportTable}>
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
                        {key === "hands"
                          ? "Hands"
                          : key === "bb100"
                            ? "BB/100"
                            : title(key)}
                      </Link>
                    </th>
                  ))}
                  <th>Net BB</th>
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
                          href={evidenceHref("hands", pos)}
                        >
                          {positionNames[pos] ?? pos}
                        </Link>
                      </td>
                      {positionColumns.map((key) => {
                        const result = pick(group.metrics, key);
                        return (
                          <td key={key} className="whitespace-nowrap">
                            {key === "hands" ? (
                              countLabel(group.recorded)
                            ) : result?.value ? (
                              <Link
                                className={reportLink}
                                href={evidenceHref(key, pos)}
                                title={
                                  definitions[key].kind === "percent"
                                    ? frequencyLabel(result) +
                                      " successful / eligible"
                                    : undefined
                                }
                              >
                                {key === "bb100"
                                  ? decimal(result.value)
                                  : definitions[key].kind === "percent"
                                    ? percentLabel(result)
                                    : formatMetric(result)}
                              </Link>
                            ) : (
                              "—"
                            )}
                          </td>
                        );
                      })}
                      <td>
                        {decimal(
                          netBigBlinds(pick(group.metrics, "bb100")) ?? null,
                        ).replace("Unavailable", "—")}
                      </td>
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
      {tab === "overall" && sampleCount > 0 && (
        <details className="rounded-lg border border-border bg-card p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Additional summary metrics
          </summary>
          <div className="pt-2">
            {Object.entries(groups).map(([group, keys]) =>
              metricTable(group, keys),
            )}
          </div>
        </details>
      )}
      {classes && (
        <StartingStudy
          matrixView={matrixView}
          matrixCells={matrixCells}
          selected={selected}
          selectedClass={selectedClass}
          positions={positions}
          blindUnit={blindUnit}
          pick={pick}
          matrixHref={(measure) => href({ matrix: measure })}
          metricHref={metricHref}
          evidenceHref={evidenceHref}
          detailedHref={analyticalUrl("/reports/starting-hands", query)}
          metricTitle={title}
        />
      )}
      <details className="rounded-md border border-border p-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer">
          Coverage and calculation details
        </summary>
        <p className="mt-2">
          {coverage.join(" · ") || "No calculated evidence in this scope."}
        </p>
        <p className="mt-1">
          Core pending {countLabel(core.sample.pending)} · Advanced pending{" "}
          {countLabel(advanced.sample.pending)} · Failed{" "}
          {countLabel(core.sample.failed)} core /{" "}
          {countLabel(advanced.sample.failed)} advanced
        </p>
        <div className="mt-2 flex flex-wrap gap-3">
          <Link href={href({ view: "evidence" })} className={reportLink}>
            Open detailed evidence workspace
          </Link>
          <Link
            href={analyticalUrl("/reports/positions", query)}
            className={reportLink}
          >
            Full position report
          </Link>
        </div>
      </details>
    </div>
  );
}
