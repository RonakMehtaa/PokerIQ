import Link from "next/link";
import { isUuid } from "@/application/poker/imports/model";
import { statistics } from "@/application/poker/statistics/http";
import { coverageLabel } from "@/application/poker/statistics/format";
import {
  comparisonKeys,
  emptyGroup,
  studyFilters,
  studyGroups,
  studyUrl,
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

export const metadata = { title: "Player comparison" };
const path = "/players/compare";
export default async function Comparison({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const ids = [...new Set([query.opponent1, query.opponent2].filter(isUuid))];
  const repo = await statistics();
  const [identities, options] = await Promise.all([
    repo.studyIdentities(ids),
    repo.options(),
  ]);
  const valid = ids.filter((id) =>
    identities.some((player) => player.id === id && !player.hero),
  );
  const subjects = ["hero", ...valid];
  const keys = ["hands", ...comparisonKeys] as const;
  const data = await repo.study(studyFilters(query), "player", subjects, keys);
  const groups = studyGroups(data, keys);
  const suggestions = options.players.slice(0, 150);
  const filteredOptions = [
    ...suggestions,
    ...identities.filter(
      (id) => !suggestions.some((player) => player.id === id.id),
    ),
  ];
  const mapped = await repo.studyIdentities(
    filteredOptions.map((player) => player.id),
  );
  const choices = mapped
    .filter((p) => !p.hero)
    .map((p) => [p.id, `${p.alias ?? p.source_key} · ${p.namespace}`] as const);
  const name = (id: string) =>
    id === "hero"
      ? "Hero"
      : (identities.find((p) => p.id === id)?.alias ??
        identities.find((p) => p.id === id)?.source_key ??
        "Historical player");
  const gameMix = (id: string) =>
    (groups.get(id)?.sample.modes ?? []).join(", ");
  const mixed = valid.some(
    (id) => gameMix(id) && gameMix("hero") && gameMix(id) !== gameMix("hero"),
  );
  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-4">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">
          Player comparison
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Compare historical tendencies under the same filters. Differences are
          descriptive and have no significance rating.
        </p>
      </header>
      <StudyNav path={path} query={query} />
      <StudyFilters
        path={path}
        query={{ ...query, player: undefined }}
        sessions={options.sessions.map((s) => [
          s.id,
          s.label ?? "Unnamed session",
        ])}
      >
        <Select
          name="opponent1"
          label="Historical player 1"
          value={valid[0]}
          options={choices}
          empty="Choose a player"
        />
        <Select
          name="opponent2"
          label="Historical player 2"
          value={valid[1]}
          options={choices}
          empty="Choose a player"
        />
      </StudyFilters>
      <SampleNote query={query} />
      {ids.length !== valid.length && (
        <p className="text-sm text-muted-foreground">
          One or more selected historical identities are unavailable.
        </p>
      )}
      {valid.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Choose a historical identity here or open an identity from the{" "}
          <Link
            className="text-primary underline"
            href={studyUrl("/players", query)}
          >
            player directory
          </Link>
          .
        </p>
      )}
      {mixed && (
        <p className="text-sm text-muted-foreground">
          The selected players have different game types in this sample. Apply a
          single game filter for a like-for-like comparison.
        </p>
      )}
      <StudyStatus status={data.status} />
      <Card className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th>Metric</th>
              {subjects.map((id) => (
                <th key={id} className="min-w-32">
                  <Link
                    className="text-primary underline"
                    href={studyUrl("/players/" + id, query, {
                      player: undefined,
                    })}
                  >
                    {name(id)}
                  </Link>
                  <p className="text-xs font-normal text-muted-foreground">
                    {(groups.get(id) ?? emptyGroup).recorded.toString()}{" "}
                    recorded ·{" "}
                    {(groups.get(id) ?? emptyGroup).eligible.toString()}{" "}
                    eligible
                  </p>
                  {gameMix(id) && (
                    <p className="text-xs font-normal capitalize text-muted-foreground">
                      {gameMix(id)}
                    </p>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Coverage</th>
              {subjects.map((id) => (
                <td key={id} className="text-xs text-muted-foreground">
                  {(groups.get(id) ?? emptyGroup).sample.coverage
                    .map((c) => `${coverageLabel[c.coverage]} ${c.count}`)
                    .join(" · ") || "No matching hands"}
                </td>
              ))}
            </tr>
            {comparisonKeys.map((key) => (
              <tr key={key} className="align-top">
                <th scope="row">{titleFor(key)}</th>
                {subjects.map((id) => (
                  <td key={id}>
                    <MetricDetails
                      showName={false}
                      result={groups
                        .get(id)
                        ?.metrics.find((metric) => metric.metric === key)}
                      query={query}
                      scope={{
                        player: id,
                        back: "compare",
                        opponent1: valid[0],
                        opponent2: valid[1],
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
