import Link from "next/link";
import { decimal } from "@/application/poker/statistics/format";
import {
  analysisUrl,
  formatTally,
  fraction,
  groupLabel,
  tallyValue,
  type GroupResult,
  type Report,
  type Tally,
} from "@/application/poker/analysis/report";
import {
  metrics,
  type Config,
  type Metric,
} from "@/application/poker/analysis/model";
import {
  reportedLabels,
  templateHref,
  type TemplateId,
} from "@/application/poker/analysis/templates";
import {
  isClass,
  matrix,
  type Query,
} from "@/application/poker/statistics/study";
import { StartingMatrix } from "@/components/study/matrix";
import {
  ReportPanel,
  reportLink,
  reportTable,
} from "@/components/statistics/report";

const count = (n: number) => n.toLocaleString("en-US");
const label = (name: string) =>
  reportedLabels[name] ?? groupLabel(name).replaceAll("_", " ");
const balance = (row: Tally) =>
  row.unit.startsWith("bb100") && row.n !== null
    ? decimal(fraction(row.n)) + " BB"
    : formatTally(row);
export const measures = {
  hands: "Hands observed",
  net: "Net result",
  net_bb: "Net BB",
  bb100: "BB/100",
  vpip: "VPIP",
  pfr: "PFR",
  rfi: "RFI",
  cold_call: "Cold-call frequency",
  three_bet: "Three-bet",
  cbet_flop: "Flop c-bet",
  wtsd: "WTSD",
} as const;
export type Measure = keyof typeof measures;
const measureMetric = (measure: Measure): Metric =>
  measure === "net_bb" ? "bb100" : measure;

function display(row: Tally, measure: Measure) {
  return measure === "net_bb" ? balance(row) : formatTally(row);
}

function read(row: Tally | undefined, measure: Measure) {
  if (!row || row.n === null) return null;
  return measure === "net_bb" ? fraction(row.n) : tallyValue(row);
}

function sortValue(a: ReturnType<typeof read>, b: ReturnType<typeof read>) {
  if (!a) return b ? 1 : 0;
  if (!b) return -1;
  const distance = a.numerator * b.denominator - b.numerator * a.denominator;
  return distance > 0n ? -1 : distance < 0n ? 1 : 0;
}

function Amounts({ rows }: { rows: Tally[] }) {
  const known = rows.filter((row) => row.unit);
  return (
    <div className="space-y-1 text-sm">
      {known.length
        ? known.map((row) => (
            <p key={row.unit}>
              <strong>{formatTally(row)}</strong>
              <span className="ml-1 text-xs text-muted-foreground">
                {row.unit.startsWith("bb100:")
                  ? row.unit.split(":")[1] + " · "
                  : ""}
                {count(row.qualified)} covered
              </span>
            </p>
          ))
        : "—"}
    </div>
  );
}

