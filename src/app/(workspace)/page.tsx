import Link from "next/link";
import { redirect } from "next/navigation";
import { requireIdentity } from "@/application/auth/session";
import { GettingStarted } from "@/components/workspace/getting-started";
import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import { statistics } from "@/application/poker/statistics/http";
import { addFraction, fraction } from "@/domain/poker/statistics/model";
import { decimal } from "@/application/poker/statistics/format";
import {
  bb100,
  money,
  rate,
  unitText,
} from "@/application/poker/finance/report";
import {
  positionsInOrder,
  type Query,
} from "@/application/poker/statistics/study";
import {
  AnalyticalHeader,
  ScopeControls,
  financialColor,
  tableStyles,
} from "@/components/analytics/scope";
import { PerformanceChart } from "@/components/analytics/performance-chart";
import {
  ContinueEvidence,
  DataReadiness,
} from "@/components/analytics/readiness";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { replayUrl } from "@/application/poker/replay/queue";

export const metadata = { title: "Overview" };
const count = (n: number) => n.toLocaleString("en-US");
const handCount = (n: number) => `${count(n)} ${n === 1 ? "hand" : "hands"}`;
const pct = (n: string | null, d: string | null) =>
  d && d !== "0" ? rate(n, d) : "—";
function signedMoney(value: string | null, unit: string | null) {
  return (value && BigInt(value) > 0n ? "+" : "") + money(value, unit);
}
function signedDecimal(value: ReturnType<typeof fraction>) {
  return (value.numerator > 0n ? "+" : "") + decimal(value);
}
const panelLink =
  "text-xs font-medium text-primary underline-offset-4 hover:underline";

