import Link from "next/link";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { tableClass } from "@/components/study/shared";
import { matrix } from "@/application/poker/statistics/study";
import { StartingMatrix } from "@/components/study/matrix";
import {
  columns,
  describe,
  dimensions,
  metrics,
  pageSize,
  warnings,
  type Config,
} from "@/application/poker/analysis/model";
import {
  analysisUrl,
  comparisonDifference,
  formatTally,
  groupLabel,
  parameters,
  replayAnalysisUrl,
  rowValue,
  tallyValue,
  unitLabel,
  type Drill,
  type GroupResult,
  type Report,
  type Tally,
} from "@/application/poker/analysis/report";
import { AnalysisChart } from "./chart";
import { ReviewFlag } from "./review";
const link = buttonVariants("outline", "min-h-9 text-xs");
const strong = "font-semibold tabular-nums";
const quiet = "text-xs text-muted-foreground";

function MetricLine({
  row,
  config,
  drill,
}: {
  row: Tally;
  config: Config;
  drill: Drill;
}) {
  return (
    <div className="min-w-0 space-y-1 rounded border border-border p-2">
      <p
        className="text-xs text-muted-foreground"
        title={metrics[row.metric].description}
      >
        {metrics[row.metric].title}
      </p>
      <p className={strong}>{formatTally(row)}</p>
      <p className={quiet}>
        {row.qualified.toLocaleString()} / {row.hands.toLocaleString()}{" "}
        unit-matched hands with evidence
      </p>
      <div className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-primary">
        {(["numerator", "denominator", "excluded", "pending"] as const).map(
          (bucket) => (
            <Link
              prefetch={false}
              key={bucket}
              href={analysisUrl(config, {
                ...drill,
                metric: row.metric,
                bucket,
                unit: row.unit,
              })}
              className="underline"
            >
              {bucket}
            </Link>
          ),
        )}
      </div>
      <p className={quiet}>
        {row.opportunities ?? "0"} opportunities · {row.pending} pending ·{" "}
        {row.failed} failed
      </p>
    </div>
  );
}

