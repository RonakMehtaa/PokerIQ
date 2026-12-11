import Link from "next/link";
import type { ReactNode } from "react";
import {
  financeUrl,
  periods,
  ranges,
  shiftMonth,
  type Period,
} from "@/application/poker/finance/filters";
import {
  average,
  hourly,
  hours,
  money,
  rate,
  stakesText,
  unitText,
  type SessionReport,
  type SessionRow,
  type SessionTotals,
  type Value,
} from "@/application/poker/finance/report";
import type { Query } from "@/application/poker/statistics/study";
import { coverageLabel } from "@/application/poker/statistics/format";
import {
  inputClass,
  Select,
  type Choice,
  tableClass,
} from "@/components/study/shared";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const financialLinks = [
  ["/", "Overview"],
  ["/sessions", "Session history"],
  ["/reports/profitability", "Profitability"],
  ["/sessions/compare", "Compare"],
] as const;
export function FinanceNav({ path, query }: { path: string; query: Query }) {
  return (
    <nav aria-label="Financial reports" className="flex flex-wrap gap-2">
      {financialLinks.map(([href, label]) => (
        <Link
          key={href}
          href={financeUrl(href, query, { unit: undefined })}
          aria-current={path === href ? "page" : undefined}
          className={buttonVariants(
            path === href ? "default" : "outline",
            "min-h-10",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
export function FinanceFilters({
  path,
  query,
  range,
  dateTitle,
  zone,
  venues,
  units,
  sessions,
  keep = {},
  fixedGame,
  children,
}: {
  path: string;
  query: Query;
  range: string;
  dateTitle: string;
  zone: string;
  venues: string[];
  units: string[];
  sessions: Choice[];
  keep?: Record<string, string>;
  fixedGame?: "cash";
  children?: ReactNode;
}) {
  const value = (name: string) =>
    typeof query[name] === "string" ? (query[name] as string) : undefined;
  function field(name: string, label: string, type = "text", maxLength = 100) {
    return (
      <label className="grid gap-1 text-xs font-medium">
        {label}
        <input
          name={name}
          type={type}
          defaultValue={value(name)}
          maxLength={maxLength}
          className={inputClass}
        />
      </label>
    );
  }
  function select(
    name: string,
    label: string,
    choices: Choice[],
    empty = "Any",
    selected = value(name),
  ) {
    return (
      <Select
        name={name}
        label={label}
        options={choices}
        empty={empty}
        value={selected}
      />
    );
  }
  return (
    <form
      action={path}
      className="space-y-2 rounded-lg border border-border bg-card p-3"
    >
      {Object.entries(keep).map(([key, v]) => (
        <input type="hidden" name={key} value={v} key={key} />
      ))}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Select
          name="range"
          label="Date range"
          options={Object.entries(ranges)}
          value={range}
        />
        {select("source", "Play source", [
          ["live", "Live"],
          ["online", "Online imports"],
          ["manual", "Manual reconstructions"],
        ])}
        {fixedGame ? (
          <input type="hidden" name="mode" value={fixedGame} />
        ) : (
          select("mode", "Game", [
            ["cash", "Cash"],
            ["tournament", "Tournament"],
          ])
        )}
        {select(
          "unit",
          "Reporting unit",
          units.map((id) => [id, unitText(id)]),
          "Automatic",
        )}
        {select(
          "sample",
          "Hand sampling",
          [["descriptive", "Recorded sample"]],
          "Representative imports",
        )}
        {select(
          "venue",
          "Venue or table",
          Array.from(
            new Set([...venues, ...(value("venue") ? [value("venue")!] : [])]),
          ).map((v) => [v, v]),
        )}
      </div>
      <details
        open={
          range === "custom" ||
          Boolean(
            query.currency || query.small || query.big || query.session,
          ) ||
          undefined
        }
      >
        <summary className="cursor-pointer text-xs font-medium">
          Dates, stakes and session
        </summary>
        <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4 lg:grid-cols-6">
          {field("from", "From", "date")}
          {field("to", "Through", "date")}
          {field("currency", "Currency code", "text", 3)}
          {field("small", "Small blind (minor units)", "text", 19)}
          {field("big", "Big blind (minor units)", "text", 19)}
          {select("session", "Session", sessions)}
        </div>
      </details>
      {children && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{children}</div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className={buttonVariants("default", "min-h-10")}>
          Apply filters
        </button>
        <Link href={path} className={buttonVariants("outline", "min-h-10")}>
          Reset filters
        </Link>
        <span className="text-xs text-muted-foreground">
          {dateTitle} · {zone} ·{" "}
          <Link href="/settings" className="text-primary underline">
            Timezone settings
          </Link>
        </span>
      </div>
    </form>
  );
}
export function ChartOptions({
  period,
  style,
  measure,
  basis,
}: {
  period: Period;
  style: string;
  measure: string;
  basis: string;
}) {
  return (
    <>
      <Select
        name="basis"
        label="Accounting basis"
        options={[
          ["session", "Session ledger"],
          ["hand", "Hand ledger"],
        ]}
        value={basis}
      />
      <Select
        name="period"
        label="Chart interval"
        options={Object.entries(periods)}
        value={period}
      />
      <Select
        name="style"
        label="Chart values"
        options={[
          ["cumulative", "Cumulative result"],
          ["period", "Period result"],
        ]}
        value={style}
      />
      <Select
        name="measurement"
        label="Chart measurement"
        options={[
          ["money", "Money or chips"],
          ["bb", "Cash big blinds · hand ledger"],
        ]}
        value={measure}
      />
    </>
  );
}
export function Summary({
  entries,
}: {
  entries: readonly { label: string; value: string; basis: string }[];
}) {
  return (
    <dl className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
      {entries.map((item) => (
        <div
          key={item.label}
          className="min-w-0 rounded-lg border border-border bg-card p-3"
        >
          <dt className="text-xs font-medium text-muted-foreground">
            {item.label}
          </dt>
          <dd className="my-1 break-words text-lg font-semibold tabular-nums">
            {item.value}
          </dd>
          <dd className="text-[11px] leading-snug text-muted-foreground">
            {item.basis}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function SessionHistoryTable({
  rows,
  query,
  compact = false,
}: {
  rows: SessionRow[];
  query: Query;
  compact?: boolean;
}) {
  return (
    <Card className="overflow-x-auto">
      {rows.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          No sessions match these filters.
        </p>
      ) : (
        <table className={tableClass}>
          <thead>
            <tr>
              <th>Session</th>
              <th>Date</th>
              <th>Status</th>
              <th>Stakes</th>
              <th>Playing time</th>
              {!compact && (
                <>
                  <th>Buy-ins</th>
                  <th>Cash-out / payout</th>
                </>
              )}
              <th>Session net</th>
              {!compact && <th>Hourly</th>}
              <th>Hands</th>
              {!compact && <th>Notes</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="min-w-32">
                  <Link
                    className="text-primary underline"
                    href={financeUrl("/sessions/" + row.id, query)}
                  >
                    {row.label}
                  </Link>
                  <p className="text-xs text-muted-foreground capitalize">
                    {row.source} · {row.mode} · {unitText(row.unit)}
                  </p>
                </td>
                <td className="whitespace-nowrap">{row.day ?? "Unknown"}</td>
                <td className="capitalize">{row.status}</td>
                <td className="whitespace-nowrap">
                  {stakesText(row.stake, row.unit)}
                </td>
                <td className="whitespace-nowrap">{hours(row.sec)}</td>
                {!compact && (
                  <>
                    <td className="whitespace-nowrap">
                      {money(row.invested, row.unit)}
                    </td>
                    <td className="whitespace-nowrap">
                      {money(row.returned, row.unit)}
                    </td>
                  </>
                )}
                <td className="whitespace-nowrap font-medium">
                  {money(row.net, row.unit)}
                </td>
                {!compact && (
                  <td className="whitespace-nowrap">
                    {hourly(row.net, row.sec, row.unit)}
                  </td>
                )}
                <td>
                  {row.recorded}
                  <p className="min-w-24 text-xs text-muted-foreground">
                    {row.coverage
                      .map((c) => coverageLabel[c] ?? c)
                      .join(" · ") || "No hand sample"}
                  </p>
                </td>
                {!compact && (
                  <td className="max-w-52 whitespace-pre-wrap break-words text-xs text-muted-foreground">
                    {row.notes || "—"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
export function SessionGroupTable({
  rows,
  unit,
}: {
  rows: (SessionTotals & { label: Value; unit?: Value })[];
  unit: Value;
}) {
  return (
    <Card className="overflow-x-auto">
      <table className={tableClass}>
        <thead>
          <tr>
            <th>Group</th>
            <th>Sessions</th>
            <th>Financial coverage</th>
            <th>Playing time</th>
            <th>Net</th>
            <th>Hourly</th>
            <th>Average</th>
            <th>Winning</th>
            <th>Expenses</th>
            <th>Rewards</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const resultUnit = row.unit ?? unit;
            return (
              <tr key={row.label ?? "unknown"}>
                <th scope="row">{row.label ?? "Unknown"}</th>
                <td>{row.sessions}</td>
                <td>
                  {row.qualified} / {row.sessions}
                </td>
                <td className="whitespace-nowrap">{hours(row.sec)}</td>
                <td className="whitespace-nowrap">
                  {money(row.net, resultUnit)}
                </td>
                <td className="whitespace-nowrap">
                  {hourly(row.timed_net, row.timed_sec, resultUnit)}
                </td>
                <td className="whitespace-nowrap">
                  {average(row.net, row.qualified, resultUnit)}
                </td>
                <td>{rate(row.wins, row.qualified)}</td>
                <td className="whitespace-nowrap">
                  {money(row.expenses, resultUnit)}
                </td>
                <td className="whitespace-nowrap">
                  {money(row.rewards, resultUnit)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && (
        <p className="p-4 text-sm text-muted-foreground">
          No completed sessions match this grouping.
        </p>
      )}
    </Card>
  );
}
export function Calendar({
  report,
  month,
  path,
  query,
}: {
  report: SessionReport;
  month: string;
  path: string;
  query: Query;
}) {
  const date = new Date(month + "-01T00:00:00Z");
  const days =
    (Date.parse(shiftMonth(month, 1) + "-01T00:00:00Z") - date.valueOf()) /
    86400000;
  const daily = new Map(report.calendar.map((row) => [row.day, row]));
  return (
    <Card className="min-w-0 space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {date.toLocaleDateString("en", {
            timeZone: "UTC",
            month: "long",
            year: "numeric",
          })}{" "}
          activity
        </h2>
        <div className="flex gap-2">
          {[-1, 1].map((step) => (
            <Link
              key={step}
              className={buttonVariants("outline", "min-h-9 text-xs")}
              href={financeUrl(path, query, { month: shiftMonth(month, step) })}
            >
              {step < 0 ? "Previous month" : "Next month"}
            </Link>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Completed sessions · {unitText(report.unit)} · + profit, − loss, 0
        break-even, ? incomplete, — no activity
      </p>
      <div className="grid grid-cols-7 gap-1">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <span key={day} className="text-center text-xs text-muted-foreground">
            {day}
          </span>
        ))}
        {Array.from({ length: date.getUTCDay() }, (_, i) => (
          <span aria-hidden="true" key={"blank" + i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = month + "-" + String(i + 1).padStart(2, "0");
          const row = daily.get(day);
          return row ? (
            <Link
              key={day}
              className="rounded border border-border p-1 text-center text-xs hover:border-primary"
              aria-label={`${day}, ${row.sessions} sessions, ${hours(row.sec)}, ${money(row.net, report.unit)}`}
              href={financeUrl("/sessions", query, {
                range: "custom",
                from: day,
                to: day,
                unit: report.unit ?? undefined,
                status: undefined,
              })}
            >
              <span className="font-semibold">{i + 1}</span>{" "}
              <span>
                {row.net === null
                  ? "?"
                  : Number(row.net) > 0
                    ? "+"
                    : Number(row.net) < 0
                      ? "−"
                      : "0"}
              </span>
              <span className="block text-[10px]">{row.sessions} sess.</span>
              <span className="hidden text-[10px] sm:block">
                {hours(row.sec)}
              </span>
              <span className="hidden truncate text-[10px] sm:block">
                {money(row.net, report.unit)}
              </span>
            </Link>
          ) : (
            <span
              key={day}
              className="rounded border border-border p-1 text-center text-xs text-muted-foreground"
            >
              {i + 1} · —
            </span>
          );
        })}
      </div>
    </Card>
  );
}