export default async function Overview({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  if (query.variance === "1")
    redirect(analyticalUrl("/reports/variance", query));
  if (query.basis === "session")
    redirect(
      analyticalUrl("/reports/profitability", query, { basis: "session" }),
    );
  const scope = analyticalScope(query);
  const requestedMeasure =
    query.measurement === "bb" &&
    scope.params.mode !== "tournament" &&
    !scope.params.unit?.startsWith("chips:")
      ? "bb"
      : "money";
  const preferImportedCash = !(
    scope.params.mode ||
    scope.params.source ||
    scope.params.batch ||
    scope.params.session ||
    scope.params.sessions ||
    scope.params.sessionScope ||
    scope.params.unit ||
    scope.params.currency
  );
  const repo = await statistics();
  const filters = preferImportedCash
    ? { ...scope.filters, overviewDefault: "true" }
    : scope.filters;
  const [report, options] = await Promise.all([
    repo
      .analyticalOverview(filters, requestedMeasure)
      .then((result) =>
        requestedMeasure === "bb" && result.unit?.startsWith("chips:")
          ? repo.analyticalOverview(filters, "money")
          : result,
      )
      .catch(() => null),
    repo.analyticalOptions(),
  ]);
  const measure = report?.unit?.startsWith("chips:")
    ? "money"
    : requestedMeasure;
  const header = (
    <AnalyticalHeader
      title="Overview"
      description="Your recorded sessions and reconciled hand results."
      action={
        <Link
          href="/import-data"
          className={buttonVariants("outline", "min-h-9")}
        >
          Import hands
        </Link>
      }
    />
  );
  const controls = (
    <ScopeControls
      path="/"
      query={query}
      options={options}
      units={report?.units ?? []}
      observed={report?.totals.observed}
      defaultLabel={report?.default_cash ? "Imported cash games" : undefined}
      view={measure === "bb" ? { measurement: "bb" } : undefined}
    />
  );
  if (!report)
    return (
      <div className="mx-auto min-w-0 max-w-[1560px] space-y-3.5">
        {header}
        {controls}
        <Card className="space-y-2 p-6" role="status">
          <h2 className="text-lg font-semibold">
            Overview results unavailable
          </h2>
          <p className="max-w-xl text-sm text-muted-foreground">
            Reload to try again, or use Edit filters to select a shorter date
            range or a single import.
          </p>
        </Card>
      </div>
    );
  const { totals, financial, unit } = report;
  const url = (path: string, extra: Record<string, string | undefined> = {}) =>
    analyticalUrl(path, query, {
      ...(report.default_cash &&
      (path === "/statistics" || path === "/hand-history")
        ? { mode: "cash", source: "import" }
        : {}),
      ...extra,
    });
  const frequency = [
    ["VPIP", "vpip", totals.vpip_n, totals.vpip_d],
    ["Preflop raise", "pfr", totals.pfr_n, totals.pfr_d],
    ["Three-bet", "three_bet", totals.three_bet_n, totals.three_bet_d],
  ] as const;
  const cards = [
    {
      label: "Net winnings",
      value: financial.net === null ? "—" : signedMoney(financial.net, unit),
      detail: `${count(financial.reconciled)} of ${count(financial.observed)} reconciled · ${unitText(unit)}`,
      color: financialColor(financial.net),
    },
    {
      label: "Hands played",
      value: count(totals.observed),
      detail: `${count(totals.complete)} complete · ${count(totals.partial)} partial or selective`,
    },
    {
      label: "BB/100",
      value: financial.bb_count
        ? bb100(report.bb_stakes, String(financial.bb_count))
        : "—",
      detail: `${handCount(financial.bb_count)} with reconciled net and known blinds`,
    },
    ...frequency.map(([label, key, n, d]) => ({
      label,
      value: pct(n, d),
      detail:
        d && d !== "0"
          ? `${n ?? "0"} / ${d} opportunities`
          : totals.pending
            ? "Calculation pending or no eligible opportunities"
            : "No eligible opportunities",
      href:
        url("/statistics", {
          metric: key,
          tab: "overall",
        }) + "#statistics-drill",
    })),
  ];
  const noHands = totals.observed === 0;
  const isFiltered = Object.keys(scope.params).length > 0;
  const onboarding =
    noHands &&
    !report.excluded_incomplete &&
    !isFiltered &&
    !options.sessions.length
      ? (await requireIdentity()).id
      : null;
  const recovery = report.recovery_batch ?? options.batches[0]?.id;
  const recoveryHref = recovery
    ? `/import-data?batch=${recovery}`
    : "/import-data";
  const chartTotal = report.series.at(-1)?.actual;
  const positions = [...report.positions].sort(
    (a, b) =>
      positionsInOrder.findIndex((p) => p === a.pos) -
      positionsInOrder.findIndex((p) => p === b.pos),
  );

  return (
    <div className="mx-auto min-w-0 max-w-[1560px] space-y-3.5">
      {header}
      {controls}
      {report.excluded_incomplete > 0 && (
        <p className="text-xs text-muted-foreground">
          Excluded from analysis · {handCount(report.excluded_incomplete)} with
          incomplete import records.{" "}
          <Link href={recoveryHref} className={panelLink}>
            Import details
          </Link>
        </p>
      )}
      {onboarding && <GettingStarted owner={onboarding} />}
      {noHands ? (
        <Card className="space-y-3 p-6">
          <h2 className="text-lg font-semibold">
            {report.excluded_incomplete
              ? "No complete imported hands match this scope"
              : isFiltered
                ? "No hands match this scope"
                : "Start with your hand history"}
          </h2>
          <p className="max-w-xl text-sm text-muted-foreground">
            {isFiltered
              ? "Reset filters or choose a wider date range. All dates includes undated hands."
              : "Import completed hands to see your results, playing frequencies, and supporting decisions here."}
          </p>
          <div className="flex gap-3">
            <Link
              href={isFiltered ? "/" : "/import-data"}
              className={buttonVariants("default")}
            >
              {isFiltered ? "Reset filters" : "Import hand histories"}
            </Link>
            <Link href="/demo" className={buttonVariants("outline")}>
              View sample dashboard
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <section
            aria-label="Performance summary"
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
          >
            {cards.map((card) => (
              <Card
                className={`min-w-0 space-y-1 p-3 ${card.label === "Net winnings" ? "border-primary/30" : ""}`}
                key={card.label}
              >
                <p className="text-xs font-medium text-muted-foreground">
                  {"href" in card ? (
                    <Link
                      href={card.href!}
                      className="hover:text-primary hover:underline"
                    >
                      {card.label}
                    </Link>
                  ) : (
                    card.label
                  )}
                </p>
                <p
                  className={`${card.label === "Net winnings" ? "text-2xl" : "text-xl"} font-semibold tracking-tight tabular-nums ${"color" in card ? (card.color ?? "") : ""}`}
                >
                  {card.value}
                </p>
                <p className="text-xs leading-4 text-muted-foreground">
                  {card.detail}
                </p>
              </Card>
            ))}
          </section>
          <Card className="min-w-0 space-y-2.5 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-semibold">Cumulative winnings over time</h2>
                <p className="text-xs text-muted-foreground">
                  {report.plotted
                    ? `${count(report.plotted)} of ${count(financial.reconciled)} reconciled hands plotted · ${measure === "bb" ? "Big blinds" : unitText(unit)}`
                    : unitText(unit)}
                </p>
              </div>
              {financial.reconciled > 0 && (
                <div className="flex gap-1 text-xs">
                  {(
                    [
                      ["money", "Money / chips"],
                      ["bb", "Big blinds"],
                    ] as const
                  ).map(([value, label]) =>
                    value === "bb" && !financial.bb_count ? null : (
                      <Link
                        key={value}
                        aria-current={measure === value ? "true" : undefined}
                        className={`rounded border border-border px-2 py-1.5 ${measure === value ? "bg-primary/10 text-primary" : ""}`}
                        href={url("/", { measurement: value })}
                      >
                        {label}
                      </Link>
                    ),
                  )}
                </div>
              )}
            </div>
            {unit && report.plotted > 0 ? (
              <>
                <PerformanceChart
                  points={report.series}
                  unit={unit}
                  measure={measure}
                  adjusted={report.plotted_adjusted}
                  splits={{
                    showdown: report.plotted_showdown,
                    nonshowdown: report.plotted_nonshowdown,
                    unclassified: report.plotted_unclassified,
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  The chart uses saved hand-history clock times. Other verified
                  times are shown in UTC.{" "}
                  {report.plotted < financial.reconciled
                    ? "Hands without a usable timestamp or a known big blind for this view still count in the totals above."
                    : "The graph includes every reconciled result in this view."}
                  {report.plotted_adjusted > 0 &&
                    ` The adjustment covers ${count(report.plotted_adjusted)} historical all-ins. Other hands use actual results.`}
                </p>
                {measure === "money" &&
                  chartTotal !== undefined &&
                  report.plotted < financial.reconciled && (
                    <p className="text-xs text-muted-foreground">
                      Plotted net {signedMoney(chartTotal, unit)} · all
                      reconciled net {signedMoney(financial.net, unit)}
                    </p>
                  )}
              </>
            ) : (
              <div className="space-y-2 rounded-md border border-dashed border-border p-5">
                <h3 className="text-sm font-medium">
                  {financial.reconciled > 0
                    ? "No results with a usable time in this view"
                    : financial.core_pending > 0
                      ? "Winnings calculations are pending"
                      : "No reconciled winnings yet"}
                </h3>
                <p className="max-w-2xl text-sm text-muted-foreground">
                  {financial.reconciled > 0
                    ? "The summary still includes reconciled results without a usable time. Money / chips also supports timestamped hands with an unknown big blind."
                    : financial.core_pending > 0
                      ? `Calculation is pending on ${handCount(financial.core_pending)}. Keep this page open while work finishes.`
                      : financial.unreconciled > 0
                        ? `Settlement could not be reconciled for ${count(financial.unreconciled)} of ${count(financial.observed)} hands in this scope. PokerIQ needs a confirmed record of wagers, returns and pot awards to plot winnings.`
                        : financial.core_failed > 0
                          ? `${handCount(financial.core_failed)} could not finish calculation. Review the import and recheck calculations.`
                          : "This scope has no exact financial result to plot. Review the recorded hands and import details."}
                </p>
                {financial.core_pending > 0 && (
                  <ContinueEvidence batch={scope.params.batch} />
                )}
                <Link className={panelLink} href={recoveryHref}>
                  Review affected import
                </Link>
              </div>
            )}
            {financial.reconciled > 0 &&
              financial.reconciled < financial.observed && (
                <p className="text-xs text-muted-foreground">
                  Winnings exclude{" "}
                  {handCount(financial.observed - financial.reconciled)}
                  {" without an exact result. "}
                  <Link className={panelLink} href={recoveryHref}>
                    Review affected import
                  </Link>
                </p>
              )}
          </Card>
          <Card className="min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 p-3.5">
              <div>
                <h2 className="font-semibold">Result by position</h2>
                <p className="text-xs text-muted-foreground">
                  {scope.params.capacity
                    ? scope.params.capacity + "-max"
                    : "All table sizes"}{" "}
                  · {unitText(unit)}
                </p>
              </div>
              <Link
                className={panelLink}
                href={url("/statistics", {
                  tab: "position",
                  unit: unit ?? undefined,
                })}
              >
                Position report
              </Link>
            </div>
            {positions.length ? (
              <div className="overflow-x-auto">
                <table className={tableStyles + " [&_td]:px-2 [&_th]:px-2"}>
                  <thead>
                    <tr>
                      <th>Position</th>
                      <th>Hands</th>
                      <th>Net winnings</th>
                      <th>Net BB</th>
                      <th>BB/100</th>
                    </tr>
                  </thead>
                  <tbody>
                    {positions.map((row) => {
                      const net = row.bb_stakes.reduce(
                        (total, s) =>
                          addFraction(
                            total,
                            fraction(BigInt(s.net), BigInt(s.blind)),
                          ),
                        fraction(0n, 1n),
                      );
                      return (
                        <tr key={row.pos}>
                          <td>
                            <Link
                              className={panelLink}
                              href={url("/hand-history", {
                                position: row.pos,
                                unit: unit ?? undefined,
                              })}
                            >
                              {row.pos === "BTN_SB"
                                ? "BTN/SB (HU)"
                                : row.pos === "unknown"
                                  ? "Unknown"
                                  : row.pos}
                            </Link>
                          </td>
                          <td>{count(row.hands)}</td>
                          <td className={financialColor(row.net)}>
                            {signedMoney(row.net, unit)}
                            <span className="ml-2 text-xs text-muted-foreground">
                              {row.reconciled} settled
                            </span>
                          </td>
                          <td className={financialColor(String(net.numerator))}>
                            {row.bb_count ? signedDecimal(net) : "—"}
                          </td>
                          <td>
                            {row.bb_count
                              ? signedDecimal(
                                  fraction(
                                    net.numerator * 100n,
                                    net.denominator * BigInt(row.bb_count),
                                  ),
                                )
                              : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-4 pb-4 text-sm text-muted-foreground">
                No positional results for this unit.
              </p>
            )}
          </Card>
          <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Card className="min-w-0 overflow-hidden">
              <div className="flex items-center justify-between gap-2 p-3.5">
                <h2 className="font-semibold">Recent imported sessions</h2>
                <Link href={url("/sessions")} className={panelLink}>
                  All sessions
                </Link>
              </div>
              {report.sessions.length ? (
                <div className="overflow-x-auto">
                  <table className={tableStyles}>
                    <thead>
                      <tr>
                        <th>Session</th>
                        <th>Hands</th>
                        <th>Hand net</th>
                        <th>VPIP</th>
                        <th>PFR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.sessions.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <Link
                              className={panelLink}
                              href={url("/sessions/" + s.id)}
                            >
                              {s.label ?? "Imported session"}
                            </Link>
                          </td>
                          <td>{s.hands}</td>
                          <td className={financialColor(s.net)}>
                            {money(s.net, unit)}
                          </td>
                          <td>{pct(s.vpip_n, s.vpip_d)}</td>
                          <td>{pct(s.pfr_n, s.pfr_d)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="px-3.5 pb-3.5 text-sm text-muted-foreground">
                  No imported sessions in this scope. You can group dated hands
                  from Import Data.
                </p>
              )}
            </Card>
            <Card className="space-y-2.5 p-3.5">
              <h2 className="font-semibold">Largest recorded results</h2>
              {(
                [
                  ["Largest wins", report.wins],
                  ["Largest losses", report.losses],
                ] as const
              ).map(([label, rows]) => (
                <div key={label} className="flex flex-wrap gap-2 text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  {rows.length ? (
                    rows.map((row, i) => (
                      <Link
                        key={row.hand_id}
                        aria-label={label + " · hand " + (i + 1)}
                        className={`underline ${financialColor(row.net)}`}
                        href={replayUrl(scope.params, {
                          hand: row.hand_id,
                          origin: "overview",
                          scope: "1",
                        })}
                      >
                        {money(row.net, unit)}
                      </Link>
                    ))
                  ) : (
                    <span>—</span>
                  )}
                </div>
              ))}
            </Card>
          </div>
          <DataReadiness
            totals={totals}
            financial={financial}
            issues={report.issues}
            batch={scope.params.batch}
            showContinuation={
              financial.reconciled > 0 || !financial.core_pending
            }
          />
        </>
      )}
    </div>
  );
}