export function ReadyResults({
  id,
  report,
  config,
  query,
  measure,
}: {
  id: TemplateId;
  report: Report;
  config: Config;
  query: Query;
  measure: Measure;
}) {
  const totals = report.summaries.a ?? [];
  const currentMetric = measureMetric(measure);
  const variants = [
    ...new Set(
      totals
        .filter((row) => row.metric === currentMetric && row.qualified > 0)
        .map((row) => row.unit),
    ),
  ];
  const comparable = variants.length <= 1;
  const unit = variants[0];
  const pick = (group: GroupResult) =>
    group.metrics.find(
      (row) => row.metric === currentMetric && (!unit || unit === row.unit),
    );
  const href = (group: GroupResult) =>
    templateHref(id, query, {
      first: group.g1,
      second: config.groups.length === 2 ? group.g2 : undefined,
    }) + "#report-hands";
  const groups = report.groups.filter((row) => row.sample === "a");
  const ordered = [...groups].sort((a, b) => {
    if (query.sort === "label")
      return a.g1.localeCompare(b.g1) || a.g2.localeCompare(b.g2);
    if (query.sort === "result" && comparable)
      return (
        sortValue(read(pick(a), measure), read(pick(b), measure)) ||
        b.hands - a.hands
      );
    return b.hands - a.hands;
  });
  const largest = [...groups].sort((a, b) => b.hands - a.hands)[0];
  const show = (group: GroupResult) =>
    [
      label(group.g1),
      ...(config.groups.length === 2 ? [label(group.g2)] : []),
    ].join(" · ");
  const numeric = (group: GroupResult) => {
    const tally = read(pick(group), measure);
    return tally === null
      ? null
      : Number(tally.numerator) / Number(tally.denominator);
  };
  const max = Math.max(
    0,
    ...groups.map((group) => Math.abs(numeric(group) ?? 0)),
  );
  const financial = totals.filter((row) => row.metric === "net" && row.unit);
  const rateKey = config.metrics.find((key) => metrics[key].unit === "rate");
  const rates = rateKey
    ? groups
        .flatMap((group) => {
          const tally = group.metrics.find(
            (row) => row.metric === rateKey && tallyValue(row) !== null,
          );
          return tally ? [{ group, tally }] : [];
        })
        .sort((a, b) => sortValue(tallyValue(a.tally), tallyValue(b.tally)))
    : [];
  const highest = rates[0],
    lowest = rates.at(-1);
  const visibleRates = config.metrics.filter(
    (key) => !["hands", "net", "bb100"].includes(key),
  );
  const byClass = new Map(groups.map((group) => [group.g1, group]));
  const selected = isClass(query.cell) ? byClass.get(query.cell) : undefined;
  return (
    <>
      <section
        aria-label="Report summary"
        className="grid grid-cols-2 gap-2 md:grid-cols-4"
      >
        <ReportPanel title="Observed hands">
          <p className="px-3.5 pb-2 text-xl font-semibold">
            {count(report.count_a)}
          </p>
        </ReportPanel>
        <ReportPanel title="Reconciled net">
          <div className="px-3.5 pb-2">
            <Amounts rows={financial} />
          </div>
        </ReportPanel>
        <ReportPanel title="BB/100">
          <div className="px-3.5 pb-2">
            <Amounts
              rows={totals.filter(
                (r) => r.metric === "bb100" && r.qualified > 0,
              )}
            />
          </div>
        </ReportPanel>
        <ReportPanel title="Evidence awaiting calculation">
          <p className="px-3.5 pb-2 text-xl font-semibold">
            {count(report.pending_a)}
          </p>
        </ReportPanel>
      </section>
      {report.count_a === 0 ? (
        <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">
          No completed hands match this scope.
        </p>
      ) : null}
      {report.groups_over_limit && (
        <p className="rounded-lg border border-border p-3 text-sm">
          This grouping exceeds 400 categories. Choose fewer groupings or narrow
          the scope.
        </p>
      )}
      {groups.length > 0 && (
        <ReportPanel title="What stands out">
          <ul className="space-y-1 px-3.5 pb-3 text-sm text-muted-foreground">
            {largest && (
              <li>
                <Link href={href(largest)} className={reportLink}>
                  {show(largest)}
                </Link>{" "}
                has the largest observed sample with {count(largest.hands)}{" "}
                hands.
              </li>
            )}
            {(() => {
              const costs = groups.flatMap((group) =>
                group.metrics
                  .filter(
                    (row) =>
                      row.metric === "net" &&
                      row.n !== null &&
                      row.n.startsWith("-"),
                  )
                  .map((row) => ({ group, row })),
              );
              const units = new Set(costs.map((entry) => entry.row.unit));
              if (
                !costs.length ||
                units.size !== 1 ||
                financial.filter((row) => row.qualified > 0).length !== 1
              )
                return null;
              const loss = costs.sort((a, b) =>
                sortValue(tallyValue(b.row), tallyValue(a.row)),
              )[0];
              return (
                <li>
                  <Link className={reportLink} href={href(loss.group)}>
                    {show(loss.group)}
                  </Link>{" "}
                  has the largest observed net loss at {formatTally(loss.row)}{" "}
                  across {count(loss.row.qualified)} reconciled hands.
                </li>
              );
            })()}
            {highest &&
              lowest &&
              sortValue(tallyValue(highest.tally), tallyValue(lowest.tally)) !==
                0 && (
                <li>
                  {metrics[highest.tally.metric].title} was{" "}
                  {formatTally(highest.tally)} ({highest.tally.n}/
                  {highest.tally.d}) in{" "}
                  <Link className={reportLink} href={href(highest.group)}>
                    {show(highest.group)}
                  </Link>{" "}
                  and {formatTally(lowest.tally)} ({lowest.tally.n}/
                  {lowest.tally.d}) in{" "}
                  <Link className={reportLink} href={href(lowest.group)}>
                    {show(lowest.group)}
                  </Link>
                  .
                </li>
              )}
            {report.pending_a > 0 && (
              <li>
                {count(report.pending_a)} hands still await evidence. Current
                rates use only available eligible observations.
              </li>
            )}
            {report.count_a < 20 && (
              <li>
                Small sample. Use these counts to identify hands to review.
              </li>
            )}
            {financial.length > 1 && (
              <li>Financial units are reported independently.</li>
            )}
          </ul>
        </ReportPanel>
      )}
      {id === "starting-hands" ? (
        <>
          <p className="text-xs text-muted-foreground">
            · Unobserved · — Unavailable · 0 Observed zero
          </p>
          <StartingMatrix
            selected={isClass(query.cell) ? query.cell : undefined}
            cells={matrix.map((name) => {
              const row = byClass.get(name),
                tally = row ? pick(row) : undefined;
              const value = !row
                ? "·"
                : measure === "hands"
                  ? count(row.hands)
                  : !comparable || !tally || !read(tally, measure)
                    ? "—"
                    : display(tally, measure);
              return {
                name,
                value,
                spoken:
                  name +
                  ", " +
                  (!row ? "unobserved" : value === "—" ? "unavailable" : value),
                sample:
                  row && measure !== "hands" ? count(row.hands) + " hands" : "",
                style: !row
                  ? "bg-muted/20 text-muted-foreground"
                  : value === "—"
                    ? "bg-muted/60"
                    : numeric(row)! < 0
                      ? "bg-destructive/15"
                      : "bg-primary/15",
                href:
                  templateHref(id, query, { cell: name }) + "#class-summary",
              };
            })}
            scrollOnSelect
          />
          {isClass(query.cell) && (
            <section id="class-summary" className="scroll-mt-20">
              <ReportPanel
                title={
                  query.cell +
                  " · " +
                  count(selected?.hands ?? 0) +
                  " observed hands"
                }
                action={
                  selected && (
                    <Link className={reportLink} href={href(selected)}>
                      Supporting hands
                    </Link>
                  )
                }
              >
                <div className="grid gap-2 px-3.5 pb-3 sm:grid-cols-3">
                  {(selected?.metrics ?? [])
                    .filter((row) => row.metric !== "hands")
                    .map((row) => (
                      <p key={row.metric + row.unit} className="text-sm">
                        {metrics[row.metric].title} · {formatTally(row)}
                      </p>
                    ))}
                </div>
              </ReportPanel>
            </section>
          )}
        </>
      ) : (
        groups.length > 0 && (
          <ReportPanel
            title={
              measures[measure] +
              " by " +
              config.groups.map((key) => key.replaceAll("_", " ")).join(" and ")
            }
          >
            {!comparable ? (
              <p className="px-3.5 pb-3 text-sm text-muted-foreground">
                Choose one financial unit in Scope to compare chart values.
              </p>
            ) : (
              <ul className="space-y-1 px-3.5 pb-3">
                {ordered.slice(0, 12).map((group) => {
                  const value = numeric(group);
                  const row = pick(group);
                  return (
                    <li key={group.g1 + "/" + group.g2}>
                      <Link
                        href={href(group)}
                        className="grid grid-cols-[minmax(6rem,1fr)_minmax(3rem,2fr)_7rem] items-center gap-2 rounded p-1 text-xs hover:bg-accent"
                      >
                        <span className="truncate" title={show(group)}>
                          {show(group)}
                        </span>
                        <span
                          className="relative h-2 rounded bg-muted"
                          aria-hidden="true"
                        >
                          <span className="absolute left-1/2 h-2 w-px bg-border" />
                          {value !== null && max > 0 && (
                            <span
                              className={
                                "absolute h-2 rounded " +
                                (value < 0
                                  ? "right-1/2 bg-destructive"
                                  : "left-1/2 bg-primary")
                              }
                              style={{
                                width: (Math.abs(value) / max) * 50 + "%",
                              }}
                            />
                          )}
                        </span>
                        <span className="text-right tabular-nums">
                          {row && value !== null ? display(row, measure) : "—"}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </ReportPanel>
        )
      )}
      {groups.length > 0 && (
        <ReportPanel title="Detailed breakdown">
          <div className="overflow-x-auto">
            <table className={reportTable}>
              <thead>
                <tr>
                  <th>Situation</th>
                  <th>Hands</th>
                  <th>Reconciled net</th>
                  <th>Net BB</th>
                  <th>BB/100</th>
                  {visibleRates.map((key) => (
                    <th className="whitespace-nowrap" key={key}>
                      {metrics[key].title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ordered.map((group) => (
                  <tr key={group.g1 + "/" + group.g2}>
                    <td>
                      <Link href={href(group)} className={reportLink}>
                        {show(group)}
                      </Link>
                    </td>
                    <td>{count(group.hands)}</td>
                    <td>
                      <Amounts
                        rows={group.metrics.filter((r) => r.metric === "net")}
                      />
                    </td>
                    <td>
                      {group.metrics
                        .filter((r) => r.metric === "bb100" && r.qualified > 0)
                        .map((row) => (
                          <p className="whitespace-nowrap" key={row.unit}>
                            {balance(row)}{" "}
                            <span className="text-xs text-muted-foreground">
                              {row.unit.split(":")[1]}
                            </span>
                          </p>
                        ))}
                    </td>
                    <td>
                      <Amounts
                        rows={group.metrics.filter(
                          (r) => r.metric === "bb100" && r.qualified > 0,
                        )}
                      />
                    </td>
                    {visibleRates.map((key) => {
                      const row = group.metrics.find((r) => r.metric === key);
                      return (
                        <td className="whitespace-nowrap" key={key}>
                          {row ? formatTally(row) : "—"}
                          {row?.d && (
                            <p className="text-xs text-muted-foreground">
                              {row.unit === "rate"
                                ? row.n + " / " + row.d + " eligible"
                                : row.qualified + " covered"}
                            </p>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ReportPanel>
      )}
      <section id="report-hands" className="scroll-mt-16">
        <ReportPanel
          title="Supporting hands"
          action={
            <Link
              href={analysisUrl(config, {
                first:
                  typeof query.first === "string" ? query.first : undefined,
                second:
                  typeof query.second === "string" ? query.second : undefined,
              })}
              className={reportLink + " text-xs"}
            >
              Open in Hand Explorer
            </Link>
          }
        >
          <p className="px-3.5 pb-2 text-sm text-muted-foreground">
            {count(report.total)} matching · up to 12 recent hands
          </p>
          <ul className="grid gap-2 px-3.5 pb-3 sm:grid-cols-2 lg:grid-cols-3">
            {report.rows.map((row) => (
              <li key={row.hand_id}>
                <Link
                  className={reportLink}
                  href={
                    "/hand-history/" +
                    row.hand_id +
                    "?revision=" +
                    row.revision_id
                  }
                >
                  {row.native_hand_id ?? row.hand_id.slice(0, 8)}
                </Link>
                <span className="ml-2 text-xs text-muted-foreground">
                  {row.occurred_at?.slice(0, 10) ?? "Date unknown"}
                </span>
              </li>
            ))}
          </ul>
        </ReportPanel>
      </section>
    </>
  );
}
