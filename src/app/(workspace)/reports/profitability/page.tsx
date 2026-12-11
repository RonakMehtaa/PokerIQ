import { varianceUrl } from "@/application/poker/math/http";
import Link from "next/link";
import { financeData } from "@/application/poker/finance/http";
import {
  financeUrl,
  handGroups,
  periodParam,
  sessionGroups,
} from "@/application/poker/finance/filters";
import {
  bb100,
  labelBasis,
  money,
  moneyRatio,
  plot,
  rate,
  unitText,
} from "@/application/poker/finance/report";
import { financeDrillDates } from "@/application/poker/finance/links";
import type { Query } from "@/application/poker/statistics/study";
import { coverageLabel } from "@/application/poker/statistics/format";
import { Select, StudyStatus, tableClass } from "@/components/study/shared";
import {
  ChartOptions,
  FinanceFilters,
  FinanceNav,
  SessionGroupTable,
  Summary,
} from "@/components/finance/shared";
import { ProfitChart } from "@/components/finance/chart";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Profitability" };
const path = "/reports/profitability";
export default async function Profitability({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const measure = query.measurement === "bb" ? "bb" : "money";
  const basis = query.basis === "hand" || measure === "bb" ? "hand" : "session";
  const style = query.style === "period" ? "period" : "cumulative";
  const groups = basis === "session" ? sessionGroups : handGroups;
  const group =
    typeof query.group === "string" && Object.hasOwn(groups, query.group)
      ? query.group
      : basis === "session"
        ? "venue"
        : "source";
  const period = periodParam(query.period);
  const { sessions, hands, state, zone, options } = await financeData(
    query,
    group,
    period,
    measure,
  );
  const report = basis === "session" ? sessions : hands;
  const points = plot(report.series, report.unit, measure).map((point) => ({
    ...point,
    href: point.ref
      ? basis === "session"
        ? financeUrl("/sessions/" + point.ref, query)
        : "/hand-history/" + point.ref
      : financeUrl(basis === "session" ? "/sessions" : path + "/hands", query, {
          ...financeDrillDates(point.day, period, state.scope),
          reconciled: basis === "hand" ? "true" : undefined,
          unit: report.unit ?? undefined,
        }),
  }));
  const exp = (kind: string) =>
    financeUrl("/api/finance", query, {
      export: kind,
      basis,
      group,
      unit: report.unit ?? undefined,
    });
  const h = hands.totals;
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header>
        <h1 className="text-3xl font-semibold">Profitability</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Historical results by accounting basis and financial unit.
        </p>
      </header>
      <Link
        href={varianceUrl(query)}
        className="inline-flex min-h-11 items-center text-sm text-primary underline"
      >
        All-in variance
      </Link>
      <FinanceNav path={path} query={query} />
      <FinanceFilters
        path={path}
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
        <Select
          name="group"
          label="Group by"
          value={group}
          options={Object.entries(groups)}
        />
      </FinanceFilters>
      {basis === "hand" && (
        <>
          <p className="text-sm text-muted-foreground">
            {query.sample === "descriptive"
              ? "Recorded sample includes eligible selective and reconstructed hands."
              : "Representative import sample."}{" "}
            Hand-derived results describe recorded play. Online account rewards
            and balance changes require their own records.
          </p>
          <StudyStatus
            status={{
              recorded: h.recorded ?? "0",
              known: "0",
              partial: "0",
              unknown: "0",
              core_pending: hands.progress.pending,
              core_failed: hands.progress.failed,
              advanced_pending: hands.progress.class_pending,
              advanced_failed: hands.progress.class_failed,
            }}
          />
        </>
      )}
      <ProfitChart
        points={points}
        basis={labelBasis(basis, measure)}
        style={style}
        unit={measure === "bb" ? "Cash big blinds" : unitText(report.unit)}
      />
      <div className="flex flex-wrap gap-4 text-sm">
        <a className="text-primary underline" href={exp("groups")}>
          Export grouped results
        </a>
        <a className="text-primary underline" href={exp("summary")}>
          Export financial summary
        </a>
        {basis === "hand" && (
          <>
            <a className="text-primary underline" href={exp("hands")}>
              Export hand results
            </a>
            <Link
              href={financeUrl(path + "/hands", query, {
                unit: report.unit ?? undefined,
              })}
              className="text-primary underline"
            >
              Browse filtered hands
            </Link>
          </>
        )}
        <Link
          href={financeUrl("/reports/positions", query, { unit: undefined })}
          className="text-primary underline"
        >
          Positions
        </Link>
        <Link
          href={financeUrl("/reports/starting-hands", query, {
            unit: undefined,
          })}
          className="text-primary underline"
        >
          Starting hands
        </Link>
      </div>
      {basis === "session" ? (
        <>
          <SessionGroupTable rows={sessions.groups} unit={sessions.unit} />
          <section className="space-y-2">
            <h2 className="font-semibold">Historical drawdown</h2>
            <p className="text-xs text-muted-foreground">
              Finalized session net in settlement order. Drawdown starts from a
              zero baseline. Monthly variability requires at least three
              observed months.
            </p>
            <Summary
              entries={[
                {
                  label: "Highest cumulative result",
                  value: money(sessions.risk?.high ?? null, sessions.unit),
                  basis: unitText(sessions.unit),
                },
                {
                  label: "Current drawdown",
                  value: money(
                    sessions.risk?.current_drawdown ?? null,
                    sessions.unit,
                  ),
                  basis: unitText(sessions.unit),
                },
                {
                  label: "Maximum drawdown",
                  value: money(
                    sessions.risk?.max_drawdown ?? null,
                    sessions.unit,
                  ),
                  basis: unitText(sessions.unit),
                },
                {
                  label: "Largest session loss",
                  value: money(
                    sessions.risk?.largest_loss ?? null,
                    sessions.unit,
                  ),
                  basis: unitText(sessions.unit),
                },
                {
                  label: "Longest losing streak",
                  value:
                    sessions.risk?.longest_losing ??
                    (sessions.risk ? "0" : "Unavailable"),
                  basis: "Consecutive finalized sessions",
                },
                {
                  label: "Monthly variability",
                  value: sessions.risk?.monthly_variability
                    ? moneyRatio(
                        {
                          numerator: BigInt(
                            Math.round(
                              Number(sessions.risk.monthly_variability) * 100,
                            ),
                          ),
                          denominator: 100n,
                        },
                        sessions.unit,
                      )
                    : "Unavailable",
                  basis: "Population standard deviation",
                },
              ]}
            />
          </section>
        </>
      ) : (
        <Card className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Group</th>
                <th>Reconciled / sampled</th>
                <th>Hand net</th>
                <th>BB/100</th>
                <th>Showdown</th>
                <th>Non-showdown</th>
                <th>Unclassified</th>
                <th>VPIP</th>
                <th>PFR</th>
                <th>3-bet</th>
                <th>Coverage</th>
              </tr>
            </thead>
            <tbody>
              {hands.groups.map((row) => (
                <tr key={row.label ?? "unknown"}>
                  <td>{row.label ?? "Unknown"}</td>
                  <td>
                    {row.qualified} / {row.recorded}
                  </td>
                  <td>{money(row.net, hands.unit)}</td>
                  <td>{bb100(row.bbStakes, row.bb_count)}</td>
                  <td>{money(row.showdown, hands.unit)}</td>
                  <td>{money(row.non_showdown, hands.unit)}</td>
                  <td>{money(row.unclassified, hands.unit)}</td>
                  <td>{rate(row.vpip_n, row.vpip_d)}</td>
                  <td>{rate(row.pfr_n, row.pfr_d)}</td>
                  <td>{rate(row.raise_n, row.raise_d)}</td>
                  <td className="min-w-28 text-xs text-muted-foreground">
                    {row.coverage.map((c) => coverageLabel[c] ?? c).join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {hands.groups.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground">
              No hand groups match the selected sample.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
