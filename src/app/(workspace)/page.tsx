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
import { DataReadiness } from "@/components/analytics/readiness";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { replayUrl } from "@/application/poker/replay/queue";

export const metadata = { title: "Overview" };
const count = (n: number) => n.toLocaleString("en-US");
const pct = (n: string | null, d: string | null) =>
  d && d !== "0" ? rate(n, d) : "—";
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
  const measure =
    query.measurement === "bb" &&
    scope.params.mode !== "tournament" &&
    !scope.params.unit?.startsWith("chips:")
      ? "bb"
      : "money";
  const period =
    query.period === "month" || query.period === "week" ? query.period : "day";
  const repo = await statistics();
  const [report, options] = await Promise.all([
    repo
      .analyticalOverview({ ...scope.filters, period }, measure)
      .catch(() => null),
    repo.analyticalOptions(),
  ]);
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
      view={{ measurement: measure, period }}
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
    analyticalUrl(path, query, extra);
  const frequency = [
    ["VPIP", "vpip", totals.vpip_n, totals.vpip_d],
    ["Preflop raise", "pfr", totals.pfr_n, totals.pfr_d],
    ["Three-bet", "three_bet", totals.three_bet_n, totals.three_bet_d],
    ["Went to showdown", "wtsd", totals.wtsd_n, totals.wtsd_d],
    ["Won at showdown", "wsd", totals.wsd_n, totals.wsd_d],
  ] as const;
  const cards = [
    {
      label: "Hands observed",
      value: count(totals.observed),
      detail: `${count(totals.complete)} complete · ${count(totals.partial)} partial or selective`,
    },
    {
      label: "Net winnings",
      value: financial.net === null ? "—" : money(financial.net, unit),
      detail: `${count(financial.reconciled)} reconciled · ${unitText(unit)}`,
      color: financialColor(financial.net),
    },
    {
      label: "BB/100",
      value: financial.bb_count
        ? bb100(report.bb_stakes, String(financial.bb_count))
        : "—",
      detail: `${count(financial.bb_count)} cash hands with known blinds`,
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
          tab: key === "wtsd" || key === "wsd" ? "showdown" : "overall",
        }) + "#statistics-drill",
    })),
  ];
  const noHands = totals.observed === 0;
  const isFiltered = Object.keys(scope.params).length > 0;
  const onboarding =
    noHands && !isFiltered && !options.sessions.length
      ? (await requireIdentity()).id
      : null;
  const chart = (params: Record<string, string | undefined>) =>
    url("/", { measurement: measure, period, ...params });
  const positions = [...report.positions].sort(
    (a, b) =>
      positionsInOrder.findIndex((p) => p === a.pos) -
      positionsInOrder.findIndex((p) => p === b.pos),
  );

  return (
    <div className="mx-auto min-w-0 max-w-[1560px] space-y-3.5">
      {header}
      {controls}
      {onboarding && <GettingStarted owner={onboarding} />}
      {noHands ? (
        <Card className="space-y-3 p-6">
          <h2 className="text-lg font-semibold">
            {isFiltered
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
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 min-[1400px]:grid-cols-8">
            {cards.map((card) => (
              <Card className="min-w-0 space-y-1 p-3" key={card.label}>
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
                  className={`text-xl font-semibold tracking-tight tabular-nums ${"color" in card ? (card.color ?? "") : ""}`}
                >
                  {card.value}
                </p>
                <p className="text-xs leading-4 text-muted-foreground">
                  {card.detail}
                </p>
              </Card>
            ))}
          </div>
          <div className="grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <Card className="min-w-0 space-y-2.5 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold">Cumulative recorded result</h2>
                  <p className="text-xs text-muted-foreground">
                    {unitText(unit)} · reconciled hands
                  </p>
                </div>
                <div className="flex gap-1 text-xs">
                  {(
                    [
                      ["money", "Money / chips"],
                      ["bb", "Big blinds"],
                    ] as const
                  ).map(([value, label]) =>
                    unit?.startsWith("chips:") && value === "bb" ? null : (
                      <Link
                        key={value}
                        aria-current={measure === value ? "true" : undefined}
                        className={`rounded border border-border px-2 py-1.5 ${measure === value ? "bg-primary/10 text-primary" : ""}`}
                        href={chart({ measurement: value })}
                      >
                        {label}
                      </Link>
                    ),
                  )}
                </div>
              </div>
              {unit && (
                <PerformanceChart
                  points={report.series}
                  unit={unit}
                  measure={measure}
                  adjusted={
                    report.source_ordered
                      ? financial.adjusted
                      : financial.dated_adjusted
                  }
                  sourceOrdered={report.source_ordered}
                  split
                />
              )}
              {report.series.length > 0 && (
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {(["day", "week", "month"] as const).map((p) => (
                    <Link
                      key={p}
                      href={chart({ period: p })}
                      aria-current={p === period ? "true" : undefined}
                      className={
                        p === period
                          ? "font-semibold text-primary"
                          : "hover:text-foreground"
                      }
                    >
                      {p === "day"
                        ? "Daily"
                        : p === "week"
                          ? "Weekly"
                          : "Monthly"}
                    </Link>
                  ))}
                  {financial.adjusted > 0 && (
                    <span>
                      {financial.adjusted} covered all-ins · remaining hands use
                      actual results
                    </span>
                  )}
                </div>
              )}
              {report.source_ordered && (
                <p className="text-xs text-muted-foreground">
                  Sequence follows the original file. UTC dates are unavailable.
                </p>
              )}
              {!report.source_ordered && financial.undated_net > 0 && (
                <p className="text-xs text-muted-foreground">
                  {financial.undated_net} reconciled undated hands are included
                  in totals and omitted from the timeline.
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
                  href={url("/statistics", { tab: "position" })}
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
                        <th>Net BB</th>
                        <th>BB/100</th>
                        <th>VPIP</th>
                        <th>PFR</th>
                        <th>3-bet</th>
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
                                href={url("/statistics", {
                                  tab: "position",
                                  position: row.pos,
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
                            <td>{row.bb_count ? decimal(net) : "—"}</td>
                            <td>
                              {row.bb_count
                                ? decimal(
                                    fraction(
                                      net.numerator * 100n,
                                      net.denominator * BigInt(row.bb_count),
                                    ),
                                  )
                                : "—"}
                            </td>
                            <td>{pct(row.vpip_n, row.vpip_d)}</td>
                            <td>{pct(row.pfr_n, row.pfr_d)}</td>
                            <td>{pct(row.three_bet_n, row.three_bet_d)}</td>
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
          </div>
          <DataReadiness
            totals={totals}
            financial={financial}
            issues={report.issues}
            batch={scope.params.batch}
          />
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
        </>
      )}
    </div>
  );
}
