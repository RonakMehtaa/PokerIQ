import { SessionHistory } from "@/components/analytics/session-history";
import Link from "next/link";
import { finance } from "@/application/poker/finance/http";
import { financeUrl, localDay } from "@/application/poker/finance/filters";
import { pageNumber, type Query } from "@/application/poker/statistics/study";
import {
  Calendar,
  FinanceFilters,
  FinanceNav,
  SessionHistoryTable,
} from "@/components/finance/shared";
import { inputClass, Pagination, Select } from "@/components/study/shared";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Sessions" };
const path = "/sessions";
export default async function Sessions({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  if (query.view !== "ledger") return <SessionHistory query={query} />;
  const { repo, state, zone } = await finance(query);
  const month =
    typeof query.month === "string" &&
    /^20\d{2}-(?:0[1-9]|1[0-2])$/.test(query.month)
      ? query.month
      : localDay(new Date(), zone).slice(0, 7);
  const page = pageNumber(query.page);
  const [report, options] = await Promise.all([
    repo.sessionFinance(
      { ...state.scope, calendar: month },
      "venue",
      "day",
      (page - 1) * 24,
    ),
    repo.options(),
  ]);
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header className="flex flex-wrap justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Sessions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Actual recorded cash flow and hand coverage. Active sessions are
            listed separately from finalized results.
          </p>
        </div>
        <Link
          href="/live-poker"
          className={buttonVariants("default", "min-h-10")}
        >
          Open Live Poker
        </Link>
      </header>
      <FinanceNav path={path} query={query} />
      <FinanceFilters
        path={path}
        query={query}
        range={state.range}
        dateTitle={state.dateTitle}
        zone={zone}
        venues={report.venues}
        units={report.units}
        keep={{ view: "ledger" }}
        sessions={options.sessions.map((s) => [
          s.id,
          s.label ?? "Unnamed session",
        ])}
      >
        <label className="grid gap-1 text-xs font-medium">
          Search sessions
          <input
            className={inputClass}
            name="q"
            maxLength={100}
            defaultValue={state.scope.q}
            placeholder="Venue or notes"
          />
        </label>
        <Select
          name="status"
          label="Session status"
          value={state.scope.status}
          empty="Any"
          options={[
            ["complete", "Complete financial record"],
            ["incomplete", "Incomplete finances"],
            ["active", "Active"],
          ]}
        />
        <Select
          name="outcome"
          label="Result"
          value={state.scope.outcome}
          empty="Any"
          options={[
            ["win", "Winning"],
            ["loss", "Losing"],
            ["even", "Break-even"],
          ]}
        />
        <Select
          name="sort"
          label="Sort sessions"
          value={state.scope.sort}
          options={[
            ["recent", "Latest"],
            ["oldest", "Oldest"],
            ["net", "Highest net"],
            ["hours", "Longest"],
            ["hands", "Most hands"],
          ]}
        />
      </FinanceFilters>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <p>
          {report.status.sessions} sessions · {report.status.completed}{" "}
          completed · {report.status.active} active
        </p>
        <a
          href={financeUrl("/api/finance", query, { export: "sessions" })}
          className="text-primary underline"
        >
          Export session history
        </a>
      </div>
      <SessionHistoryTable rows={report.history.slice(0, 24)} query={query} />
      <Pagination
        page={page}
        more={report.history.length > 24}
        href={(n) => financeUrl(path, query, { page: String(n) })}
      />
      <Calendar report={report} month={month} path={path} query={query} />
    </div>
  );
}
