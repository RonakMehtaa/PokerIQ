import Link from "next/link";
import { playerLabel } from "@/application/poker/player-label";
import { isUuid } from "@/application/poker/imports/model";
import { statistics } from "@/application/poker/statistics/http";
import {
  comparisonKeys,
  emptyGroup,
  studyGroups,
  type Query,
} from "@/application/poker/statistics/study";
import {
  metricFor,
  playerScope,
  playerUrl,
  reliableSourceLabel,
} from "@/application/poker/statistics/player-analysis";
import { countLabel } from "@/application/poker/statistics/presentation";
import { AnalyticalHeader, ScopeControls } from "@/components/analytics/scope";
import { Measure, metricTitle } from "@/components/players/analysis";
import {
  ReportPanel,
  reportLink,
  reportTable,
} from "@/components/statistics/report";
import { inputClass, Select } from "@/components/study/shared";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Player comparison" };
const path = "/players/compare";
const keys = [
  "hands",
  ...new Set([...comparisonKeys, "fold_to_three_bet"] as const),
] as const;
const displayed = [
  "vpip",
  "pfr",
  "three_bet",
  "rfi",
  "fold_to_three_bet",
  "cbet_flop",
  "cbet_turn",
  "cbet_river",
  "af",
  "afq",
  "wtsd",
  "wsd",
  "wwsf",
] as const;

export default async function Comparison({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const ids = [...new Set([query.opponent1, query.opponent2].filter(isUuid))];
  const hero = query.hero !== "0";
  const nameSearch =
    typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const { params, filters } = playerScope(query);
  const repo = await statistics();
  const [identities, options, suggested] = await Promise.all([
    repo.studyIdentities(ids),
    repo.analyticalOptions(),
    repo.playerDirectory(filters, nameSearch, "opponent", "hands", 0, 0),
  ]);
  const valid = ids.filter((key) =>
    identities.some(
      (i) => i.id === key && !i.hero && reliableSourceLabel(i.source_key),
    ),
  );
  const subjects = [...(hero ? ["hero"] : []), ...valid];
  const choices = new Map(
    suggested.rows
      .slice(0, 25)
      .map((i) => [i.player_id, `${playerLabel(i)} · ${i.namespace}`]),
  );
  identities
    .filter((i) => valid.includes(i.id))
    .forEach((i) => choices.set(i.id, `${playerLabel(i)} · ${i.namespace}`));
  const optionsList = [...choices];
  const data = subjects.length
    ? await repo.study(filters, "player", subjects, keys)
    : null;
  const groups = data ? studyGroups(data, keys) : new Map();
  const view = {
    opponent1: valid[0],
    opponent2: valid[1],
    hero: hero ? "1" : "0",
    q: nameSearch,
  };
  const name = (id: string) => {
    if (id === "hero") return "Hero";
    const identity = identities.find((player) => player.id === id);
    return identity ? playerLabel(identity) : "Historical player";
  };
  return (
    <div className="mx-auto max-w-[1450px] min-w-0 space-y-3.5">
      <AnalyticalHeader
        title="Player comparison"
        description="Compare eligible decisions under a shared historical scope."
        action={
          <Link
            href={playerUrl("/players", query)}
            className={buttonVariants("outline", "min-h-9")}
          >
            Player directory
          </Link>
        }
      />
      <form
        action={path}
        className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-card p-3"
      >
        {Object.entries({ ...params, scope: "1" }).map(([key, value]) => (
          <input type="hidden" name={key} value={value} key={key} />
        ))}
        <label className="grid gap-1 text-xs">
          Find players
          <input
            name="q"
            defaultValue={nameSearch}
            className={inputClass}
            maxLength={100}
          />
        </label>
        <Select
          name="opponent1"
          label="Historical player 1"
          value={valid[0]}
          options={optionsList}
          empty="Choose a player"
        />
        <Select
          name="opponent2"
          label="Historical player 2"
          value={valid[1]}
          options={optionsList}
          empty="Choose a player"
        />
        <Select
          name="hero"
          label="Hero"
          value={hero ? "1" : "0"}
          options={[
            ["1", "Include hero"],
            ["0", "Hide hero"],
          ]}
          empty="Include hero"
        />
        <button className={buttonVariants("default", "min-h-9")} type="submit">
          Update comparison
        </button>
      </form>
      <ScopeControls
        hidePlayer
        showTableSize
        path={path}
        query={params}
        options={options}
        units={data?.units ?? []}
        view={view}
      />
      {ids.length !== valid.length && (
        <p className="text-sm text-muted-foreground">
          One or more selected source identities are unavailable for comparison.
        </p>
      )}
      {valid.length === 0 ? (
        <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">
          Choose a historical player to start a comparison.
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Apply the same game, stake and table-size filters to improve
            comparability. Rates remain descriptive when samples or game mixes
            differ.
          </p>
          <ReportPanel title="Observed rates and opportunity counts">
            <div className="overflow-x-auto">
              <table className={reportTable}>
                <thead>
                  <tr>
                    <th>Metric</th>
                    {subjects.map((id) => {
                      const group = groups.get(id) ?? emptyGroup;
                      const advanced = data?.rows.find(
                        (row) =>
                          row.cohort === id &&
                          row.version === "advanced-nlhe-1",
                      )?.sample;
                      const incomplete = advanced
                        ? BigInt(advanced.pending) + BigInt(advanced.failed)
                        : 0n;
                      return (
                        <th key={id} className="min-w-32">
                          <Link
                            href={playerUrl("/players/" + id, query)}
                            className={reportLink}
                          >
                            {name(id)}
                          </Link>
                          <p className="text-xs font-normal text-muted-foreground">
                            {countLabel(group.recorded)} observed ·{" "}
                            {countLabel(group.eligible)} core eligible
                          </p>
                          <p className="text-xs font-normal text-muted-foreground">
                            {group.sample.modes?.join(", ")}
                            {incomplete > 0n
                              ? ` · Advanced stats incomplete on ${countLabel(incomplete)} hands`
                              : ""}
                          </p>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {displayed.map((key) => (
                    <tr key={key}>
                      <td className="font-medium">{metricTitle(key)}</td>
                      {subjects.map((id) => (
                        <td key={id}>
                          <Measure
                            result={metricFor(groups.get(id), key)}
                            keyName={key}
                            bar
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ReportPanel>
        </>
      )}
    </div>
  );
}
