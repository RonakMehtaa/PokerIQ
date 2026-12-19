import { fraction } from "@/application/poker/analysis/report";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { statistics } from "@/application/poker/statistics/http";
import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import { hours, money, stakesText } from "@/application/poker/finance/report";
import { decimal } from "@/application/poker/statistics/format";
import { pageNumber, type Query } from "@/application/poker/statistics/study";
import { AnalyticalHeader, ScopeControls, tableStyles } from "./scope";
import { SessionTrend } from "./session-trend";
import { Pagination, Select } from "@/components/study/shared";
import { buttonVariants } from "@/components/ui/button";

const sorts = [
  ["recent", "Latest"],
  ["oldest", "Oldest"],
  ["net", "Highest winnings by unit"],
  ["hands", "Most hands"],
  ["hours", "Longest recorded duration"],
] as const;

async function groupImports() {
  "use server";
  let grouped = "failed";
  try {
    const repo = await statistics("POST", (await headers()).get("origin"));
    grouped = String(await repo.groupImportedSessions());
  } catch {
    // The page can still show existing sessions after a failed attempt.
  }
  redirect("/sessions?grouped=" + grouped);
}

export async function SessionHistory({ query }: { query: Query }) {
  const { params, filters } = analyticalScope(query);
  const requested = sorts.find(([key]) => key === query.sort)?.[0] ?? "recent";
  const page = pageNumber(query.page);
  const repo = await statistics();
  const [report, options] = await Promise.all([
    repo
      .analyticalSessions(filters, requested, (page - 1) * 24)
      .catch(() => null),
    repo.analyticalOptions(),
  ]);
  const rows = report?.rows.slice(0, 24) ?? [];
  const url = (path: string, extra: Record<string, string | undefined> = {}) =>
    analyticalUrl(path, params, extra);
  const selected =
    params.sessions?.split(",") ?? (params.session ? [params.session] : []);
  const hidden = Object.entries(params).filter(
    ([key]) => !["session", "sessions", "sessionScope"].includes(key),
  );
  return (
    <div className="mx-auto max-w-[1450px] min-w-0 space-y-4">
      <AnalyticalHeader
        title="Sessions"
        description="Review recorded hands by session and compare periods."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              className={buttonVariants("default", "min-h-9")}
              href={url("/sessions/compare", {
                a: selected.join(","),
                preset: selected.length ? "custom" : undefined,
              })}
            >
              Compare history
            </Link>
            <Link
              className={buttonVariants("outline", "min-h-9")}
              href={url("/sessions", { view: "ledger" })}
            >
              Session ledger
            </Link>
            <Link
              className={buttonVariants("outline", "min-h-9")}
              href="/live-poker"
            >
              Open Live Poker
            </Link>
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <form action={groupImports}>
          <button
            className={buttonVariants("outline", "min-h-9")}
            type="submit"
          >
            Group imported hands
          </button>
        </form>
        {query.grouped === "failed" ? (
          <p role="alert">Could not group imported hands. Try again.</p>
        ) : typeof query.grouped === "string" && /^\d+$/.test(query.grouped) ? (
          <p role="status">
            {Number(query.grouped)
              ? `${query.grouped} imported session groups created.`
              : "No unassigned complete hands with a usable play time and table or tournament were found."}
          </p>
        ) : (
          <p className="text-muted-foreground">
            Group unassigned hands by table and play time across completed
            imports.
          </p>
        )}
      </div>
      <ScopeControls
        path="/sessions"
        query={params}
        options={options}
        units={[
          ...new Set(rows.flatMap((row) => (row.unit ? [row.unit] : []))),
        ]}
        view={{ sort: requested }}
        observed={report?.observed}
      />
      {!report ? (
        <p role="alert" className="rounded-lg border p-4 text-sm">
          Session analysis is unavailable for this scope. Retry or select fewer
          dates.
        </p>
      ) : (
        <>
          <form action="/sessions" className="space-y-2.5">
            <input type="hidden" name="scope" value="1" />
            {params.sessionScope && (
              <input
                type="hidden"
                name="sessionScope"
                value={params.sessionScope}
              />
            )}
            {selected
              .filter((id) => !rows.some((row) => row.id === id))
              .map((id) => (
                <input key={id} type="hidden" name="sessions" value={id} />
              ))}
            {hidden.map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
            <div className="flex flex-wrap items-end gap-2.5">
              <Select
                name="sort"
                label="Sort sessions"
                options={sorts}
                value={requested}
              />
              <button
                className={buttonVariants("outline", "min-h-9")}
                type="submit"
              >
                Update session list
              </button>
              {selected.length > 1 && (
                <Link
                  className={buttonVariants("outline", "min-h-9")}
                  href={url("/statistics")}
                >
                  Analyze selected sessions
                </Link>
              )}
              <p className="text-xs text-muted-foreground">
                {report.count.toLocaleString("en-US")} sessions ·{" "}
                {report.observed.toLocaleString("en-US")} observed hands
              </p>
            </div>
            <div className="overflow-auto rounded-lg border border-border bg-card">
              <table className={tableStyles}>
                <thead>
                  <tr>
                    {[
                      "Select",
                      "Session",
                      "Play date",
                      "Game / stakes",
                      "Hands",
                      "Reconciled net",
                      "BB/100",
                      "Duration",
                    ].map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <input
                          aria-label={`Select ${row.label ?? "session"} ${(row.started_at ?? row.first_hand ?? row.first_recorded)?.slice(0, 10) ?? "undated"}`}
                          name="sessions"
                          type="checkbox"
                          value={row.id}
                          defaultChecked={selected.includes(row.id)}
                        />
                      </td>
                      <td>
                        <Link
                          className="font-medium text-primary underline-offset-4 hover:underline"
                          href={url("/sessions/" + row.id, {
                            session: row.id,
                            sessions: undefined,
                            sessionScope: undefined,
                          })}
                        >
                          {row.label ?? "Unnamed session"}
                        </Link>
                      </td>
                      <td>
                        {(
                          row.started_at ??
                          row.first_hand ??
                          row.first_recorded
                        )?.slice(0, 10) ?? "Undated"}
                        {!row.started_at &&
                          !row.first_hand &&
                          row.first_recorded && (
                            <p className="text-xs text-muted-foreground">
                              Source time · timezone unknown
                            </p>
                          )}
                      </td>
                      <td className="capitalize">
                        {row.mode} · {stakesText(row.stake, row.unit)}
                      </td>
                      <td>
                        {row.hands}{" "}
                        <span className="text-xs text-muted-foreground">
                          · {row.reconciled} reconciled
                        </span>
                        {row.pending + row.failed > 0 && (
                          <p className="text-xs text-muted-foreground">
                            {row.pending + row.failed} core incomplete
                          </p>
                        )}
                      </td>
                      <td>{money(row.net, row.unit)}</td>
                      <td>
                        {row.mode === "cash" && row.bb100 !== null
                          ? decimal(fraction(row.bb100), 2)
                          : "—"}
                      </td>
                      <td>
                        {row.seconds
                          ? hours(String(row.seconds))
                          : "Unavailable"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && (
                <p className="p-4 text-sm text-muted-foreground">
                  No grouped sessions match this scope. Group imported hands
                  above or reset your filters.
                </p>
              )}
            </div>
          </form>
          <SessionTrend points={report.trend} />
          <Pagination
            page={page}
            more={report.rows.length > 24}
            href={(n) => url("/sessions", { sort: requested, page: String(n) })}
          />
          <p className="text-xs text-muted-foreground">
            Imported sessions use recorded table groups. The span between
            imported hands does not establish playing time. Net sorting keeps
            financial units separate.
          </p>
        </>
      )}
    </div>
  );
}
