"use client";
import Link from "next/link";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { tableClass, inputClass } from "@/components/study/shared";
import { AnalysisChart } from "@/components/analysis/chart";
import {
  metrics,
  describe,
  dimensions,
  type Metric,
} from "@/application/poker/analysis/model";
import {
  analysisUrl,
  fraction,
  unitLabel,
} from "@/application/poker/analysis/report";
import { decimal } from "@/application/poker/statistics/format";
import {
  diagnosticDefinition,
  type Rate,
} from "@/domain/poker/diagnostics/definitions";
import {
  correction,
  diagnosticVersion,
  familyDefinition,
  states,
  wilson,
  type Diagnostic,
  type Interval,
  type State,
} from "@/domain/poker/diagnostics/engine";
import {
  breakdowns,
  categories,
  diagnosticUrl,
  encodeDiagnostic,
  validateDiagnostic,
  relatedReport,
  reportWithCondition,
  type DiagnosticConfig,
  type Snapshot,
  type Study,
  type StudyReview,
} from "@/application/poker/diagnostics/model";
import type { CompletedDiagnostics } from "@/application/poker/diagnostics/compute";
import type { DiagnosticsRepository } from "@/data/supabase/diagnostics-repository";
import { SupportingHands } from "./support";
import { StudyActions } from "./study";

const quiet = "text-xs text-muted-foreground",
  link = "text-sm text-primary underline";
const amount = (value: string | null, unit: string) => {
  if (value === null) return "Unavailable";
  const scale = Number(unit.split(":")[1]);
  return decimal(fraction(value), scale, 1n, scale) + " " + unitLabel(unit);
};
function moneyDifference(a: string | null, b: string | null, unit: string) {
  if (a === null || b === null) return "Unavailable";
  const aa = fraction(a),
    bb = fraction(b),
    scale = Number(unit.split(":")[1]);
  return (
    decimal(
      {
        numerator:
          aa.numerator * bb.denominator - bb.numerator * aa.denominator,
        denominator: aa.denominator * bb.denominator,
      },
      scale,
      1n,
      scale,
    ) +
    " " +
    unitLabel(unit)
  );
}
const percent = (n: number | null) =>
  n === null ? "Unavailable" : (100 * n).toFixed(1) + "%";
const points = (n: number | null) =>
  n === null ? "Unavailable" : (100 * n).toFixed(1) + " pp";
const pValue = (n: number | null) =>
  n === null ? "Unavailable" : n.toPrecision(3);
const range = (value: Interval | null, format = percent) =>
  value ? format(value[0]) + " – " + format(value[1]) : "Unavailable";
