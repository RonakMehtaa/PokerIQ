import { decimal } from "@/application/poker/statistics/format";
import { totalVariation } from "@/domain/poker/diagnostics/engine";
import Link from "next/link";
import { diagnosticStudy } from "@/application/poker/diagnostics/http";
import { statistics } from "@/application/poker/statistics/http";
import { diagnostics } from "@/application/poker/diagnostics/compute";
import { defaultDiagnostic } from "@/application/poker/diagnostics/model";
import { analyticalUrl } from "@/application/poker/analytics/scope";
import {
  comparisonPresets,
  comparisonScope,
  positionMixComparison,
} from "@/application/poker/analytics/session";
import {
  defaultConfig,
  metrics,
  type Config,
  type Metric,
} from "@/application/poker/analysis/model";
import {
  analysisUrl,
  comparisonDifference,
  formatTally,
  fraction,
  groupLabel,
  tallyValue,
  type Report,
} from "@/application/poker/analysis/report";
import type { Query } from "@/application/poker/statistics/study";
import { AnalyticalHeader, ScopeControls, tableStyles } from "./scope";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { inputClass, Select } from "@/components/study/shared";

export const sessionRateMetrics = [
  "vpip",
  "pfr",
  "rfi",
  "cold_call",
  "three_bet",
  "fold_to_three_bet",
  "blind_defense_response",
  "cbet_flop",
  "afq",
  "wtsd",
  "wsd",
  "wwsf",
] as const satisfies readonly Metric[];
export const sessionFinancialMetrics = [
  "net",
  "bb100",
  "showdown_net",
  "nonshowdown_net",
  "covered_adjustment",
  "adjusted",
] as const satisfies readonly Metric[];

