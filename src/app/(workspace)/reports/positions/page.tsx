import { replayUrl } from "@/application/poker/replay/queue";
import Link from "next/link";
import { statistics } from "@/application/poker/statistics/http";
import {
  compareMetric,
  direction,
  positionKeys,
  positionNames,
  positionsInOrder,
  relativeKeys,
  selectedPlayer,
  studyFilters,
  studyGroups,
  studyUrl,
  unitName,
  validUnit,
  type Query,
} from "@/application/poker/statistics/study";
import {
  MetricDetails,
  SampleNote,
  Select,
  StudyFilters,
  StudyNav,
  StudyStatus,
  tableClass,
  titleFor,
} from "@/components/study/shared";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Positional report" };
const path = "/reports/positions";
export default async function Positions({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const player = selectedPlayer(query.player);
  const view =
    query.view === "relative" || query.view === "multiway"
      ? query.view
      : "preflop";
  const relative = view !== "preflop";
  const keys = relative ? relativeKeys : positionKeys;
  const choices = keys.filter((key) => key !== "hands");
  const visible = new Set(
    typeof query.columns === "string"
      ? query.columns
          .split(",")
          .filter((key) => choices.some((metric) => metric === key))
      : choices,
  );
  const columns = choices.filter((key) => visible.has(key));
  const sort = typeof query.sort === "string" ? query.sort : "position";
  const order =
    query.direction === undefined && sort === "position"
      ? "asc"
      : direction(query.direction);
  const repo = await statistics();
  const [data, options, identities] = await Promise.all([
    repo.study(
      studyFilters(query),
      relative ? "relative" : "position",
      [player],
      keys,
    ),
    repo.options(),
    repo.studyIdentities(player === "hero" ? [] : [player]),
  ]);
  const unit = validUnit(query.unit) ?? data.units[0];
  const allPlayers = [
    ...options.players,
    ...identities.filter((id) => !options.players.some((p) => p.id === id.id)),
  ];
  const groups = studyGroups(data, keys);
  const metric = (key: string, metric: string) =>
    groups
      .get(key)
      ?.metrics.find(
        (result) =>
          result.metric === metric && (!result.unit || result.unit === unit),
      );
  const labels: string[] = relative
    ? view === "multiway"
      ? ["first", "middle", "last", "unknown"]
      : ["ip", "oop", "unknown"]
    : [...positionsInOrder];
  const rows = labels
    .filter((key) => groups.has(key))
    .sort((a, b) => {
      if (sort === "recorded" || sort === "eligible") {
        const diff = groups.get(a)![sort] - groups.get(b)![sort];
        return (
          (diff > 0n ? 1 : diff < 0n ? -1 : 0) * (order === "asc" ? 1 : -1)
        );
      }
      if (choices.some((key) => key === sort))
        return compareMetric(metric(a, sort), metric(b, sort), order === "asc");
      return order === "asc"
        ? labels.indexOf(a) - labels.indexOf(b)
        : labels.indexOf(b) - labels.indexOf(a);
    });
  const state = {
    view,
    unit,
    columns: typeof query.columns === "string" ? query.columns : undefined,
    sort,
    direction: order,
  };
  const rateKey = relative ? "position_afq" : "vpip";
  const sortable = (key: string, label: string) => (
    <Link
      href={studyUrl(path, query, {
        ...state,
        sort: key,
        direction: sort === key && order === "desc" ? "asc" : "desc",
      })}
      className="whitespace-nowrap text-primary underline"
    >
      {label}
      {sort === key && key !== "position"
        ? order === "asc"
          ? " ↑"
          : " ↓"
        : ""}
    </Link>
  );
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">
          Positional report
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {identities[0]?.alias ?? identities[0]?.source_key ?? "Hero"} ·{" "}
          {relative ? "Action-position cohorts" : "Canonical preflop positions"}
        </p>
      </header>
      <StudyNav path={path} query={query} />
      <StudyFilters
        path={path}
        query={query}
        sessions={options.sessions.map((s) => [
          s.id,
          s.label ?? "Unnamed session",
        ])}
        players={allPlayers.map((p) => [
          p.id,
          `${p.alias ?? p.source_key} · ${p.namespace}`,
        ])}
        keep={
          typeof query.columns === "string"
            ? { columns: query.columns.slice(0, 180) }
            : {}
        }
      >
        <Select
          name="view"
          label="Position group"
          value={view}
          options={[
            ["preflop", "Preflop positions"],
            ["relative", "Heads-up IP/OOP"],
            ["multiway", "Multiway action order"],
          ]}
        />
        {!relative && data.units.length > 0 && (
          <Select
            name="unit"
            label="Financial unit"
            value={unit}
            options={data.units.map((key) => [key, unitName(key)])}
          />
        )}
      </StudyFilters>
      <SampleNote query={query} />
      {relative && (
        <p className="text-xs text-muted-foreground">
          Cohorts use documented postflop decision position. A hand may qualify
          in more than one cohort. Eligible hands in this view have
          aggression-frequency evidence.
        </p>
      )}
      <StudyStatus status={data.status} />
      {rows.length > 0 && (
        <Card className="space-y-2 p-3">
          <h2 className="text-sm font-semibold">
            {titleFor(rateKey)} by position
          </h2>
          <div className="grid gap-1 sm:grid-cols-2">
            {rows.map((key) => {
              const value = metric(key, rateKey)?.value;
              const percent = value
                ? Number((value.numerator * 1000n) / value.denominator) / 10
                : null;
              return (
                <div
                  key={key}
                  className="grid grid-cols-[minmax(7rem,1fr)_2fr_5.5rem] items-center gap-2 text-xs"
                >
                  <span>{positionNames[key]}</span>
                  <div className="h-2 rounded bg-muted" aria-hidden="true">
                    <div
                      className="h-full rounded bg-primary"
                      style={{ width: `${percent ?? 0}%` }}
                    />
                  </div>
                  <span className="text-right tabular-nums">
                    {percent === null
                      ? "Unavailable"
                      : percent.toFixed(1) + "%"}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      <details className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Visible columns
        </summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {choices.map((key) => {
            const next = new Set(visible);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return (
              <Link
                key={key}
                href={studyUrl(path, query, {
                  ...state,
                  columns: [...next].join(",") || "-",
                })}
                className="rounded border border-border px-2 py-1 text-xs text-primary underline"
              >
                {visible.has(key) ? "Hide " : "Show "}
                {titleFor(key)}
              </Link>
            );
          })}
        </div>
      </details>
      <Card className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th>{sortable("position", "Position")}</th>
              <th>{sortable("recorded", "Recorded")}</th>
              <th>{sortable("eligible", "Eligible")}</th>
              {columns.map((key) => (
                <th key={key}>{sortable(key, titleFor(key))}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((key) => {
              const group = groups.get(key)!;
              const scope = {
                player,
                back: "positions",
                view,
                position: relative ? undefined : key,
                relative: relative ? key : undefined,
              };
              return (
                <tr key={key} className="align-top">
                  <td className="min-w-28">
                    <Link
                      className="font-medium text-primary underline"
                      href={studyUrl("/players/hands", query, scope)}
                    >
                      {positionNames[key]}
                    </Link>
                    <Link
                      className="block text-xs text-primary underline"
                      href={replayUrl(query, {
                        ...scope,
                        queue: "study",
                        origin: "positions",
                        page: undefined,
                      })}
                    >
                      Replay matching hands
                    </Link>
                  </td>
                  <td className="tabular-nums">{group.recorded.toString()}</td>
                  <td className="tabular-nums">{group.eligible.toString()}</td>
                  {columns.map((metricKey) => (
                    <td key={metricKey} className="min-w-24">
                      <MetricDetails
                        showName={false}
                        result={metric(key, metricKey)}
                        query={query}
                        scope={scope}
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">
            No position cohorts match these filters.
          </p>
        )}
      </Card>
    </div>
  );
}