function chartNumber(row: Tally | undefined) {
  const value = row ? tallyValue(row) : null;
  return value
    ? Number(value.numerator) /
        Number(value.denominator) /
        (row!.unit.startsWith("chips:")
          ? 1
          : 10 ** Number(row!.unit.split(":")[1] ?? 0))
    : null;
}
function Visual({ config, report }: { config: Config; report: Report }) {
  if (config.viz === "table") return null;
  const metric = config.metrics[0],
    definition = metrics[metric];
  if (
    config.compare &&
    config.sample.population !== config.compare.population &&
    definition.unit === "rate"
  ) {
    return (
      <p className={quiet}>
        Rate charts require the same sampling basis for both samples.
      </p>
    );
  }
  const universe = [
    ...report.groups.flatMap((g) => g.metrics),
    ...(report.summaries.a ?? []),
    ...(report.summaries.b ?? []),
  ].filter((m) => m.metric === metric && m.qualified);
  const units = new Set(universe.map((m) => m.unit));
  if (units.size > 1)
    return (
      <p className={quiet}>
        The chart requires one accounting unit. Filter to one currency and scale
        or select a frequency or count metric.
      </p>
    );
  const unit = universe[0]?.unit;
  const value = (g: GroupResult | undefined) =>
    g?.metrics.find((m) => m.metric === metric && (!unit || m.unit === unit));
  const groups = report.groups;
  if (config.viz === "heatmap") {
    const byClass = new Map(
      groups.filter((g) => g.sample === "a").map((g) => [g.g1, g]),
    );
    return (
      <StartingMatrix
        cells={matrix.map((name) => {
          const g = byClass.get(name),
            tally = value(g),
            count = g?.hands ?? 0;
          const result = tally ? formatTally(tally) : "—";
          return {
            name,
            value: result,
            sample: count + " hands",
            style: count ? "bg-primary/10" : "bg-muted/30",
            href: analysisUrl(config, { first: name }),
            spoken: name + ", " + result + ", " + count + " hands",
          };
        })}
      />
    );
  }
  const title =
    definition.title +
    (definition.unit === "money" && unit
      ? " · " + unitLabel(unit)
      : definition.unit === "rate"
        ? " (%)"
        : "");
  if (config.viz === "comparison" && config.compare) {
    const a = report.summaries.a?.find(
      (m) => m.metric === metric && (!unit || m.unit === unit),
    );
    const b = report.summaries.b?.find(
      (m) => m.metric === metric && (!unit || m.unit === unit),
    );
    return (
      <AnalysisChart
        label={title}
        lines={false}
        points={[
          { label: "Sample A", a: chartNumber(a) },
          { label: "Sample B", a: chartNumber(b) },
        ]}
      />
    );
  }
  if (config.viz === "comparison") {
    const categories = [...new Set(groups.map((g) => g.g2))];
    if (categories.length > 2)
      return (
        <p className={quiet}>
          The comparison chart supports up to two secondary categories. All
          groups appear in the table.
        </p>
      );
    const byGroup = new Map(groups.map((g) => [g.g1 + "\t" + g.g2, g]));
    const points = [...new Set(groups.map((g) => g.g1))].map((label) => ({
      label: groupLabel(label),
      a: chartNumber(value(byGroup.get(label + "\t" + categories[0]))),
      b: chartNumber(value(byGroup.get(label + "\t" + categories[1]))),
    }));
    return (
      <AnalysisChart
        label={categories[0] ? title + " · " + categories[0] : title}
        secondary={categories[1]}
        lines={false}
        points={points}
      />
    );
  }
  const labels = [...new Set(groups.map((g) => g.g1))];
  if (config.viz === "line") labels.sort();
  const byGroup = new Map(groups.map((g) => [g.sample + g.g1, g]));
  return (
    <AnalysisChart
      label={config.compare ? "Sample A · " + title : title}
      secondary={config.compare ? "Sample B · " + title : undefined}
      lines={config.viz === "line"}
      points={labels.map((label) => ({
        label: groupLabel(label),
        a: chartNumber(value(byGroup.get("a" + label))),
        b: chartNumber(value(byGroup.get("b" + label))),
      }))}
    />
  );
}

