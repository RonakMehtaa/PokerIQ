import { replayUrl } from "@/application/poker/replay/queue";
import Link from "next/link";
import { statistics } from "@/application/poker/statistics/http";
import { formatMetric } from "@/application/poker/statistics/format";
import {
  emptyGroup,
  isClass,
  matrix,
  matrixMetric,
  matrixMetrics,
  positionKeys,
  positionNames,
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
} from "@/components/study/shared";
import { StartingMatrix } from "@/components/study/matrix";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Starting-hand matrix" };
const path = "/reports/starting-hands";
const keys = [
  "hands",
  "vpip",
  "pfr",
  "rfi",
  "three_bet",
  "net",
  "bb100",
  "wtsd",
] as const;
export default async function StartingHands({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const player = selectedPlayer(query.player);
  const view = matrixMetric(query.metric);
  const selected = isClass(query.cell) ? query.cell : undefined;
  const filters = studyFilters(query);
  const repo = await statistics();
  const [data, options, identities, byPosition] = await Promise.all([
    repo.study(filters, "starting", [player], keys),
    repo.options(),
    repo.studyIdentities(player === "hero" ? [] : [player]),
    selected
      ? repo.study(
          { ...filters, starting: selected },
          "position",
          [player],
          positionKeys,
        )
      : null,
  ]);
  const allPlayers = [
    ...options.players,
    ...identities.filter((id) => !options.players.some((p) => p.id === id.id)),
  ];
  const unit = validUnit(query.unit) ?? data.units[0];
  const groups = studyGroups(data, keys);
  const getMetric = (name: string, metric: string) =>
    groups
      .get(name)
      ?.metrics.find(
        (result) =>
          result.metric === metric && (!result.unit || result.unit === unit),
      );
  const signed = view === "net" || view === "bb100";
  const numerics = new Map(
    matrix.map((name) => {
      const group = groups.get(name);
      if (view === "recorded")
        return [name, group ? Number(group.recorded) : null] as const;
      const result = getMetric(name, view);
      const value = result?.value;
      return [
        name,
        value ? Number(value.numerator) / Number(value.denominator) : null,
      ] as const;
    }),
  );
  const maximum = Math.max(
    1,
    ...[...numerics.values()].map((value) => Math.abs(value ?? 0)),
  );
  const cells = matrix.map((name) => {
    const group = groups.get(name),
      result = getMetric(name, view),
      numeric = numerics.get(name);
    const observed = Boolean(group?.recorded);
    const value = !observed
      ? "—"
      : view === "recorded"
        ? group!.recorded.toString()
        : result?.value
          ? signed
            ? formatMetric(result).replace(/ (?:[A-Z]{3}|chips|bb\/100)$/, "")
            : formatMetric(result)
          : "n/a";
    const rawSample =
      view === "recorded" ? group?.recorded : result?.denominator;
    const low = rawSample !== undefined && rawSample > 0n && rawSample < 20n;
    const strength = Math.abs(numeric ?? 0) / maximum;
    const style = !observed
      ? "bg-muted/30 text-muted-foreground"
      : numeric == null
        ? "bg-muted/70"
        : numeric === 0
          ? "bg-card"
          : signed && numeric < 0
            ? strength > 0.5
              ? "bg-destructive/30"
              : "bg-destructive/15"
            : strength > 0.5
              ? "bg-primary/30"
              : strength > 0.2
                ? "bg-primary/20"
                : "bg-primary/10";
    return {
      name,
      value,
      style,
      sample:
        observed && rawSample !== undefined
          ? `${rawSample}${low ? " · small" : ""}`
          : "",
      spoken: `${name}, ${!observed ? "no observations" : value === "n/a" ? "unavailable" : value}${low ? ", small sample" : ""}`,
      href: studyUrl(path, query, { cell: name, metric: view, unit }),
    };
  });
  const detail = selected ? (groups.get(selected) ?? emptyGroup) : null;
  const scope = {
    player,
    back: "matrix",
    starting: selected,
    matrix: view,
    selectedUnit: unit,
  };
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">
          Starting-hand matrix
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {identities[0]?.alias ?? identities[0]?.source_key ?? "Hero"} · known
          hole cards in completed play
        </p>
      </header>
      <StudyNav path={path} query={query} />
      <StudyFilters
        path={path}
        query={query}
        players={allPlayers.map((p) => [
          p.id,
          `${p.alias ?? p.source_key} · ${p.namespace}`,
        ])}
        sessions={options.sessions.map((s) => [
          s.id,
          s.label ?? "Unnamed session",
        ])}
      >
        <Select
          name="metric"
          label="Matrix metric"
          value={view}
          options={Object.entries(matrixMetrics)}
        />
        {data.units.length > 0 && (
          <Select
            name="unit"
            label="Financial unit"
            value={unit}
            options={data.units.map((id) => [id, unitName(id)])}
          />
        )}
      </StudyFilters>
      <SampleNote query={query} />
      {player !== "hero" && (
        <p className="text-sm text-muted-foreground">
          Revealed historical player cards are a potentially biased sample. The
          matrix describes those observations and cannot establish a complete
          starting-hand range.
        </p>
      )}
      <StudyStatus status={data.status} />
      <div className="grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Known cards {data.status.known} / {data.status.recorded} · Partial{" "}
              {data.status.partial} · Unknown {data.status.unknown}
            </span>
            <span>
              — No observations · n/a Unavailable · 0 Observed zero · Small
              &lt;20
            </span>
          </div>
          {selected && (
            <a
              href="#cell-detail"
              className="inline-block text-sm text-primary underline xl:hidden"
            >
              View {selected} details
            </a>
          )}
          <StartingMatrix cells={cells} selected={selected} />
          <p className="text-xs text-muted-foreground">
            Pairs on the diagonal, suited above, offsuit below. Tint increases
            with magnitude. Financial losses use red and a minus sign.
          </p>
        </div>
        <Card className="min-w-0 space-y-2 p-3" id="cell-detail">
          {!selected || !detail ? (
            <>
              <h2 className="font-semibold">Hand class details</h2>
              <p className="text-sm text-muted-foreground">
                Select a class to see its evidence, positions and supporting
                hands.
              </p>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{selected}</h2>
                <Link
                  className="text-sm text-primary underline"
                  href={studyUrl(path, query, { metric: view, unit })}
                >
                  Clear selection
                </Link>
              </div>
              <p className="text-sm">
                {detail.recorded.toString()} recorded ·{" "}
                {detail.eligible.toString()} eligible
              </p>
              <Link
                className="inline-block text-sm text-primary underline"
                href={studyUrl("/players/hands", query, scope)}
              >
                Browse class hands
              </Link>
              <Link
                className="inline-flex min-h-11 items-center text-sm text-primary underline"
                href={replayUrl(query, {
                  ...scope,
                  queue: "study",
                  origin: "heatmap",
                  page: undefined,
                })}
              >
                Replay class hands
              </Link>
              {detail.metrics
                .filter(
                  (result) =>
                    (!result.unit || result.unit === unit) &&
                    [
                      "vpip",
                      "pfr",
                      "rfi",
                      "three_bet",
                      "net",
                      "bb100",
                      "wtsd",
                    ].includes(result.metric),
                )
                .map((result) => (
                  <div
                    key={result.metric + "/" + result.unit}
                    className="border-t border-border pt-2"
                  >
                    <MetricDetails
                      result={result}
                      query={query}
                      scope={scope}
                    />
                  </div>
                ))}
              {byPosition && (
                <div className="border-t border-border pt-2">
                  <h3 className="text-sm font-semibold">Position breakdown</h3>
                  {[...studyGroups(byPosition, positionKeys)].map(
                    ([key, group]) => (
                      <p key={key} className="text-sm">
                        <Link
                          className="text-primary underline"
                          href={studyUrl("/players/hands", query, {
                            ...scope,
                            position: key,
                          })}
                        >
                          {positionNames[key] ?? key}
                        </Link>{" "}
                        · {group.recorded.toString()} recorded
                      </p>
                    ),
                  )}
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