export async function HistoryComparison({ query }: { query: Query }) {
  const [stats, study] = await Promise.all([statistics(), diagnosticStudy()]);
  const options = await stats.analyticalOptions();
  const scope = comparisonScope(query, options.sessions);
  const view: Record<string, string | undefined> = {
    preset: scope.preset,
    a: scope.selectedA.join(","),
    b: scope.selectedB.join(","),
    ...Object.fromEntries(
      ["aFrom", "aTo", "bFrom", "bTo"].map((key) => [
        key,
        typeof query[key] === "string" ? query[key] : undefined,
      ]),
    ),
  };
  let rateReport: Report | null = null;
  let assessment: ReturnType<typeof diagnostics> | undefined,
    config: Config | undefined;
  if (scope.a && scope.b) {
    config = {
      ...defaultConfig,
      name: "Historical session comparison",
      sample: scope.a,
      compare: scope.b,
      template: "situation",
      contexts: true,
      groups: ["position"],
      metrics: ["hands", ...sessionRateMetrics],
    };
    rateReport = await study.analysis
      .report(
        {
          ...config,
          metrics: [...config.metrics, ...sessionFinancialMetrics],
        },
        0,
        1,
      )
      .catch(() => null);
    if (
      rateReport &&
      scope.shared.mode !== "tournament" &&
      rateReport.count_a >= 100 &&
      rateReport.count_b >= 100 &&
      rateReport.count_a + rateReport.count_b <= 6000 &&
      !scope.shared.batch &&
      !scope.shared.small &&
      !scope.shared.big &&
      !scope.shared.unit
    ) {
      const spec = { ...defaultDiagnostic(), a: scope.a, b: scope.b };
      assessment = await study.repository
        .snapshot(spec)
        .then((snapshot) =>
          snapshot.samples.a?.hands === rateReport?.count_a &&
          snapshot.samples.b?.hands === rateReport?.count_b
            ? diagnostics(snapshot, spec)
            : undefined,
        )
        .catch(() => undefined);
    }
  }
  const ratesA = rateReport?.summaries.a ?? [],
    ratesB = rateReport?.summaries.b ?? [];
  const value = (metric: Metric, side: "a" | "b") => {
    const tally = (side === "a" ? ratesA : ratesB).find(
      (row) => row.metric === metric && row.unit === "rate",
    );
    const ratio = tally && tallyValue(tally);
    return ratio && Number(ratio.numerator) / Number(ratio.denominator);
  };
  const aVpip = value("vpip", "a"),
    bVpip = value("vpip", "b"),
    aPfr = value("pfr", "a"),
    bPfr = value("pfr", "b");
  const relationship =
    aVpip != null &&
    bVpip != null &&
    aPfr != null &&
    bPfr != null &&
    Math.abs(aVpip - bVpip) >= 5
      ? `VPIP was ${aVpip > bVpip ? "higher" : "lower"} in A. PFR ${Math.abs(aPfr - bPfr) < 5 ? "moved by less than five percentage points" : "also moved materially"}, so review entries and raises together before interpreting the change.`
      : null;
  const coldCallByPosition = rateReport?.groups
    .filter((group) => group.sample === "a")
    .flatMap((group) => {
      const other = rateReport.groups.find(
        (row) => row.sample === "b" && row.g1 === group.g1,
      );
      const tally = group.metrics.find((row) => row.metric === "cold_call");
      const reference = other?.metrics.find(
        (row) => row.metric === "cold_call",
      );
      const first = tally && tallyValue(tally),
        second = reference && tallyValue(reference);
      if (
        !first ||
        !second ||
        Number(tally?.d) < 20 ||
        Number(reference?.d) < 20
      )
        return [];
      return [
        {
          position: groupLabel(group.g1),
          difference:
            Number(first.numerator) / Number(first.denominator) -
            Number(second.numerator) / Number(second.denominator),
        },
      ];
    })
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))[0];
  const positionMix =
    !rateReport?.overlap && rateReport?.groups
      ? positionMixComparison(rateReport.groups)
      : null;
  const matched =
    assessment?.results.filter(
      (item) =>
        item.test &&
        item.adjusted !== null &&
        item.adjusted <= 0.05 &&
        !item.limits.length,
    ) ?? [];
  const distributions = rateReport?.contexts ?? [];
  const context = [...new Set(distributions.map((row) => row.dim))].filter(
    (dim) => {
      const distribution = (side: "a" | "b") =>
        Object.fromEntries(
          distributions
            .filter((row) => row.sample === side && row.dim === dim)
            .map((row) => [row.label ?? "Unknown", row.count]),
        );
      return (
        (totalVariation(distribution("a"), distribution("b")) ?? 0) >= 0.25
      );
    },
  );
  const withSupportedAdjustments = (rows: typeof ratesA) =>
    rows.filter(
      (row) =>
        row.metric !== "adjusted" ||
        rows.some(
          (covered) =>
            covered.metric === "covered_adjustment" &&
            covered.unit === row.unit &&
            covered.qualified > 0,
        ),
    );
  const financeA = withSupportedAdjustments(
      ratesA.filter((row) => row.unit !== "rate" && row.unit !== "hands"),
    ),
    financeB = withSupportedAdjustments(
      ratesB.filter((row) => row.unit !== "rate" && row.unit !== "hands"),
    );
  const financialRows = [
    ...new Set(
      [...financeA, ...financeB].map((row) => row.metric + "|" + row.unit),
    ),
  ];
  const units = [
    ...new Set(
      [...financeA, ...financeB]
        .filter((row) => row.metric === "net")
        .map((row) => row.unit)
        .filter(Boolean),
    ),
  ];
  return (
    <div className="mx-auto max-w-[1450px] min-w-0 space-y-4">
      <AnalyticalHeader
        title="Historical comparison"
        description="Compare completed sessions or periods using qualified decisions and reconciled hand results."
        action={
          <Link
            className={buttonVariants("outline", "min-h-9")}
            href={analyticalUrl("/sessions", query)}
          >
            Session history
          </Link>
        }
      />
      <ScopeControls
        path="/sessions/compare"
        query={scope.shared}
        options={options}
        units={units}
        view={view}
        hideSessions
        hideDates
      />
      <form
        action="/sessions/compare"
        className="space-y-3 rounded-lg border border-border bg-card p-3"
      >
        <input type="hidden" name="scope" value="1" />
        {Object.entries(scope.shared).map(([key, value]) => (
          <input type="hidden" key={key} name={key} value={value} />
        ))}
        <Select
          label="Comparison preset"
          name="preset"
          value={scope.preset}
          options={Object.entries(comparisonPresets)}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {(["a", "b"] as const).map((side) => (
            <fieldset className="min-w-0 space-y-2" key={side}>
              <legend className="text-sm font-semibold">
                Sample {side.toUpperCase()}
              </legend>
              <label className="grid gap-1 text-xs">
                Sessions for sample {side.toUpperCase()}
                <select
                  multiple
                  name={side}
                  defaultValue={
                    side === "a" ? scope.selectedA : scope.selectedB
                  }
                  className={inputClass + " min-h-16 py-1"}
                >
                  {options.sessions
                    .filter((s) => s.ended_at || s.namespace !== "live-logger")
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {(s.started_at ?? s.first_recorded)?.slice(0, 10) ??
                          "Undated"}{" "}
                        · {s.label ?? "Unnamed session"}
                      </option>
                    ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {["From", "To"].map((bound) => (
                  <label key={bound} className="grid min-w-0 gap-1 text-xs">
                    {bound} {side.toUpperCase()} (UTC)
                    <input
                      type="date"
                      name={side + bound}
                      defaultValue={view[side + bound]}
                      className={inputClass}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          For custom comparisons, select up to ten sessions per sample or enter
          dates. Session selection takes precedence.
        </p>
        <button className={buttonVariants("default", "min-h-9")}>
          Compare samples
        </button>
      </form>
      {!scope.a || !scope.b ? (
        <p className="text-sm text-muted-foreground">
          Choose two completed sessions or use a date-range preset.
        </p>
      ) : !rateReport ? (
        <Card className="p-4" role="alert">
          The comparison could not load. Select a shorter date range or fewer
          sessions.
        </Card>
      ) : (
        <>
          <Card className="space-y-2 p-4">
            <h2 className="font-semibold">What changed</h2>
            <p className="text-sm">
              A · {scope.labels[0]} · {rateReport.count_a} observed hands
              <br />B · {scope.labels[1]} · {rateReport.count_b} observed hands
            </p>
            {rateReport.overlap > 0 && (
              <p
                role="status"
                className="text-sm text-amber-600 dark:text-amber-300"
              >
                {rateReport.overlap}{" "}
                {rateReport.overlap === 1 ? "hand overlaps" : "hands overlap"}.
                These samples are not independent.
              </p>
            )}
            {relationship && <p className="text-sm">{relationship}</p>}
            {positionMix &&
              Math.abs(positionMix.raw) >= 5 &&
              Math.abs(positionMix.matched) < 2.5 && (
                <p className="text-sm">
                  The VPIP gap narrowed from{" "}
                  {Math.abs(positionMix.raw).toFixed(1)} pp to{" "}
                  {Math.abs(positionMix.matched).toFixed(1)} pp using A&apos;s
                  position mix for both samples. Table, stakes and strategy may
                  still differ.
                </p>
              )}
            {coldCallByPosition &&
              Math.abs(coldCallByPosition.difference) >= 5 && (
                <p className="text-sm">
                  The largest observed positional difference in cold-calling was
                  at {coldCallByPosition.position} (
                  {coldCallByPosition.difference.toFixed(1)} pp). That row has
                  at least 20 eligible decisions per sample.
                </p>
              )}
            {matched.length > 0 && context.length === 0 ? (
              <p className="text-sm">
                The session-level comparison supports differences in{" "}
                {matched
                  .map((row) => metrics[row.id as Metric]?.title ?? row.id)
                  .join(", ")}{" "}
                for these samples.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Descriptive comparison. Available evidence does not establish a
                persistent change.
              </p>
            )}
            {context.length > 0 && (
              <p className="text-sm">
                The samples have materially different {context.join(", ")}{" "}
                mixes. Review matched situations before interpreting the
                aggregate.
              </p>
            )}
            {(rateReport.pending_a > 0 || rateReport.pending_b > 0) && (
              <p className="text-xs text-muted-foreground">
                Calculations incomplete on {rateReport.pending_a} hands in A and{" "}
                {rateReport.pending_b} in B.
              </p>
            )}
          </Card>
          <div className="overflow-auto rounded-lg border bg-card">
            <table className={tableStyles}>
              <caption className="p-3 text-left font-semibold">
                Weighted evidence and results
              </caption>
              <thead>
                <tr>
                  {["Metric", "Sample A", "Sample B", "A − B"].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ...sessionRateMetrics.map((metric) => metric + "|rate"),
                  ...financialRows,
                ].map((key) => {
                  const [metric, unit] = key.split("|") as [Metric, string];
                  const a = (unit === "rate" ? ratesA : financeA).find(
                    (x) => x.metric === metric && x.unit === unit,
                  );
                  const b = (unit === "rate" ? ratesB : financeB).find(
                    (x) => x.metric === metric && x.unit === unit,
                  );
                  return (
                    <tr key={key}>
                      <th>
                        {metrics[metric].title}
                        {unit.startsWith("bb100:") && (
                          <span className="ml-1 text-xs text-muted-foreground">
                            {unit.split(":")[1]}
                          </span>
                        )}
                      </th>
                      {[a, b].map((row, i) => (
                        <td key={i}>
                          {row ? formatTally(row) : "—"}
                          {row && (
                            <p className="text-xs text-muted-foreground">
                              {unit === "rate"
                                ? `${row.n ?? "—"} / ${row.d ?? "—"} eligible`
                                : `${row.qualified} covered`}
                            </p>
                          )}
                        </td>
                      ))}
                      <td>
                        {a && b && !rateReport.overlap
                          ? comparisonDifference(a, b)
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
                {units
                  .filter((unit) => !unit.startsWith("chips:"))
                  .map((unit) => {
                    const a = financeA.find(
                      (row) =>
                        row.metric === "bb100" && row.unit === "bb100:" + unit,
                    );
                    const b = financeB.find(
                      (row) =>
                        row.metric === "bb100" && row.unit === "bb100:" + unit,
                    );
                    const av = a?.n == null ? null : fraction(a.n);
                    const bv = b?.n == null ? null : fraction(b.n);
                    const diff =
                      av && bv && !rateReport.overlap
                        ? {
                            numerator:
                              av.numerator * bv.denominator -
                              bv.numerator * av.denominator,
                            denominator: av.denominator * bv.denominator,
                          }
                        : null;
                    return (
                      <tr key={"bb:" + unit}>
                        <th>Net BB · {unit.split(":")[0]}</th>
                        <td>{av ? decimal(av) + " BB" : "—"}</td>
                        <td>{bv ? decimal(bv) + " BB" : "—"}</td>
                        <td>{diff ? decimal(diff) + " BB" : "—"}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          {config && (
            <details className="rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer">
                Evidence and definitions
              </summary>
              <p className="my-2">
                Rates sum positive decisions and eligible opportunities before
                division. Overlapping samples have no displayed difference.
                Currencies and tournament chip units remain separate.
              </p>
              <Link
                className="text-primary underline"
                href={analysisUrl(config)}
              >
                Open matching hands and position breakdown
              </Link>
            </details>
          )}
        </>
      )}
      <Link
        className="text-sm text-primary underline"
        href="/sessions/compare?view=ledger"
      >
        Financial ledger comparisons
      </Link>
    </div>
  );
}
