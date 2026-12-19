import { HistoryComparison } from "@/components/analytics/history-comparison";
import { finance } from "@/application/poker/finance/http";
import {
  financeUrl,
  sessionId,
  shiftMonth,
} from "@/application/poker/finance/filters";
import {
  hourly,
  hours,
  money,
  rate,
  unitText,
  type SessionTotals,
  type Value,
} from "@/application/poker/finance/report";
import type { Query } from "@/application/poker/statistics/study";
import { inputClass, Select, tableClass } from "@/components/study/shared";
import { FinanceFilters, FinanceNav } from "@/components/finance/shared";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Session comparison" };
const path = "/sessions/compare";
type Comparison = {
  label: string;
  basis: string;
  unit: Value;
  net: Value;
  sec: Value;
  timedNet: Value;
  timedSec: Value;
  recorded: Value;
  eligible: Value;
  expenses: Value;
  rewards: Value;
  vpip: string;
  pfr: string;
};
const text = (value: unknown, max = 100) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const blind = (value: unknown) =>
  typeof value === "string" && /^(?:0|[1-9]\d{0,18})$/.test(value) ? value : "";
export default async function Compare({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  if (!query.compare && query.view !== "ledger")
    return <HistoryComparison query={query} />;
  const { repo, state, zone } = await finance(query);
  const options = await repo.options();
  const choices = options.sessions.map(
    (s) => [s.id, s.label ?? "Unnamed session"] as const,
  );
  const a = sessionId(query.a),
    b = sessionId(query.b);
  const comparison =
    typeof query.compare === "string" &&
    ["sessions", "months", "venues", "stakes", "sources"].includes(
      query.compare,
    )
      ? query.compare
      : "sessions";
  const cols: Comparison[] = [];
  function add(
    label: string,
    total: SessionTotals,
    unit: Value,
    vpip: string,
    pfr: string,
  ) {
    cols.push({
      label,
      basis: "Recorded session cash flow",
      unit,
      net: total.net,
      sec: total.sec,
      timedNet: total.timed_net,
      timedSec: total.timed_sec,
      recorded: total.recorded,
      eligible: total.eligible,
      expenses: total.expenses,
      rewards: total.rewards,
      vpip,
      pfr,
    });
  }
  async function pair(
    label: string,
    scope: Record<string, string>,
    unit?: string,
  ) {
    const [s, h] = await Promise.all([
      repo.sessionFinance(
        { ...scope, ...(unit ? { unit } : {}) },
        "venue",
        "month",
      ),
      repo.handFinance(
        { ...scope, unit: unit?.startsWith("tourmoney:") ? "" : (unit ?? "") },
        "source",
        "month",
        "money",
      ),
    ]);
    return { label, s, h };
  }
  if (comparison === "sessions" && (a || b)) {
    const results = await Promise.all(
      [a, b].map((id) =>
        id
          ? Promise.all([
              repo.sessionDetail(id, zone, 0),
              repo.handFinance(
                { zone, session: id },
                "session",
                "day",
                "money",
              ),
            ])
          : null,
      ),
    );
    for (const result of results) {
      if (!result?.[0]?.session.ended_at) continue;
      const s = result[0].session,
        h = result[1].totals;
      cols.push({
        label: s.label + " · " + (s.day ?? "Unknown date"),
        basis: "Recorded session cash flow",
        unit: s.unit,
        net: s.net,
        sec: s.sec === null ? null : String(s.sec),
        timedNet: s.net,
        timedSec: s.sec === null ? null : String(s.sec),
        recorded: String(s.recorded),
        eligible: String(s.eligible),
        expenses: s.expenses,
        rewards: s.rewards,
        vpip: rate(h.vpip_n, h.vpip_d),
        pfr: rate(h.pfr_n, h.pfr_d),
      });
    }
  } else if (comparison === "sources") {
    const [s, h] = await Promise.all([
      repo.sessionFinance({ ...state.scope, source: "live" }, "venue", "month"),
      repo.handFinance(
        { ...state.scope, source: "online" },
        "source",
        "month",
        "money",
      ),
    ]);
    add("Live sessions", s.totals, s.unit, "Unavailable", "Unavailable");
    cols.push({
      label: "Online histories",
      basis: "Reconciled canonical hands",
      unit: h.unit,
      net: h.totals.net,
      sec: null,
      timedNet: null,
      timedSec: null,
      recorded: h.totals.recorded,
      eligible: h.totals.eligible,
      expenses: null,
      rewards: null,
      vpip: rate(h.totals.vpip_n, h.totals.vpip_d),
      pfr: rate(h.totals.pfr_n, h.totals.pfr_d),
    });
  } else if (comparison !== "sessions") {
    const month = state.today.slice(0, 7),
      last = shiftMonth(month, -1);
    const primary =
      comparison === "months"
        ? {
            name: month,
            scope: {
              ...state.scope,
              start: month + "-01",
              end: shiftMonth(month, 1) + "-01",
            },
          }
        : comparison === "venues"
          ? {
              name: text(query.venueA),
              scope: { ...state.scope, venue: text(query.venueA) },
            }
          : {
              name: blind(query.stakeA),
              scope: { ...state.scope, big: blind(query.stakeA) },
            };
    const second =
      comparison === "months"
        ? {
            name: last,
            scope: { ...state.scope, start: last + "-01", end: month + "-01" },
          }
        : comparison === "venues"
          ? {
              name: text(query.venueB),
              scope: { ...state.scope, venue: text(query.venueB) },
            }
          : {
              name: blind(query.stakeB),
              scope: { ...state.scope, big: blind(query.stakeB) },
            };
    if (primary.name && second.name) {
      const [first, other] = await Promise.all([
        pair(primary.name, primary.scope, state.unit),
        pair(second.name, second.scope, state.unit),
      ]);
      for (const item of [first, other])
        add(
          item.label,
          item.s.totals,
          item.s.unit,
          rate(item.h.totals.vpip_n, item.h.totals.vpip_d),
          rate(item.h.totals.pfr_n, item.h.totals.pfr_d),
        );
    }
  }
  const rows: [string, (c: Comparison) => string][] = [
    ["Accounting basis", (c) => c.basis],
    ["Unit", (c) => unitText(c.unit)],
    ["Net", (c) => money(c.net, c.unit)],
    ["Playing hours", (c) => hours(c.sec)],
    ["Hourly", (c) => hourly(c.timedNet, c.timedSec, c.unit)],
    ["Recorded hands", (c) => c.recorded ?? "0"],
    ["Eligible hands", (c) => c.eligible ?? "0"],
    ["Expenses", (c) => money(c.expenses, c.unit)],
    ["Rewards", (c) => money(c.rewards, c.unit)],
    ["VPIP", (c) => c.vpip],
    ["PFR", (c) => c.pfr],
  ];
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header>
        <h1 className="text-3xl font-semibold">Session comparison</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Compare completed sessions or historical cohorts. Differences are
          descriptive.
        </p>
      </header>
      <FinanceNav path={path} query={query} />
      <FinanceFilters
        path={path}
        query={query}
        range={state.range}
        dateTitle={state.dateTitle}
        zone={zone}
        venues={[]}
        units={[
          ...new Set(cols.flatMap((col) => (col.unit ? [col.unit] : []))),
        ]}
        sessions={options.sessions.map((s) => [
          s.id,
          s.label ?? "Unnamed session",
        ])}
      >
        <Select
          name="compare"
          label="Compare by"
          value={comparison}
          options={[
            ["sessions", "Two sessions"],
            ["months", "This month vs last month"],
            ["venues", "Two venues"],
            ["stakes", "Two cash stakes"],
            ["sources", "Live vs online"],
          ]}
        />
        <Select
          name="a"
          label="First session"
          value={a ?? undefined}
          options={choices}
          empty="Select"
        />
        <Select
          name="b"
          label="Second session"
          value={b ?? undefined}
          options={choices}
          empty="Select"
        />
        <details
          className="min-w-0 text-xs"
          open={comparison === "venues" || comparison === "stakes" || undefined}
        >
          <summary className="cursor-pointer">
            Venue and stake comparisons
          </summary>
          <div className="mt-1 grid gap-1">
            {[
              ["venueA", "First venue"],
              ["venueB", "Second venue"],
              ["stakeA", "First big blind (minor units)"],
              ["stakeB", "Second big blind (minor units)"],
            ].map(([key, label]) => (
              <label key={key} className="grid gap-1">
                {label}
                <input
                  name={key}
                  className={inputClass}
                  maxLength={100}
                  defaultValue={text(query[key])}
                />
              </label>
            ))}
          </div>
        </details>
      </FinanceFilters>
      {cols.length === 0 ? (
        <Card className="p-4 text-sm text-muted-foreground">
          Choose two completed sessions or choose a cohort comparison.
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Metric</th>
                {cols.map((col, i) => (
                  <th key={i}>{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {cols.map((col, i) => (
                    <td key={i} className="whitespace-nowrap">
                      {value(col)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {new Set(cols.map((col) => col.basis + col.unit)).size > 1 && (
            <p className="p-3 text-sm text-muted-foreground">
              These columns use different accounting bases or units. Each result
              is shown independently.
            </p>
          )}
        </Card>
      )}
      <a
        className="text-sm text-primary underline"
        href={financeUrl("/sessions", query)}
      >
        Browse completed sessions
      </a>
    </div>
  );
}