const summary = (r: Diagnostic) => {
  if (r.observed === null)
    return "No qualified historical opportunities for this metric.";
  const a =
    percent(r.observed) +
    " across " +
    r.a.d.toLocaleString() +
    " eligible historical opportunities";
  if (r.reference === null) return a + ". The reference rate is unavailable.";
  return (
    a +
    ", compared with " +
    percent(r.reference) +
    (r.b
      ? " across " + r.b.d.toLocaleString() + " reference opportunities"
      : " from the user-defined reference") +
    ". The observed difference is " +
    points(r.delta) +
    "."
  );
};
function IntervalBar({
  title,
  interval,
  value,
}: {
  title: string;
  interval: Interval | null;
  value: number | null;
}) {
  const display = range(interval);
  return (
    <div
      className="space-y-1"
      role="img"
      aria-label={title + " " + display + ", estimate " + percent(value)}
    >
      <p className={quiet}>
        {title} · {display}
      </p>
      {interval && value !== null && (
        <div className="relative h-3 rounded bg-muted">
          <span
            className="absolute top-1 h-1 rounded bg-primary"
            style={{
              left: 100 * interval[0] + "%",
              width: 100 * (interval[1] - interval[0]) + "%",
            }}
          />
          <span
            className="absolute top-0 h-3 w-0.5 bg-foreground"
            style={{
              left: "clamp(0px, " + 100 * value + "%, calc(100% - 2px))",
            }}
          />
        </div>
      )}
    </div>
  );
}
function Samples({
  snapshot,
  config,
  differences,
}: {
  snapshot: Snapshot;
  config: DiagnosticConfig;
  differences: CompletedDiagnostics["differences"];
}) {
  return (
    <Card className="min-w-0 space-y-3 p-3">
      <h2 className="text-base font-semibold">Sample composition</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {(["a", "b"] as const).map((side) => {
          const sample = config[side],
            tally = snapshot.samples[side];
          if (!sample) return null;
          return (
            <div className="rounded border border-border p-2" key={side}>
              <p className="text-sm font-semibold">
                {side === "a" ? "Historical" : "Reference"} ·{" "}
                {(tally?.hands ?? 0).toLocaleString()} recorded hands
              </p>
              <p className={quiet}>
                {tally?.selective ?? 0} outside the representative import cohort
                · {tally?.sessions ?? 0} completed sessions
              </p>
              <p className="break-words text-xs">{describe(sample.filter)}</p>
            </div>
          );
        })}
      </div>
      {config.b && (
        <p className={quiet}>
          {snapshot.overlap.toLocaleString()} shared hand revisions. Shared
          hands suppress inference.
        </p>
      )}
      {differences.length > 0 && (
        <details className="min-w-0">
          <summary className="cursor-pointer text-sm text-primary">
            Context breakdown and differences
          </summary>
          <div className="grid gap-2 pt-2 sm:grid-cols-2 lg:grid-cols-3">
            {differences.map((row) => (
              <div
                key={row.dimension}
                className="min-w-0 rounded border border-border p-2"
              >
                <p className="text-xs font-medium">
                  {row.dimension.replaceAll("_", " ")}
                  {config.b
                    ? " · " + percent(row.distance) + " distribution distance"
                    : ""}
                </p>
                <ul className={quiet + " mt-1"}>
                  {[...new Set([...Object.keys(row.a), ...Object.keys(row.b)])]
                    .sort(
                      (a, b) =>
                        (row.a[b] ?? 0) +
                        (row.b[b] ?? 0) -
                        (row.a[a] ?? 0) -
                        (row.b[a] ?? 0),
                    )
                    .slice(0, 8)
                    .map((key) => (
                      <li key={key} className="break-words">
                        {key} · {row.a[key] ?? 0}
                        {config.b ? " / " + (row.b[key] ?? 0) : ""}
                      </li>
                    ))}
                </ul>
                {new Set([...Object.keys(row.a), ...Object.keys(row.b)]).size >
                  8 && (
                  <p className={quiet}>Showing the eight most common values.</p>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
    </Card>
  );
}
function RateDetail({
  result,
  snapshot,
  config,
  study,
  review,
  fingerprint,
}: {
  result: Diagnostic;
  snapshot: Snapshot;
  config: DiagnosticConfig;
  study: Study;
  review?: StudyReview;
  fingerprint: string;
}) {
  const [group, setGroup] = useState(config.breakdown);
  const metric = result.id as Rate;
  const def = diagnosticDefinition(metric);
  const history =
    snapshot.rates.find((r) => r.sample === "a" && r.key === metric)?.value
      .trend ?? [];
  const reference =
    snapshot.rates.find((r) => r.sample === "b" && r.key === metric)?.value
      .trend ?? [];
  const months = [
    ...new Set([...history, ...reference].map((t) => t.month)),
  ].sort();
  const chart = months.map((month) => {
    const a = history.find((x) => x.month === month),
      b = reference.find((x) => x.month === month);
    return {
      label: month,
      a: a?.d ? (100 * (a.n ?? 0)) / a.d : null,
      b: b?.d ? (100 * (b.n ?? 0)) / b.d : null,
    };
  });
  const ciA = result.test?.a ?? result.wilsonA,
    ciB = result.test?.b ?? result.wilsonB;
  return (
    <>
      <Card className="min-w-0 space-y-2 p-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-xl font-semibold">{metrics[metric].title}</h2>
          <span className={quiet}>{states[result.state]}</span>
        </div>
        <p className="text-sm">{summary(result)}</p>
        <p className={quiet}>
          Evidence {def.evidence[0]} · {metrics[metric].description} · Cohen’s h{" "}
          {result.effect?.toFixed(3) ?? "unavailable"} · Relative difference{" "}
          {percent(result.relative)}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <IntervalBar
            title={
              "Historical 95% " +
              (result.test
                ? "session-bootstrap interval"
                : "Wilson reference interval")
            }
            interval={ciA}
            value={result.observed}
          />
          {result.b && (
            <IntervalBar
              title={
                "Reference 95% " +
                (result.test
                  ? "session-bootstrap interval"
                  : "Wilson reference interval")
              }
              interval={ciB}
              value={result.reference}
            />
          )}
        </div>
        {!result.test && (
          <p className={quiet}>
            Wilson intervals describe binomial opportunity precision under an
            independence assumption. Session correlation can widen uncertainty.
          </p>
        )}
        {result.test && (
          <p className={quiet}>
            95% clustered difference interval{" "}
            {range(result.test.difference, points)} · Approximate raw p{" "}
            {pValue(result.test.p)} · Adjusted p {pValue(result.adjusted)} ·{" "}
            {result.test.iterations.toLocaleString()} draws.
          </p>
        )}
        <p className={quiet}>
          Evidence coverage {percent(result.coverageA)}
          {result.b ? " / " + percent(result.coverageB) : ""} ·{" "}
          {result.a.clusterCount}
          {result.b ? " / " + result.b.clusterCount : ""} contributing sessions
          · {result.a.pending + (result.b?.pending ?? 0)} pending hands.
        </p>
        {result.sessionSensitivity && (
          <p className={quiet}>
            Largest session share{" "}
            {percent(result.sessionSensitivity.concentration)} · Direction
            agrees in {result.sessionSensitivity.agreeing} of{" "}
            {result.sessionSensitivity.compared} session contrasts ·
            Leave-one-session-out{" "}
            {result.sessionSensitivity.min === null
              ? "unavailable"
              : points(result.sessionSensitivity.min) +
                " to " +
                points(result.sessionSensitivity.max)}
            .
          </p>
        )}
        {result.limits.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {result.limits.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
        <details>
          <summary className="cursor-pointer text-sm text-primary">
            Structured exclusions
          </summary>
          {(
            [
              ["Historical", result.a],
              ["Reference", result.b],
            ] as const
          ).map(
            ([label, e]) =>
              e && (
                <div key={label} className="pt-2">
                  <p className="text-xs font-semibold">{label}</p>
                  <ul className={quiet}>
                    {Object.entries(e.reasons).map(([reason, count]) => (
                      <li key={reason}>
                        {reason.replaceAll("_", " ")} · {count}
                      </li>
                    ))}
                  </ul>
                  {!Object.keys(e.reasons).length && (
                    <p className={quiet}>
                      No recorded exclusions in this sample.
                    </p>
                  )}
                </div>
              ),
          )}
        </details>
      </Card>
      <Card className="min-w-0 space-y-2 p-3">
        <h3 className="text-sm font-semibold">Historical trend</h3>
        {chart.some((t) => t.a !== null || t.b !== null) ? (
          <AnalysisChart
            points={chart}
            lines
            label="Historical sample (%)"
            secondary={config.b ? "Reference sample (%)" : undefined}
          />
        ) : (
          <p className={quiet}>
            No dated opportunities in the selected periods.
          </p>
        )}
        {months.length > 0 && (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th>UTC month</th>
                  <th>Historical rate and opportunities</th>
                  {config.b && <th>Reference rate and opportunities</th>}
                </tr>
              </thead>
              <tbody>
                {months.map((month) => (
                  <tr key={month}>
                    <th scope="row">{month}</th>
                    {[history, ...(config.b ? [reference] : [])].map(
                      (rows, i) => {
                        const t = rows.find((r) => r.month === month);
                        return (
                          <td key={i}>
                            {t?.d
                              ? percent((t.n ?? 0) / t.d) +
                                " · " +
                                t.d +
                                " opportunities · " +
                                t.hands +
                                "/" +
                                t.recorded +
                                " hands with metric records · Wilson " +
                                range(wilson(t.n ?? 0, t.d))
                              : "Unavailable"}
                          </td>
                        );
                      },
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={quiet}>
          Months use current revisions and this evidence version. Corrections,
          additional coverage or metric upgrades can change prior points.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-40 gap-1 text-xs">
            Report breakdown
            <select
              className={inputClass}
              value={group}
              onChange={(e) => setGroup(e.target.value as typeof group)}
            >
              {breakdowns.map((k) => (
                <option key={k} value={k}>
                  {dimensions[k]}
                </option>
              ))}
            </select>
          </label>
          <Link
            className={link}
            href={analysisUrl(relatedReport(config, metric, group))}
            prefetch={false}
          >
            Open custom breakdown
          </Link>
        </div>
      </Card>
      <SupportingHands
        config={config}
        metric={metric}
        study={study}
        review={review?.id}
        rate
      />
      <StudyActions
        config={config}
        metric={metric}
        study={study}
        review={review}
        fingerprint={fingerprint}
      />
    </>
  );
}
const qualityLinks: Record<
  string,
  { name: string; href?: string; field?: string; value?: string }
> = {
  missing_cards: { name: "Missing hero hole cards", field: "hole" },
  unknown_position: { name: "Unknown hero position", field: "position" },
  uncertain_actions: {
    name: "Uncertain recorded actions",
    field: "street_action",
  },
  unreconciled: { name: "No reconciled hero result", field: "net" },
  unknown_sampling: { name: "Unknown sampling basis", href: "/hand-history" },
  pending_evidence: {
    name: "Pending statistics evidence",
    href: "/statistics",
  },
  unsupported_adjustment: {
    name: "Unsupported all-in adjustment",
    field: "adjustment_status",
    value: "excluded",
  },
  missing_duration: {
    name: "Completed cash sessions missing valid duration",
    href: "/sessions",
  },
  duplicate_imports: { name: "Duplicate import records", href: "/import-data" },
  conflicting_imports: {
    name: "Conflicting import records",
    href: "/import-data",
  },
  incomplete_hands: {
    name: "Incomplete active cash hands",
    href: "/hand-history?status=partial",
  },
  superseded_evidence: {
    name: "Prior revisions with inactive evidence",
    href: "/hand-history",
  },
};
function Quality({
  snapshot,
  config,
}: {
  snapshot: Snapshot;
  config: DiagnosticConfig;
}) {
  return (
    <Card className="space-y-2 p-3">
      <h2 className="text-base font-semibold">Data quality observations</h2>
      <div className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th>Observation</th>
              <th>Historical</th>
              {config.b && <th>Reference</th>}
              <th>Review</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(qualityLinks).map(([id, q]) => {
              const library = snapshot.library_quality?.[id];
              const href =
                q.href ??
                reportWithCondition(
                  config,
                  q.field!,
                  q.value ? "eq" : "unknown",
                  q.value ? [q.value] : [],
                );
              return (
                <tr key={id}>
                  <th scope="row">{q.name}</th>
                  <td>
                    {library !== undefined
                      ? library + " in library"
                      : (snapshot.quality.a?.[id] ?? 0)}
                  </td>
                  {config.b && (
                    <td>
                      {library !== undefined
                        ? "Library-wide"
                        : (snapshot.quality.b?.[id] ?? 0)}
                    </td>
                  )}
                  <td>
                    <Link className={link} href={href}>
                      Inspect
                    </Link>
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
type Finances = Awaited<ReturnType<DiagnosticsRepository["finances"]>>;
function Finance({
  snapshot,
  config,
  finances,
}: {
  snapshot: Snapshot;
  config: DiagnosticConfig;
  finances: Finances;
}) {
  const rows = snapshot.financial;
  const pieces = [
    ["actual", "Actual ledger net"],
    ["adjusted", "Adjusted ledger net"],
    ["adjustment", "Covered adjustment"],
    ["showdown", "Showdown net"],
    ["nonshowdown", "Non-showdown net"],
  ] as const;
  const hasVariance = config.category === "variance";
  const offered: Metric[] = hasVariance
    ? ["net", "adjusted", "covered_adjustment"]
    : ["net", "showdown_net", "nonshowdown_net"];
  return (
    <Card className="min-w-0 space-y-3 p-3">
      <h2 className="text-base font-semibold">
        {hasVariance ? "All-in variance" : "Reconciled hand results"}
      </h2>
      <p className={quiet}>
        Historical cash outcomes and coverage by currency and scale. The all-in
        adjustment covers supported runout variance.
      </p>
      {rows.map((row) => (
        <section
          key={row.sample + row.unit}
          className="space-y-1 rounded border border-border p-2"
        >
          <h3 className="text-sm font-semibold">
            {row.sample === "a" ? "Historical" : "Reference"} ·{" "}
            {unitLabel(row.unit)} · scale {row.unit.split(":")[1]}
          </h3>
          <p className={quiet}>
            {row.reconciled} of {row.hands} hands reconciled · {row.covered} of{" "}
            {row.eligible} eligible adjustments covered · {row.excluded}{" "}
            excluded · {row.pending} pending or failed · {row.exact} exact ·{" "}
            {row.simulated} simulated
          </p>
          <dl className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {pieces.map(([k, label]) => (
              <div key={k}>
                <dt className={quiet}>{label}</dt>
                <dd className="text-sm font-medium">
                  {amount(row[k], row.unit)}
                </dd>
              </div>
            ))}
          </dl>
          {row.sample === "a" &&
            rows.some((b) => b.sample === "b" && b.unit === row.unit) && (
              <p className={quiet}>
                Historical minus reference actual net ·{" "}
                {moneyDifference(
                  row.actual,
                  rows.find((b) => b.sample === "b" && b.unit === row.unit)!
                    .actual,
                  row.unit,
                )}
              </p>
            )}
        </section>
      ))}
      {!rows.length && (
        <p className={quiet}>No cash hands match these samples.</p>
      )}
      <div className="flex flex-wrap gap-3">
        {offered.map((metric) => (
          <Link
            key={metric}
            className={link}
            href={diagnosticUrl(config, metric)}
          >
            {metrics[metric].title} evidence
          </Link>
        ))}
      </div>
      {finances && (
        <section className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-semibold">
            Completed live session accounting
          </h3>
          <p className={quiet}>
            Session dates, session ID, venue, source and currency scope the
            independent cash-out ledger. Hand filters such as position do not
            restrict it.
          </p>
          {(
            [
              ["Historical", finances.observed],
              ["Reference", finances.reference],
            ] as const
          ).map(
            ([label, side]) =>
              side && (
                <div key={label}>
                  <p className="text-sm">{label}</p>
                  {side.groups.map(
                    (row) =>
                      row.unit && (
                        <p className={quiet} key={row.unit}>
                          {amount(row.net, row.unit)} session net ·{" "}
                          {amount(row.expenses, row.unit)} recorded expenses ·{" "}
                          {row.qualified} complete accounts ({row.sessions}{" "}
                          sessions)
                          {side.unit === row.unit &&
                          side.risk?.monthly_variability
                            ? " · Monthly net variability " +
                              amount(side.risk.monthly_variability, row.unit)
                            : ""}
                        </p>
                      ),
                  )}
                  {!side.groups.length && (
                    <p className={quiet}>
                      No completed session accounts in this scope.
                    </p>
                  )}
                </div>
              ),
          )}
          {finances.observed?.groups.map((row) => {
            const other = finances.reference?.groups.find(
              (r) => r.unit === row.unit,
            );
            return row.unit && other ? (
              <p className={quiet} key={row.unit}>
                Historical minus reference recorded expenses ·{" "}
                {moneyDifference(row.expenses, other.expenses, row.unit)}
              </p>
            ) : null;
          })}
          <Link className={link} href="/reports/profitability?tab=sessions">
            Open session profitability
          </Link>
        </section>
      )}
    </Card>
  );
}
export function DiagnosticResults({
  snapshot,
  computed,
  config,
  study,
  selected,
  review,
  fingerprint,
  finances,
}: {
  snapshot: Snapshot;
  computed: CompletedDiagnostics;
  config: DiagnosticConfig;
  study: Study;
  selected?: Metric;
  review?: StudyReview;
  fingerprint: string;
  finances: Finances;
}) {
  const [filter, setFilter] = useState<State | "all">("all");
  const [sort, setSort] = useState("support");
  const result = selected
    ? computed.results.find((r) => r.id === selected)
    : undefined;
  const tests = computed.results.find((r) => r.family)?.family ?? 0;
  const status = Object.entries(states) as [State, string][];
  const reviewByMetric = new Map(
    study.reviews
      .filter((r) => {
        try {
          return (
            encodeDiagnostic(validateDiagnostic(r.configuration)) ===
            encodeDiagnostic(config)
          );
        } catch {
          return false;
        }
      })
      .map((r) => [r.metric, r]),
  );
  const rows = computed.results
    .filter(
      (r) =>
        (filter === "all" || r.state === filter) &&
        (!config.manual || r.id === config.manual.metric),
    )
    .sort((a, b) => {
      const recent = (r: Diagnostic) =>
        reviewByMetric.get(r.id as Metric)?.updated_at ?? "";
      return sort === "difference"
        ? Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0)
        : sort === "volume"
          ? b.a.d - a.a.d
          : sort === "recency"
            ? recent(b).localeCompare(recent(a))
            : sort === "status"
              ? (
                  reviewByMetric.get(a.id as Metric)?.status ?? "open"
                ).localeCompare(
                  reviewByMetric.get(b.id as Metric)?.status ?? "open",
                )
              : Number(Boolean(b.test)) - Number(Boolean(a.test)) ||
                b.a.d - a.a.d;
    });
  return (
    <div className="min-w-0 space-y-3" aria-label="Diagnostic results">
      <Samples
        config={config}
        snapshot={snapshot}
        differences={computed.differences}
      />
      <p className={quiet}>
        {categories[config.category]} · {computed.results.length} rate
        definitions evaluated · {tests} eligible statistical comparisons ·{" "}
        {correction} correction. {familyDefinition}. This is an exploratory
        review. Calculated{" "}
        {snapshot.generated_at.slice(0, 16).replace("T", " ")} UTC ·{" "}
        {diagnosticVersion}.
      </p>
      {result ? (
        <RateDetail
          key={result.id}
          result={result}
          config={config}
          snapshot={snapshot}
          study={study}
          review={review}
          fingerprint={fingerprint}
        />
      ) : ["financial", "variance", "quality"].includes(config.category) ? (
        <>
          {config.category === "quality" ? (
            <Quality config={config} snapshot={snapshot} />
          ) : (
            <Finance config={config} snapshot={snapshot} finances={finances} />
          )}
          <SupportingHands
            config={config}
            metric={
              selected ?? (config.category === "quality" ? "hands" : "net")
            }
            study={study}
            review={review?.id}
          />
          <StudyActions
            config={config}
            metric={
              selected ?? (config.category === "quality" ? "hands" : "net")
            }
            study={study}
            review={review}
            fingerprint={fingerprint}
          />
        </>
      ) : (
        <Card className="min-w-0 space-y-3 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-xs">
              Evidence status
              <select
                className={inputClass}
                value={filter}
                onChange={(e) => setFilter(e.target.value as typeof filter)}
              >
                <option value="all">All evidence states</option>
                {status.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs">
              Sort observations
              <select
                className={inputClass}
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="support">Evidence support</option>
                <option value="difference">Absolute difference</option>
                <option value="volume">Historical opportunities</option>
                <option value="recency">Most recently reviewed</option>
                <option value="status">Review status</option>
              </select>
            </label>
          </div>
          {rows.map((r) => (
            <article
              key={r.id}
              className="space-y-1 rounded border border-border p-2"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-1">
                <Link
                  className={link + " font-semibold"}
                  prefetch={false}
                  href={diagnosticUrl(
                    config,
                    r.id as Metric,
                    reviewByMetric.get(r.id as Metric)?.id,
                  )}
                >
                  {metrics[r.id as Metric].title}
                </Link>
                <span className={quiet}>{states[r.state]}</span>
              </div>
              <p className="text-sm">{summary(r)}</p>
              {r.limits.length > 0 && <p className={quiet}>{r.limits[0]}</p>}
              <p className={quiet}>
                {r.a.d} historical opportunities
                {r.b ? " · " + r.b.d + " reference opportunities" : ""}
                {r.adjusted === null
                  ? ""
                  : " · Adjusted p " + pValue(r.adjusted)}
              </p>
            </article>
          ))}
          {!rows.length && (
            <p className={quiet}>No observations match this status.</p>
          )}
        </Card>
      )}
    </div>
  );
}
