import Link from "next/link";
import { statistics } from "@/application/poker/statistics/http";
import { analysis } from "@/application/poker/analysis/http";
import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import { scopedSample } from "@/application/poker/analysis/scoped-sample";
import {
  defaultConfig,
  metrics,
  type Config,
} from "@/application/poker/analysis/model";
import {
  analysisUrl,
  formatTally,
  groupLabel,
} from "@/application/poker/analysis/report";
import {
  bb100,
  money,
  rate,
  unitText,
} from "@/application/poker/finance/report";
import type { Query } from "@/application/poker/statistics/study";
import { ScopeControls, tableStyles } from "./scope";
import { PerformanceChart } from "./performance-chart";
import { Card } from "@/components/ui/card";
import { ContinueEvidence } from "@/components/analytics/readiness";
import { sessionRateMetrics } from "./history-comparison";

export async function SessionAssessment({
  id,
  query,
}: {
  id: string;
  query: Query;
}) {
  const path = "/sessions/" + id;
  const { params, filters } = analyticalScope({
    ...query,
    sessions: undefined,
    sessionScope: undefined,
    session: id,
  });
  const [stats, reports] = await Promise.all([statistics(), analysis()]);
  const config: Config = {
    ...defaultConfig,
    name: "Session analysis",
    template: "situation",
    sample: scopedSample(params),
    groups: ["pot"],
    metrics: [
      "hands",
      "net",
      "adjusted",
      "covered_adjustment",
      ...sessionRateMetrics.filter(
        (key) =>
          ![
            "cold_call",
            "fold_to_three_bet",
            "blind_defense_response",
          ].includes(key),
      ),
    ],
  };
  const [report, breakdown, options] = await Promise.all([
    stats.analyticalOverview(filters, "money").catch(() => null),
    reports.report(config, 0, 6).catch(() => null),
    stats.analyticalOptions(),
  ]);
  const shown = report?.financial,
    unit = report?.unit ?? null;
  const tallies = breakdown?.summaries.a ?? [];
  const adjusted = shown?.adjusted
    ? tallies.find((t) => t.metric === "adjusted" && t.unit === unit)
    : undefined;
  const pots =
    breakdown?.groups.flatMap((g) => {
      const tally = g.metrics.find(
        (m) => m.metric === "net" && m.unit === unit,
      );
      return tally && tally.n !== null ? [{ label: g.g1, tally }] : [];
    }) ?? [];
  const winner = pots
    .filter((row) => BigInt(row.tally.n!) > 0n)
    .sort((a, b) => (BigInt(a.tally.n!) > BigInt(b.tally.n!) ? -1 : 1))[0];
  const loss = pots
    .filter((row) => BigInt(row.tally.n!) < 0n)
    .sort((a, b) => (BigInt(a.tally.n!) < BigInt(b.tally.n!) ? -1 : 1))[0];
  return (
    <section className="space-y-4" aria-label="Session analysis">
      <ScopeControls
        path={path}
        query={params}
        options={options}
        units={report?.units ?? []}
        hideSessions
        observed={report?.totals.observed}
      />
      {!report || !shown ? (
        <Card className="p-4 text-sm" role="alert">
          Session analysis is unavailable for this scope.
        </Card>
      ) : (
        <>
          <Card className="space-y-2 p-4">
            <h2 className="font-semibold">Session analysis</h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <dt className="text-sm text-muted-foreground">
                  Observed hands
                </dt>
                <dd className="text-xl font-semibold">
                  {report.totals.observed}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">
                  Reconciled net · {unitText(unit)}
                </dt>
                <dd className="text-xl font-semibold">
                  {money(shown.net, unit)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Win rate</dt>
                <dd className="text-xl font-semibold">
                  {shown.bb_count
                    ? bb100(report.bb_stakes, String(shown.bb_count))
                    : "Unavailable"}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">
                  Evidence ready
                </dt>
                <dd className="text-xl font-semibold">
                  {report.totals.core_ready} core ·{" "}
                  {report.totals.advanced_ready} advanced
                </dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              {shown.reconciled} reconciled · {shown.adjusted} with supported
              all-in adjustments · {report.totals.pending} pending ·{" "}
              {report.totals.failed} failed
            </p>
            {(winner || loss) && (
              <p className="text-sm">
                {winner &&
                  `${groupLabel(winner.label)} contributed the largest positive pot-type total (${formatTally(winner.tally)}). `}
                {loss &&
                  `${groupLabel(loss.label)} contributed the largest pot-type loss (${formatTally(loss.tally)}).`}
              </p>
            )}
            {report.losses.length > 0 && (
              <p className="text-sm">
                The largest observed hand loss was{" "}
                {money(report.losses[0].net, unit)}. Review the recorded action
                before interpreting the result.
              </p>
            )}
            {report.totals.observed < 100 && report.totals.observed > 0 && (
              <p className="text-xs text-muted-foreground">
                Small session sample. These observations describe the session.
              </p>
            )}
            {report.totals.pending > 0 && (
              <ContinueEvidence batch={params.batch} />
            )}
          </Card>
          <Card className="space-y-2 p-4">
            <h2 className="font-semibold">
              Cumulative results by recorded time
            </h2>
            {unit && (
              <PerformanceChart
                key={unit}
                points={report.series}
                unit={unit}
                measure="money"
                adjusted={report.plotted_adjusted}
                splits={{
                  showdown: report.plotted_showdown,
                  nonshowdown: report.plotted_nonshowdown,
                  unclassified: report.plotted_unclassified,
                }}
              />
            )}
            <p className="text-xs text-muted-foreground">
              {adjusted && <>All-in adjusted {formatTally(adjusted)} · </>}
              Showdown {money(shown.showdown, unit)} · Non-showdown{" "}
              {money(shown.nonshowdown, unit)} ·{" "}
              {shown.reconciled - report.plotted} reconciled hands without
              usable ordering
            </p>
          </Card>
          <div className="grid gap-3 lg:grid-cols-2">
            {[
              {
                name: "Position profitability",
                rows: report.positions.map((p) => [
                  p.pos,
                  p.hands,
                  money(p.net, unit),
                ]),
              },
              {
                name: "Pot-type contributions",
                rows: pots.map((p) => [
                  groupLabel(p.label),
                  p.tally.qualified,
                  formatTally(p.tally),
                ]),
              },
            ].map((table) => (
              <div
                className="overflow-auto rounded-lg border bg-card"
                key={table.name}
              >
                <table className={tableStyles}>
                  <caption className="p-3 text-left font-semibold">
                    {table.name}
                  </caption>
                  <thead>
                    <tr>
                      <th>Situation</th>
                      <th>Hands</th>
                      <th>Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map(([label, hands, total]) => (
                      <tr key={label}>
                        <td>{label}</td>
                        <td>{hands}</td>
                        <td>{total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!table.rows.length && (
                  <p className="p-3 text-sm text-muted-foreground">
                    Results unavailable for this scope.
                  </p>
                )}
              </div>
            ))}
          </div>
          <details className="rounded-lg border p-3 text-sm">
            <summary className="cursor-pointer font-semibold">
              Preflop and postflop evidence
            </summary>
            {tallies.length ? (
              <table className={tableStyles}>
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th>Rate</th>
                    <th>Eligible evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {tallies
                    .filter((t) => t.unit === "rate")
                    .map((t) => (
                      <tr key={t.metric}>
                        <td>{metrics[t.metric].title}</td>
                        <td>{rate(t.n, t.d)}</td>
                        <td>
                          {t.n ?? "—"} / {t.d ?? "—"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : (
              <p>Advanced evidence is not available for this scope.</p>
            )}
            <Link
              className="mt-2 inline-block text-primary underline"
              href={analysisUrl(config)}
            >
              Open supporting hands
            </Link>
          </details>
        </>
      )}
      <div className="flex flex-wrap gap-3 text-sm text-primary underline">
        <Link href={analyticalUrl("/statistics", params)}>
          Study this session in My Statistics
        </Link>
        <Link href={analyticalUrl("/reports/variance", params)}>
          All-in variance evidence
        </Link>
      </div>
    </section>
  );
}
