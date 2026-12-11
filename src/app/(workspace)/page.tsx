import { requireIdentity } from "@/application/auth/session";
import { GettingStarted } from "@/components/workspace/getting-started";
import { variance, varianceUrl } from "@/application/poker/math/http";
import { VarianceChart } from "@/components/math/variance";
import Link from "next/link";
import type { Metadata } from "next";
import { financeData } from "@/application/poker/finance/http";
import {
  financeUrl,
  periodParam,
  localDay,
} from "@/application/poker/finance/filters";
import {
  average,
  bb100,
  hourly,
  hours,
  labelBasis,
  money,
  plot,
  rate,
  unitText,
} from "@/application/poker/finance/report";
import type { Query } from "@/application/poker/statistics/study";
import { financeDrillDates } from "@/application/poker/finance/links";
import { StudyStatus } from "@/components/study/shared";
import {
  Calendar,
  ChartOptions,
  FinanceFilters,
  FinanceNav,
  SessionHistoryTable,
  Summary,
} from "@/components/finance/shared";
import { ProfitChart } from "@/components/finance/chart";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Overview" };
export default async function Overview({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const period = periodParam(query.period);
  const measure = query.measurement === "bb" ? "bb" : "money";
  const style = query.style === "period" ? "period" : "cumulative";
  const [result, varianceData] = await Promise.all([
    financeData(query, "venue", period, measure),
    query.variance === "1"
      ? variance(query).then((v) => v.repo.report(v.filter, v.group))
      : null,
  ]);
  const { sessions, hands, options, state, zone } = result;
  const month =
    typeof query.month === "string" &&
    /^20\d{2}-(?:0[1-9]|1[0-2])$/.test(query.month)
      ? query.month
      : localDay(new Date(), zone).slice(0, 7);

  const basis =
    query.basis === "hand" ||
    measure === "bb" ||
    (query.basis !== "session" &&
      sessions.totals.net === null &&
      Number(hands.totals.recorded) > 0)
      ? "hand"
      : "session";
  const unit = basis === "session" ? sessions.unit : hands.unit;
  const values = basis === "session" ? sessions.series : hands.series;
  const points = plot(values, unit, measure).map((point) => ({
    ...point,
    href: point.ref
      ? basis === "session"
        ? financeUrl("/sessions/" + point.ref, query)
        : "/hand-history/" + point.ref
      : financeUrl(
          basis === "session" ? "/sessions" : "/reports/profitability/hands",
          query,
          {
            ...financeDrillDates(point.day, period, state.scope),
            reconciled: basis === "hand" ? "true" : undefined,
            unit: unit ?? undefined,
          },
        ),
  }));
  const status = {
    recorded: hands.totals.recorded ?? "0",
    known: "0",
    partial: "0",
    unknown: "0",
    core_pending: hands.progress.pending,
    core_failed: hands.progress.failed,
    advanced_pending: hands.progress.class_pending,
    advanced_failed: hands.progress.class_failed,
  };
  const t = sessions.totals,
    h = hands.totals;
  const entries = [
    {
      label: "Net profit / loss",
      value: money(basis === "session" ? t.net : h.net, unit),
      basis: labelBasis(basis),
    },
    {
      label: "Total sessions",
      value: String(sessions.status.sessions),
      basis: `${sessions.status.completed} completed · ${sessions.status.active} active`,
    },
    {
      label: "Recorded hands",
      value: h.recorded ?? "0",
      basis: `${h.eligible ?? "0"} evidence-qualified · ${unitText(hands.unit)}`,
    },
    {
      label: "Playing time",
      value: hours(t.sec),
      basis: "Completed sessions with observed duration",
    },
    {
      label: "Hourly profit",
      value: hourly(t.timed_net, t.timed_sec, sessions.unit),
      basis: "Finalized session net ÷ eligible hours",
    },
    {
      label: "Cash BB/100",
      value: bb100(hands.bbStakes, h.bb_count),
      basis: "Reconciled cash hand ledger",
    },
  ];
  if (query.cards === "extended")
    entries.push(
      {
        label: "Average session result",
        value: average(t.net, t.qualified, sessions.unit),
        basis: "Finalized session ledger",
      },
      {
        label: "Winning sessions",
        value: rate(t.wins, t.qualified),
        basis: "Sessions with a known net result",
      },
      {
        label: "Largest winning session",
        value: money(t.largest_win, sessions.unit),
        basis: "Finalized session ledger",
      },
      {
        label: "Largest losing session",
        value: money(t.largest_loss, sessions.unit),
        basis: "Finalized session ledger",
      },
      {
        label: "Known expenses",
        value: money(t.expenses, sessions.unit),
        basis: "Recorded session adjustments",
      },
      {
        label: "Known rewards",
        value: money(t.rewards, sessions.unit),
        basis: "Recorded session adjustments",
      },
    );
  const hasActivity = sessions.status.sessions > 0 || Number(h.recorded) > 0;
  const onboarding =
    hasActivity || options.sessions.length
      ? null
      : (await requireIdentity()).id;
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your recorded sessions and reconciled hand results.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            className={buttonVariants("outline", "min-h-10")}
            href="/import-data"
          >
            Import hands
          </Link>
          <Link
            className={buttonVariants("default", "min-h-10")}
            href="/live-poker"
          >
            Open Live Poker
          </Link>
        </div>
      </header>
      {onboarding && <GettingStarted owner={onboarding} />}
      <FinanceNav path="/" query={query} />
      <div className="flex flex-col gap-3">
        <div className="order-2 md:order-1">
          <FinanceFilters
            path="/"
            query={query}
            range={state.range}
            dateTitle={state.dateTitle}
            zone={zone}
            venues={[...new Set([...sessions.venues, ...hands.venues])]}
            units={[...new Set([...sessions.units, ...hands.units])]}
            sessions={options.sessions.map((s) => [
              s.id,
              s.label ?? "Unnamed session",
            ])}
          >
            <ChartOptions
              period={period}
              style={style}
              basis={basis}
              measure={measure}
            />
            <label className="grid gap-1 text-xs font-medium">
              Summary layout
              <select
                name="cards"
                defaultValue={
                  query.cards === "extended" ? "extended" : "compact"
                }
                className="min-h-10 rounded border border-border bg-background px-2 text-sm"
              >
                <option value="compact">Compact</option>
                <option value="extended">Extended</option>
              </select>
            </label>
          </FinanceFilters>
        </div>
        <div className="order-1 md:order-2">
          <Summary entries={entries} />
        </div>
      </div>
      {!hasActivity && (
        <Card className="space-y-2 p-4">
          <h2 className="font-semibold">
            No recorded activity matches these filters
          </h2>
          <p className="text-sm text-muted-foreground">
            Import completed hand histories or record a live session to start
            building your reports.
          </p>
        </Card>
      )}
      <StudyStatus status={status} />
      <div className="flex min-w-0 flex-col gap-4">
        <div className="order-2 md:order-1">
          <ProfitChart
            points={points}
            basis={labelBasis(basis, measure)}
            unit={measure === "bb" ? "Cash big blinds" : unitText(unit)}
            style={style}
          />
        </div>
        <section className="order-1 space-y-2 md:order-2">
          <div className="flex justify-between gap-2">
            <h2 className="font-semibold">Recent sessions</h2>
            <Link
              href={financeUrl("/sessions", query, { unit: undefined })}
              className="text-sm text-primary underline"
            >
              Session history
            </Link>
          </div>
          <SessionHistoryTable
            rows={sessions.history.slice(0, 6)}
            query={query}
            compact
          />
        </section>
      </div>
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-2">
        <Calendar report={sessions} month={month} path="/" query={query} />
        <Card className="space-y-2 p-3">
          <h2 className="font-semibold">Hand result coverage</h2>
          <p className="text-sm">
            {h.reconciled} of {h.sample_count} sampled hands reconciled ·{" "}
            {unitText(hands.unit)}
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm">
            <dt>Showdown</dt>
            <dd>{money(h.showdown, hands.unit)}</dd>
            <dt>Non-showdown</dt>
            <dd>{money(h.non_showdown, hands.unit)}</dd>
            <dt>Unclassified showdown status</dt>
            <dd>{money(h.unclassified, hands.unit)}</dd>
            <dt>Reported partial results</dt>
            <dd>{money(h.reported_net, hands.unit)}</dd>
          </dl>
          <p className="text-xs text-muted-foreground">
            Reported partial results stay separate from reconciled hand results
            and session profit.
          </p>
          <div className="flex flex-wrap gap-3 text-sm">
            <Link
              className="text-primary underline"
              href={financeUrl("/reports/profitability", query, {
                unit: undefined,
              })}
            >
              Profitability breakdowns
            </Link>
            <Link
              className="text-primary underline"
              href={financeUrl("/reports/positions", query, {
                unit: undefined,
              })}
            >
              Positions
            </Link>
            <Link
              className="text-primary underline"
              href={financeUrl("/reports/starting-hands", query, {
                unit: undefined,
              })}
            >
              Starting hands
            </Link>
          </div>
        </Card>
      </div>
      <Card className="space-y-3 p-3">
        {varianceData ? (
          <VarianceChart report={varianceData} query={query} linkPath="/" />
        ) : (
          <Link
            className="text-sm text-primary underline"
            href={varianceUrl(query, { variance: "1" }, "/")}
          >
            Show all-in adjusted profitability
          </Link>
        )}
        <Link
          className="block text-sm text-primary underline"
          href={varianceUrl(query, { variance: undefined })}
        >
          Open all-in variance report
        </Link>
      </Card>
    </div>
  );
}
