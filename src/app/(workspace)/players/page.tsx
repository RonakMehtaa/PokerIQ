import Link from "next/link";
import {
  hasPokerCraftPlayerId,
  playerLabel,
} from "@/application/poker/player-label";
import { statistics } from "@/application/poker/statistics/http";
import { pageNumber, type Query } from "@/application/poker/statistics/study";
import {
  playerMetric,
  minPresets,
  playerScope,
  playerUrl,
  type PlayerRate,
} from "@/application/poker/statistics/player-analysis";
import { decimal } from "@/application/poker/statistics/format";
import { AnalyticalHeader, ScopeControls } from "@/components/analytics/scope";
import { inputClass, Pagination } from "@/components/study/shared";
import { ContinueEvidence } from "@/components/analytics/readiness";
import { reportLink, reportTable } from "@/components/statistics/report";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Players" };
const path = "/players";
const metrics = Object.keys(playerMetric) as PlayerRate[];
const defaults: PlayerRate[] = [
  "vpip",
  "pfr",
  "three_bet",
  "cbet_flop",
  "wtsd",
];
const label = (value: number) => value.toLocaleString("en-US");

export default async function Players({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const { params, filters } = playerScope(query);
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const role =
    query.role === "hero" || query.role === "opponent" ? query.role : "";
  const sort =
    typeof query.sort === "string" &&
    ["hands", "name", "recent", ...metrics].includes(query.sort)
      ? query.sort
      : "hands";
  const minimum =
    typeof query.min === "string" && /^\d{1,5}$/.test(query.min)
      ? Number(query.min)
      : 0;
  const columns =
    typeof query.columns === "string"
      ? metrics.filter((metric) =>
          (query.columns as string).split(",").includes(metric),
        )
      : defaults;
  const page = pageNumber(query.page);
  const view = {
    q,
    role,
    sort,
    min: minimum ? String(minimum) : undefined,
    columns: columns.join(",") || "none",
  };
  const href = (extra: Record<string, string | undefined>) =>
    playerUrl(path, query, { ...view, ...extra });
  const repo = await statistics();
  const [directory, options] = await Promise.all([
    repo.playerDirectory(filters, q, role, sort, minimum, (page - 1) * 25),
    repo.analyticalOptions(),
  ]);
  const visible = directory.rows.slice(0, 25);
  return (
    <div className="mx-auto max-w-[1500px] min-w-0 space-y-3.5">
      <AnalyticalHeader
        title="Players"
        description="Review the players in your completed hand histories."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              className={buttonVariants("outline", "min-h-9")}
              href={playerUrl("/players/hero", query)}
            >
              Open hero profile
            </Link>
            <Link
              className={buttonVariants("outline", "min-h-9")}
              href={playerUrl("/players/compare", query)}
            >
              Compare players
            </Link>
          </div>
        }
      />
      <form
        action={path}
        className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-card p-3"
      >
        {Object.entries({ ...params, scope: "1", columns: view.columns }).map(
          ([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ),
        )}
        <label className="grid min-w-48 flex-1 gap-1 text-xs font-medium">
          Search players
          <input
            name="q"
            className={inputClass}
            defaultValue={q}
            maxLength={100}
            placeholder="Player name or source ID"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          Identity
          <select name="role" defaultValue={role} className={inputClass}>
            <option value="">All identities</option>
            <option value="opponent">Historical opponents</option>
            <option value="hero">Hero identities</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium">
          Minimum observed hands
          <select name="min" defaultValue={minimum} className={inputClass}>
            <option value="0">Any sample</option>
            {[...new Set([...minPresets, ...(minimum ? [minimum] : [])])]
              .sort((a, b) => a - b)
              .map((value) => (
                <option key={value} value={value}>
                  {label(value)} hands
                </option>
              ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium">
          Sort players
          <select name="sort" defaultValue={sort} className={inputClass}>
            <option value="hands">Most observed hands</option>
            <option value="name">Name</option>
            <option value="recent">Last observed</option>
            {metrics.map((metric) => (
              <option key={metric} value={metric}>
                {playerMetric[metric]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonVariants("default", "min-h-9")}>
          Find players
        </button>
      </form>
      <ScopeControls
        hidePlayer
        showTableSize
        path={path}
        query={params}
        options={options}
        units={params.unit ? [params.unit] : []}
        view={view}
      />
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <p className="text-muted-foreground">
          <strong className="text-foreground">{label(directory.total)}</strong>{" "}
          matching identities
        </p>
        <details>
          <summary className="cursor-pointer text-primary">Columns</summary>
          <nav
            aria-label="Player statistic columns"
            className="flex flex-wrap gap-2 py-2"
          >
            {metrics.map((metric) => {
              const enabled = columns.includes(metric);
              return (
                <Link
                  className={reportLink + " text-xs"}
                  key={metric}
                  href={href({
                    columns:
                      (enabled
                        ? columns.filter((key) => key !== metric)
                        : [...columns, metric]
                      ).join(",") || "none",
                  })}
                >
                  {enabled ? "Hide" : "Show"} {playerMetric[metric]}
                </Link>
              );
            })}
          </nav>
        </details>
      </div>
      <Card className="overflow-x-auto">
        <table className={reportTable}>
          <thead>
            <tr>
              <th>
                <Link className={reportLink} href={href({ sort: "name" })}>
                  Player
                </Link>
              </th>
              <th className="whitespace-nowrap">
                <Link className={reportLink} href={href({ sort: "hands" })}>
                  Observed hands
                </Link>
              </th>
              {columns.map((metric) => (
                <th key={metric} className="whitespace-nowrap">
                  <Link className={reportLink} href={href({ sort: metric })}>
                    {playerMetric[metric]}
                  </Link>
                </th>
              ))}
              <th className="whitespace-nowrap">
                <Link className={reportLink} href={href({ sort: "recent" })}>
                  Last observed
                </Link>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.player_id}>
                <td>
                  <Link
                    className={reportLink + " font-semibold"}
                    href={playerUrl(path + "/" + row.player_id, query)}
                  >
                    {playerLabel(row)}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {row.namespace}
                    {row.hero ? " · Hero" : ""}
                  </p>
                </td>
                <td>
                  {label(row.hands)}
                  {row.incomplete > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {label(row.incomplete)} with incomplete stats
                    </p>
                  )}
                </td>
                {columns.map((key) => {
                  const rate = row.rates[key];
                  const n = BigInt(rate?.n ?? 0),
                    d = BigInt(rate?.d ?? 0);
                  return (
                    <td key={key} className="whitespace-nowrap">
                      <strong>
                        {d > 0n
                          ? decimal(
                              { numerator: n, denominator: d },
                              1,
                              key === "af" ? 1n : 100n,
                            ) + (key === "af" ? "" : "%")
                          : "—"}
                      </strong>
                      <p className="text-xs text-muted-foreground">
                        {d > 0n
                          ? `${n} / ${d}`
                          : key === "af" && n > 0n
                            ? `${n} actions · 0 calls`
                            : "0 eligible"}
                      </p>
                    </td>
                  );
                })}
                <td className="whitespace-nowrap">
                  {row.last_seen?.slice(0, 10) ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">
            No players match this study sample.
          </p>
        )}
      </Card>
      <Pagination
        page={page}
        more={directory.rows.length > 25}
        href={(n) => href({ page: String(n) })}
      />
      {visible.some(hasPokerCraftPlayerId) && (
        <p className="text-sm text-muted-foreground">
          PokerCraft exported player IDs for these opponents. Display names are
          shown when the source includes them.
        </p>
      )}
      {visible.some((row) => row.incomplete > 0) && (
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            Observed hands are counted as soon as they qualify for this report.
            Each stat uses the eligible decisions calculated so far.
          </p>
          <ContinueEvidence batch={params.batch} />
        </div>
      )}
      <details className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer font-medium">
          Identity and sample coverage
        </summary>
        <p className="mt-2">
          Names are source-scoped. Explicit anonymous or masked labels stay in
          the original hands and are excluded from identity summaries.{" "}
          {directory.uncertain > 0
            ? label(directory.uncertain) +
              " placeholder labels match this search."
            : ""}{" "}
          Rates use eligible decisions. Counts below 20 describe small samples,
          including observed zeros.
        </p>
      </details>
    </div>
  );
}
