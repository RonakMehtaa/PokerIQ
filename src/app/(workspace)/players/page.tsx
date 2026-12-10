import Link from "next/link";
import { statistics } from "@/application/poker/statistics/http";
import { coverageLabel } from "@/application/poker/statistics/format";
import {
  pageNumber,
  studyFilters,
  studyUrl,
  type Query,
} from "@/application/poker/statistics/study";
import {
  inputClass,
  Pagination,
  SampleNote,
  Select,
  StudyFilters,
  StudyNav,
  tableClass,
} from "@/components/study/shared";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Players" };

export default async function Players({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const page = pageNumber(query.page);
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const role =
    query.role === "hero" || query.role === "opponent" ? query.role : "";
  const sort =
    typeof query.sort === "string" &&
    ["hands", "eligible", "name", "first"].includes(query.sort)
      ? query.sort
      : "recent";
  const repo = await statistics();
  const [rows, options] = await Promise.all([
    repo.directory(studyFilters(query), q, role, sort, (page - 1) * 25),
    repo.options(),
  ]);
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Players</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Review your play and the historical players in your recorded hands.
        </p>
      </header>
      <StudyNav path="/players" query={query} />
      <Link
        href={studyUrl("/players/hero", query, { player: undefined })}
        className={buttonVariants("default", "min-h-10")}
      >
        Open hero profile
      </Link>
      <StudyFilters
        path="/players"
        query={{ ...query, player: undefined }}
        sessions={options.sessions.map((s) => [
          s.id,
          s.label ?? "Unnamed session",
        ])}
      >
        <label className="grid gap-1 text-xs font-medium">
          Search players
          <input
            className={inputClass}
            name="q"
            maxLength={100}
            defaultValue={q}
            placeholder="Alias or source identifier"
          />
        </label>
        <Select
          name="role"
          label="Identity"
          value={role}
          empty="All identities"
          options={[
            ["hero", "Hero identities"],
            ["opponent", "Historical opponents"],
          ]}
        />
        <Select
          name="sort"
          label="Sort players"
          value={sort}
          options={[
            ["recent", "Last observed"],
            ["first", "First observed"],
            ["hands", "Most recorded hands"],
            ["eligible", "Most eligible hands"],
            ["name", "Alias"],
          ]}
        />
      </StudyFilters>
      <SampleNote query={query} />
      <Card className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th>Player</th>
              <th>Recorded</th>
              <th>Eligible</th>
              <th>First observed</th>
              <th>Last observed</th>
              <th>Game and source</th>
              <th>Coverage</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 25).map((row) => (
              <tr key={row.id}>
                <td>
                  <Link
                    className="font-semibold text-primary underline"
                    href={studyUrl("/players/" + row.id, query, {
                      player: undefined,
                    })}
                  >
                    {row.alias ?? row.source_key}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {row.namespace} ·{" "}
                    {row.hero ? "Hero identity" : "Historical opponent"}
                  </p>
                </td>
                <td className="tabular-nums">{row.recorded}</td>
                <td className="tabular-nums">
                  {row.eligible}
                  {Number(row.pending) > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {row.pending} unresolved
                    </p>
                  )}
                </td>
                <td className="whitespace-nowrap">
                  {row.first_seen?.slice(0, 10) ?? "Unknown"}
                </td>
                <td className="whitespace-nowrap">
                  {row.last_seen?.slice(0, 10) ?? "Unknown"}
                </td>
                <td className="capitalize">
                  {row.modes.join(", ")}
                  <p className="text-xs text-muted-foreground">
                    {row.sources.join(", ")}
                  </p>
                </td>
                <td className="min-w-36 text-xs text-muted-foreground">
                  {row.coverage.map((c) => coverageLabel[c] ?? c).join(" · ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">
            No players match this study sample.
          </p>
        )}
      </Card>
      {rows.length > 0 && (
        <Pagination
          page={page}
          more={rows.length > 25}
          href={(n) =>
            studyUrl("/players", query, {
              q,
              role,
              sort,
              page: String(n),
              player: undefined,
            })
          }
        />
      )}
    </div>
  );
}
