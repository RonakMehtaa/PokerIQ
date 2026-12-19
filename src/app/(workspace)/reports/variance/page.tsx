import { statistics } from "@/application/poker/statistics/http";
import { ScopeControls } from "@/components/analytics/scope";
import Link from "next/link";
import { variance, varianceUrl } from "@/application/poker/math/http";
import {
  labels,
  microMoney,
  varianceGroups,
  variancePath,
} from "@/application/poker/math/report";
import type { Query } from "@/application/poker/statistics/study";
import { money, rate, stakesText } from "@/application/poker/finance/report";
import { FinanceFilters, Summary } from "@/components/finance/shared";
import { Select, Pagination, tableClass } from "@/components/study/shared";
import { VarianceChart } from "@/components/math/variance";
import { AdjustmentBackfill } from "@/components/math/backfill";
import { Card } from "@/components/ui/card";
import { coverageLabel } from "@/application/poker/statistics/format";
import { dateText } from "@/components/library/display";

export const metadata = { title: "All-in variance" };
export default async function VariancePage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const app = await variance(query);
  const [report, options, scopeOptions] = await Promise.all([
    app.repo.report(app.filter, app.group),
    app.libraryRepo.options(),
    statistics().then((repo) => repo.analyticalOptions()),
  ]);
  const page =
    typeof query.page === "string" && /^\d{1,4}$/.test(query.page)
      ? Math.max(1, Number(query.page))
      : 1;
  const rows = await app.repo.rows(
    { ...app.filter, unit: report.unit ?? "" },
    (page - 1) * 24,
    25,
  );
  const t = report.totals;
  const exportUrl = varianceUrl(
    query,
    { unit: report.unit ?? undefined, page: undefined },
    "/api/variance",
  );
  const option = (key: string) =>
    typeof query[key] === "string" ? query[key] : undefined;
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header>
        <h1 className="text-3xl font-semibold">All-in variance</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Historical runout variance for cash hands, measured from verified
          betting locks and reconciled awards.
        </p>
      </header>
      <div className="flex flex-wrap gap-4 text-sm">
        <Link className="text-primary underline" href="/reports/profitability">
          Profitability
        </Link>
        <a className="text-primary underline" href={exportUrl}>
          Export filtered evidence
        </a>
      </div>
      <ScopeControls
        path={variancePath}
        cashOnly
        query={query}
        options={scopeOptions}
        units={report.units}
        view={{
          ...(option("state") ? { state: option("state") } : {}),
          ...(option("format") ? { format: option("format") } : {}),
          ...(option("size") ? { size: option("size") } : {}),
          group: app.group,
        }}
      />
      <FinanceFilters
        path={variancePath}
        fixedGame="cash"
        keep={Object.fromEntries(
          [
            "scope",
            "sessions",
            "sessionScope",
            "player",
            "batch",
            "capacity",
            "undated",
          ].flatMap((key) => (option(key) ? [[key, option(key)!]] : [])),
        )}
        query={query}
        range={app.range}
        dateTitle={app.dateTitle}
        zone={app.zone}
        venues={[]}
        units={report.units}
        sessions={options.sessions.map((s) => [
          s.id,
          s.label ?? "Unnamed session",
        ])}
      >
        <Select
          name="format"
          label="Game format"
          value={option("format")}
          empty="Any"
          options={[
            ["regular", "Regular"],
            ["fast-fold", "Fast-fold"],
            ["unknown", "Unknown"],
          ]}
        />
        <Select
          name="size"
          label="Table capacity"
          value={option("size")}
          empty="Any"
          options={Array.from(
            { length: 9 },
            (_, i) => [String(i + 2), String(i + 2)] as const,
          )}
        />
        <Select
          name="group"
          label="Group by"
          value={app.group}
          options={Object.entries(varianceGroups)}
        />
        <Select
          name="state"
          label="Evidence drill-down"
          value={option("state")}
          empty="All statuses"
          options={Object.entries(labels).filter(([k]) =>
            [
              "ready",
              "excluded",
              "pending",
              "failed",
              "ordinary",
              "awaiting_net",
              "noncontender",
            ].includes(k),
          )}
        />
      </FinanceFilters>
      <AdjustmentBackfill />
      <VarianceChart report={report} query={query} />
      <Summary
        entries={[
          {
            label: "Eligible all-ins",
            value: String(t.eligible),
            basis: "Verified scope and complete contender evidence",
          },
          {
            label: "Adjusted all-ins",
            value: String(t.adjusted),
            basis: `${t.exact} exact · ${t.simulation} simulated`,
          },
          {
            label: "Excluded all-ins",
            value: String(t.excluded),
            basis: `${t.pending} pending · ${t.failed} failed`,
          },
          {
            label: "Actual awards",
            value: money(t.awards, report.unit),
            basis: "Covered hero awards",
          },
          {
            label: "Expected awards",
            value: microMoney(t.expected, report.unit),
            basis: "Same covered hero awards",
          },
          {
            label: "Ordinary hands",
            value: String(t.ordinary),
            basis: `${t.noncontender} all-ins outside hero’s eligibility`,
          },
        ]}
      />
      {report.reasons.length > 0 && (
        <Card className="space-y-1 p-3">
          <h2 className="font-semibold">Exclusions and failures</h2>
          <ul className="text-sm">
            {report.reasons.map((r) => (
              <li key={r.reason}>
                {labels[r.reason] ?? r.reason} · {r.count}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <section className="space-y-2">
        <h2 className="font-semibold">Grouped performance</h2>
        <Card className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                {[
                  "Group",
                  "Reconciled",
                  "Adjusted",
                  "Excluded",
                  "Pending",
                  "Actual net",
                  "Adjustment",
                  "Adjusted net",
                ].map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.groups.map((row) => (
                <tr key={row.label}>
                  <td>
                    {app.group === "stakes"
                      ? stakesText(row.label, report.unit)
                      : row.label}
                  </td>
                  <td>{row.reconciled}</td>
                  <td>{row.adjusted}</td>
                  <td>{row.excluded}</td>
                  <td>{row.pending}</td>
                  <td>{money(row.actual, report.unit)}</td>
                  <td>{microMoney(row.delta, report.unit)}</td>
                  <td>{microMoney(row.adjusted_net, report.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            Supporting hands {app.filter.day && `· ${app.filter.day}`}
          </h2>
          {app.filter.day && (
            <Link
              className="text-sm text-primary underline"
              href={varianceUrl(query, { day: undefined, page: undefined })}
            >
              Clear day selection
            </Link>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No supporting hands match this selection.
          </p>
        ) : (
          <Card className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  {[
                    "Hand",
                    "Coverage",
                    "Lock",
                    "Actual net",
                    "Actual award",
                    "Expected award",
                    "Adjustment",
                    "Adjusted net",
                    "Provenance",
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 24).map((row) => (
                  <tr key={row.hand_id}>
                    <td className="min-w-28">
                      <Link
                        className="text-primary underline"
                        href={`/hand-replayer?hand=${row.hand_id}&revision=${row.revision_id}`}
                      >
                        {row.native_id ?? dateText(row.stamp)}
                      </Link>
                    </td>
                    <td className="min-w-32">
                      {labels[row.status] ?? row.status}
                      <p className="text-xs text-muted-foreground">
                        {row.reason
                          ? (labels[row.reason] ?? row.reason)
                          : (coverageLabel[row.coverage] ?? row.coverage)}
                      </p>
                    </td>
                    <td>
                      {row.street ?? "—"}
                      {row.sequence !== null && ` #${row.sequence}`}
                    </td>
                    <td>{money(row.actual, row.unit)}</td>
                    <td>{money(row.award, row.unit)}</td>
                    <td>{microMoney(row.expected_micro, row.unit)}</td>
                    <td>{microMoney(row.delta_micro, row.unit)}</td>
                    <td>{microMoney(row.adjusted_micro, row.unit)}</td>
                    <td>
                      {row.engine && (
                        <details className="min-w-32 text-xs">
                          <summary className="cursor-pointer">
                            {row.method ?? "Definition"}
                          </summary>
                          <p>
                            {row.engine} · {row.definition}
                          </p>
                          <p>Equity {rate(row.equity_n, row.equity_d)}</p>
                          {row.outcomes !== null && (
                            <p>Outcomes {row.outcomes}</p>
                          )}
                          {row.seed !== null && (
                            <p>
                              Seed {row.seed} · SE{" "}
                              {(Number(row.standard_error) * 100).toFixed(3)} pp
                            </p>
                          )}
                          <p className="break-all">{row.fingerprint}</p>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
        <Pagination
          page={page}
          more={rows.length > 24}
          href={(next) => varianceUrl(query, { page: String(next) })}
        />
      </section>
    </div>
  );
}