export function AnalysisResults({
  config,
  report,
  drill,
  page,
}: {
  config: Config;
  report: Report;
  drill: Drill;
  page: number;
}) {
  const params = parameters(config, drill);
  const exportUrl = (kind: string) =>
    "/api/analysis?" + new URLSearchParams([...params, ["export", kind]]);
  const a = report.summaries.a ?? [],
    b = report.summaries.b ?? [];
  const choices = [
    ...new Map([...a, ...b].map((t) => [t.metric + ":" + t.unit, t])).values(),
  ];
  const counts = [
    {
      side: "A",
      total: report.count_a,
      selective: report.selective_a,
      pending: report.pending_a,
      sample: config.sample,
    },
    ...(config.compare
      ? [
          {
            side: "B",
            total: report.count_b,
            selective: report.selective_b,
            pending: report.pending_b,
            sample: config.compare,
          },
        ]
      : []),
  ];
  return (
    <>
      <Card className="space-y-3 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Sample summary</h2>
          <div className="flex flex-wrap gap-1.5">
            <a className={link} href={exportUrl("hands")}>
              Export hands
            </a>
            <a className={link} href={exportUrl("report")}>
              {config.compare ? "Export comparison" : "Export report"}
            </a>
            <a className={link} href={exportUrl("config")}>
              Export configuration
            </a>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {counts.map((s) => (
            <div
              key={s.side}
              className="min-w-0 rounded border border-border p-2"
            >
              <p className={strong}>
                Sample {s.side} · {s.total.toLocaleString()} matching hands
              </p>
              <p className={quiet}>
                {s.sample.population === "representative"
                  ? "Representative imported rate opportunities"
                  : "Descriptive rate opportunities"}{" "}
                · {s.selective} non-representative hands · {s.pending} awaiting
                core or advanced evidence
              </p>
              <p className="mt-1 break-words text-sm">
                {describe(s.sample.filter)}
              </p>
              {warnings(s.sample).map((w) => (
                <p key={w} className="mt-1 text-xs font-medium text-primary">
                  {w}
                </p>
              ))}
            </div>
          ))}
        </div>
        <p className={quiet}>
          Imported histories, selective live hands, and reconstructed hands keep
          their original sampling classification. Financial amounts are
          separated by currency, scale, or tournament chip unit.
        </p>
        {config.compare ? (
          <div className="max-w-full overflow-x-auto">
            <p className="mb-2 text-sm">
              {report.overlap} overlapping hands. Differences are descriptive.
              Overlapping samples share observations.
            </p>
            <table className={tableClass}>
              <caption className="sr-only">
                Comparison metrics and eligible opportunities
              </caption>
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Sample A</th>
                  <th>Sample B</th>
                  <th>A − B</th>
                </tr>
              </thead>
              <tbody>
                {choices.map((m) => {
                  const aa = a.find(
                      (t) => t.metric === m.metric && t.unit === m.unit,
                    ),
                    bb = b.find(
                      (t) => t.metric === m.metric && t.unit === m.unit,
                    );
                  return (
                    <tr key={m.metric + ":" + m.unit}>
                      <th scope="row">{metrics[m.metric].title}</th>
                      <td>
                        {aa ? (
                          <MetricLine row={aa} config={config} drill={{}} />
                        ) : (
                          "Unavailable"
                        )}
                      </td>
                      <td>
                        {bb ? (
                          <MetricLine
                            row={bb}
                            config={config}
                            drill={{ sample: "b" }}
                          />
                        ) : (
                          "Unavailable"
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        {aa && bb
                          ? comparisonDifference(aa, bb)
                          : "Unavailable"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-4">
            {a.map((m) => (
              <MetricLine
                key={m.metric + ":" + m.unit}
                row={m}
                config={config}
                drill={{}}
              />
            ))}
          </div>
        )}
        {!a.length && !b.length && (
          <p className="text-sm">No completed hands match these filters.</p>
        )}
      </Card>
      {(config.groups.length > 0 || config.viz !== "table") && (
        <Card className="min-w-0 space-y-3 p-3">
          <h2 className="text-lg font-semibold">Grouped breakdown</h2>
          {report.groups_over_limit ? (
            <p role="status">
              This output exceeds 400 groups. Narrow the filters or use a
              broader grouping.
            </p>
          ) : (
            <>
              <Visual config={config} report={report} />
              {report.groups.length > 0 && (
                <div
                  tabIndex={0}
                  aria-label="Scrollable grouped report"
                  className="max-w-full overflow-x-auto"
                >
                  <table className={tableClass}>
                    <caption className="sr-only">
                      Grouped metrics and hand-level drill-down
                    </caption>
                    <thead>
                      <tr>
                        {config.compare && <th>Sample</th>}
                        <th>{dimensions[config.groups[0]]}</th>
                        {config.groups[1] && (
                          <th>{dimensions[config.groups[1]]}</th>
                        )}
                        <th>Hands</th>
                        {config.metrics.map((m) => (
                          <th key={m}>{metrics[m].title}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.groups.map((g) => {
                        const scope: Drill = {
                          sample: g.sample === "b" ? "b" : undefined,
                          first: g.g1,
                          second: config.groups.length === 2 ? g.g2 : undefined,
                        };
                        return (
                          <tr key={JSON.stringify([g.sample, g.g1, g.g2])}>
                            {config.compare && (
                              <td>{g.sample.toUpperCase()}</td>
                            )}
                            <th scope="row">{groupLabel(g.g1)}</th>
                            {config.groups[1] && <td>{groupLabel(g.g2)}</td>}
                            <td>
                              <Link
                                prefetch={false}
                                className="text-primary underline"
                                href={analysisUrl(config, scope)}
                              >
                                {g.hands.toLocaleString()} hands
                              </Link>
                            </td>
                            {config.metrics.map((k) => (
                              <td key={k}>
                                {g.metrics
                                  .filter((m) => m.metric === k)
                                  .map((m) => (
                                    <details key={m.unit} className="min-w-28">
                                      <summary className="cursor-pointer">
                                        {formatTally(m)}
                                      </summary>
                                      <MetricLine
                                        row={m}
                                        config={config}
                                        drill={scope}
                                      />
                                    </details>
                                  ))}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Card>
      )}
      <Card className="min-w-0 space-y-3 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">
              Matching hands · {report.total.toLocaleString()}
            </h2>
            <p className={quiet}>
              Sample {drill.sample === "b" ? "B" : "A"}
              {drill.first ? " · " + groupLabel(drill.first) : ""}
              {drill.second ? " · " + groupLabel(drill.second) : ""}
              {drill.metric
                ? " · " + metrics[drill.metric].title + " " + drill.bucket
                : ""}
            </p>
          </div>
          {(drill.first || drill.metric || drill.sample) && (
            <Link prefetch={false} className={link} href={analysisUrl(config)}>
              Clear drill-down
            </Link>
          )}
          {config.compare && drill.sample !== "b" && (
            <Link
              prefetch={false}
              className={link}
              href={analysisUrl(config, { sample: "b" })}
            >
              View sample B hands
            </Link>
          )}
        </div>
        {report.rows.length ? (
          <div
            tabIndex={0}
            aria-label="Scrollable matching hands"
            className="max-w-full overflow-x-auto"
          >
            <table className={tableClass}>
              <caption className="sr-only">Filtered completed hands</caption>
              <thead>
                <tr>
                  <th>Hand</th>
                  {config.columns.map((c) => (
                    <th key={c}>{columns[c]}</th>
                  ))}
                  {drill.bucket && <th>Evidence</th>}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row) => (
                  <tr key={row.hand_id}>
                    <th scope="row" className="max-w-48 truncate">
                      {row.native_hand_id ?? row.hand_id.slice(0, 8)}
                    </th>
                    {config.columns.map((c) => (
                      <td
                        key={c}
                        className="max-w-48 truncate"
                        title={rowValue(row, c)}
                      >
                        {rowValue(row, c)}
                      </td>
                    ))}
                    {drill.bucket && (
                      <td className="max-w-40 truncate">
                        {row.reason?.replaceAll("_", " ") ??
                          (row.anchor != null
                            ? "Action " + row.anchor
                            : "Qualifying hand")}
                      </td>
                    )}
                    <td>
                      <div className="flex gap-1 whitespace-nowrap">
                        <Link
                          prefetch={false}
                          className={link}
                          href={replayAnalysisUrl(config, drill, row, page)}
                        >
                          Replay
                        </Link>
                        <Link
                          prefetch={false}
                          className={link}
                          href={
                            "/hand-history/" +
                            row.hand_id +
                            "?revision=" +
                            row.revision_id
                          }
                        >
                          Detail
                        </Link>
                        <ReviewFlag
                          hand={row.hand_id}
                          reviewed={row.reviewed}
                          revision={row.revision_id}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No supporting hands on this page.
          </p>
        )}
        <nav
          aria-label="Matching hands pagination"
          className="flex flex-wrap items-center gap-2 text-xs"
        >
          {page > 0 && (
            <Link
              className={link}
              href={analysisUrl(config, drill, page - 1)}
              prefetch={false}
            >
              Previous page
            </Link>
          )}
          <span>Page {page + 1}</span>
          {(page + 1) * pageSize < report.total && (
            <Link
              className={link}
              href={analysisUrl(config, drill, page + 1)}
              prefetch={false}
            >
              Next page
            </Link>
          )}
        </nav>
      </Card>
    </>
  );
}
