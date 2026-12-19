import Link from "next/link";
import { playerLabel } from "@/application/poker/player-label";
import { notFound } from "next/navigation";
import { isUuid } from "@/application/poker/imports/model";
import { statistics } from "@/application/poker/statistics/http";
import {
  preflopGroups,
  streetMetrics,
} from "@/application/poker/analytics/metrics";
import {
  encounterTitles,
  metricFor,
  playerScope,
  playerSummary,
  playerTendencies,
  playerUrl,
  reliableSourceLabel,
  type Encounter,
} from "@/application/poker/statistics/player-analysis";
import {
  emptyGroup,
  isClass,
  matrix,
  positionNames,
  positionsInOrder,
  profileKeys,
  studyGroups,
  type Query,
} from "@/application/poker/statistics/study";
import { countLabel } from "@/application/poker/statistics/presentation";
import { AnalyticalHeader, ScopeControls } from "@/components/analytics/scope";
import { ContinueEvidence } from "@/components/analytics/readiness";
import {
  PositionChart,
  ReportPanel,
  reportLink,
  tabStyle,
  reportTable,
} from "@/components/statistics/report";
import {
  DetailGroups,
  Encounters,
  Measure,
  PlayerCards,
  PositionTable,
  PostflopContexts,
  metricTitle,
} from "@/components/players/analysis";
import { StartingMatrix } from "@/components/study/matrix";
import { buttonVariants } from "@/components/ui/button";
import type { StatisticsMetric } from "@/domain/poker/statistics/aggregate";

export const metadata = { title: "Player profile" };
const positionKeys = [
  "hands",
  "vpip",
  "pfr",
  "rfi",
  "cold_call",
  "three_bet",
] as const;
const cardKeys = [
  "hands",
  "vpip",
  "pfr",
  "rfi",
  "cold_call",
  "wtsd",
  "showdowns",
] as const;
const tabs = {
  summary: "Summary",
  preflop: "Preflop",
  flop: "Postflop",
  turn: "Turn",
  river: "River",
  encounters: "Encounters",
  cards: "Revealed cards",
} as const;

export default async function Profile({
  params,
  searchParams,
}: {
  params: Promise<{ player: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ player }, raw] = await Promise.all([params, searchParams]);
  if (player !== "hero" && !isUuid(player)) notFound();
  const path = "/players/" + player;
  const tab =
    typeof raw.tab === "string" && Object.hasOwn(tabs, raw.tab)
      ? (raw.tab as keyof typeof tabs)
      : "summary";
  const street =
    tab === "flop" || tab === "turn" || tab === "river" ? tab : undefined;
  const { params: scope, filters } = playerScope(raw);
  delete filters.street;
  const summaryFilters = { ...filters };
  if (!street) delete summaryFilters.relative;
  if (tab === "preflop" && filters.stealPosition)
    delete summaryFilters.stealPosition;
  const streetFilters = street ? { ...filters, street } : summaryFilters;
  const className = isClass(raw.cell) ? raw.cell : undefined;
  const bucket =
    typeof raw.bucket === "string" && Object.hasOwn(encounterTitles, raw.bucket)
      ? (raw.bucket as Encounter)
      : "table";
  const repo = await statistics();
  const metrics = street
    ? Object.values(streetMetrics(street, Boolean(filters.relative))).flat()
    : ([...profileKeys, "showdowns"] as const);
  const showdownKeys = ["wtsd", "wsd", "wwsf"] as const;
  const handContext = { ...summaryFilters };
  delete handContext.relative;
  const [
    identities,
    data,
    options,
    position,
    relative,
    encounters,
    cards,
    cardPositions,
    blind,
    showdowns,
  ] = await Promise.all([
    repo.studyIdentities(player === "hero" ? [] : [player]),
    repo.study(streetFilters, "player", [player], metrics),
    repo.analyticalOptions(),
    tab === "summary" || tab === "preflop"
      ? repo.study(summaryFilters, "position", [player], positionKeys)
      : null,
    street && !filters.relative
      ? repo.study(
          { ...streetFilters, flopCohort: filters.flopCohort ?? "heads_up" },
          "relative",
          [player],
          [`cbet_${street}`, `fold_cbet_${street}`, "position_afq"],
        )
      : null,
    tab === "encounters" && player !== "hero"
      ? repo.playerEncounters(summaryFilters, player, bucket)
      : null,
    tab === "cards"
      ? repo.study(summaryFilters, "starting", [player], cardKeys)
      : null,
    tab === "cards" && className
      ? repo.study(
          { ...summaryFilters, starting: className },
          "position",
          [player],
          cardKeys,
        )
      : null,
    tab === "preflop" && filters.stealPosition
      ? repo.study(
          { ...summaryFilters, stealPosition: filters.stealPosition },
          "player",
          [player],
          preflopGroups["Blind play"],
        )
      : null,
    street ? repo.study(handContext, "player", [player], showdownKeys) : null,
  ]);
  const showdownGroup = showdowns
    ? studyGroups(showdowns, showdownKeys).get(player)
    : undefined;
  const identity = identities[0];
  if (
    player !== "hero" &&
    (!identity || (!identity.hero && !reliableSourceLabel(identity.source_key)))
  )
    notFound();
  const name = identity ? playerLabel(identity) : "Hero profile";
  const designation = identity
    ? `${identity.hero ? "Hero identity" : "Historical opponent"} · ${identity.namespace} · Source-scoped name`
    : "Your recognized hero seats across recorded sources";
  const report = studyGroups(data, metrics).get(player) ?? emptyGroup;
  const blindGroup = blind
    ? studyGroups(blind, preflopGroups["Blind play"]).get(player)
    : undefined;
  const positioned = position ? studyGroups(position, positionKeys) : new Map();
  const positionRows = positionsInOrder.flatMap((key) =>
    positioned.has(key) ? [[key, positioned.get(key)!] as const] : [],
  );
  const classes = cards ? studyGroups(cards, cardKeys) : new Map();
  const selectedCard = className ? classes.get(className) : undefined;
  const revealPositions = cardPositions
    ? studyGroups(cardPositions, cardKeys)
    : new Map();
  const studyHref = (extra: Record<string, string | undefined>) =>
    playerUrl("/players/hands", raw, {
      player: player === "hero" ? undefined : player,
      back: "profile",
      ...extra,
    });
  const evidence = (metric: StatisticsMetric, seat?: string) =>
    studyHref({
      metric,
      position: seat ?? scope.position,
      street: street,
      stealPosition:
        tab === "preflop" &&
        preflopGroups["Blind play"].some((key) => key === metric)
          ? scope.stealPosition
          : undefined,
    });
  const primary = (
    ["summary", "preflop", "flop", "encounters", "cards"] as const
  ).filter((key) => key !== "encounters" || (identity && !identity.hero));
  const observations = playerTendencies(report, positioned);
  const dataPending =
    Number(data.status.core_pending) +
      Number(data.status.advanced_pending) +
      Number(data.status.core_failed) +
      Number(data.status.advanced_failed) >
    0;
  const tabHref = (id: keyof typeof tabs) =>
    playerUrl(path, raw, {
      tab: id,
      street: undefined,
      relative: ["flop", "turn", "river"].includes(id)
        ? scope.relative
        : undefined,
      stealPosition: id === "preflop" ? scope.stealPosition : undefined,
    });
  const relativeRows = relative
    ? studyGroups(relative, [
        `cbet_${street!}`,
        `fold_cbet_${street!}`,
        "position_afq",
      ])
    : null;
  return (
    <div className="mx-auto max-w-[1500px] min-w-0 space-y-3.5">
      <AnalyticalHeader
        title={name}
        description={designation}
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href={playerUrl("/players", raw)}
              className={buttonVariants("outline", "min-h-9")}
            >
              Player directory
            </Link>
            {identity && !identity.hero && (
              <Link
                href={playerUrl("/players/compare", raw, {
                  opponent1: identity.id,
                })}
                className={buttonVariants("outline", "min-h-9")}
              >
                Compare with hero
              </Link>
            )}
          </div>
        }
      />
      <ScopeControls
        hidePlayer
        showTableSize
        path={path}
        query={scope}
        options={options}
        units={data.units}
        view={{ tab, cell: className }}
        allowStealPosition={tab === "preflop"}
      />
      <section
        aria-label="Player evidence readiness"
        className="flex flex-wrap justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm"
      >
        <p>
          <strong>
            {countLabel(report.recorded)} observed{" "}
            {report.recorded === 1n ? "hand" : "hands"}
          </strong>
          <span className="text-muted-foreground">
            {report.sample.modes?.length
              ? " · " + report.sample.modes.join(", ")
              : ""}
            {dataPending
              ? ` · Core ${data.status.core_pending} pending / ${data.status.core_failed} failed · Advanced ${data.status.advanced_pending} pending / ${data.status.advanced_failed} failed`
              : report.recorded > 0n
                ? " · Current evidence"
                : ""}
          </span>
        </p>
        {dataPending && <ContinueEvidence batch={scope.batch} />}
        <Link className={reportLink} href={studyHref({})}>
          Browse supporting hands
        </Link>
      </section>
      <nav
        aria-label="Player profile views"
        className="flex flex-wrap gap-1 border-b border-border pb-2"
      >
        {primary.map((id) => (
          <Link
            key={id}
            className={tabStyle(
              id === tab || (id === "flop" && Boolean(street)),
            )}
            aria-current={
              id === tab || (id === "flop" && street) ? "page" : undefined
            }
            href={tabHref(id)}
          >
            {tabs[id]}
          </Link>
        ))}
      </nav>
      {report.recorded === 0n && (
        <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
          No observed hands match these filters.
        </p>
      )}
      {tab === "summary" && report.recorded > 0n && (
        <>
          <PlayerCards
            report={report}
            keys={playerSummary}
            evidence={evidence}
          />
          <div className="grid gap-3 lg:grid-cols-2">
            <PositionChart rows={positionRows} href={evidence} />
            <ReportPanel title="Observed tendencies">
              <ul className="space-y-2 px-3.5 pb-3 text-sm text-muted-foreground">
                {observations.map((line) => (
                  <li key={line}>{line}</li>
                ))}
                {!observations.length && (
                  <li>
                    More eligible decisions are needed for these summaries.
                  </li>
                )}
                {report.recorded < 20n && (
                  <li>
                    Small sample. These counts describe only the observed
                    decisions.
                  </li>
                )}
              </ul>
            </ReportPanel>
          </div>
        </>
      )}
      {tab === "preflop" && (
        <>
          <PositionChart rows={positionRows} href={evidence} />
          <PositionTable groups={positioned} evidence={evidence} />
          <p className="text-xs text-muted-foreground">
            Steal opener applies to blind and steal metrics. Position and
            effective stack apply through Scope. Action rates include eligible
            hands with hidden cards.
          </p>
          <DetailGroups
            groups={preflopGroups}
            report={
              blindGroup
                ? {
                    ...report,
                    metrics: report.metrics.map(
                      (value) => metricFor(blindGroup, value.metric) ?? value,
                    ),
                  }
                : report
            }
            evidence={evidence}
          />
        </>
      )}
      {street && (
        <>
          <nav aria-label="Postflop street" className="flex gap-1">
            {(["flop", "turn", "river"] as const).map((id) => (
              <Link
                key={id}
                className={tabStyle(street === id)}
                aria-current={street === id ? "page" : undefined}
                href={tabHref(id)}
              >
                {id[0].toUpperCase() + id.slice(1)}
              </Link>
            ))}
          </nav>
          <PostflopContexts query={raw} path={path} street={street} />
          {relativeRows &&
            !["multiway", "no_flop", "unknown"].includes(
              filters.flopCohort ?? "",
            ) && (
              <ReportPanel title="Postflop action position · Heads-up flops">
                <div className="overflow-x-auto">
                  <table className={reportTable}>
                    <thead>
                      <tr>
                        <th>Position</th>
                        <th>Continuation bet</th>
                        <th>Fold to c-bet</th>
                        <th>Aggression frequency</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(["ip", "oop"] as const).map((id) => (
                        <tr key={id}>
                          <td>{positionNames[id]}</td>
                          {(
                            [
                              `cbet_${street}`,
                              `fold_cbet_${street}`,
                              "position_afq",
                            ] as const
                          ).map((key) => (
                            <td key={key}>
                              <Measure
                                result={metricFor(relativeRows.get(id), key)}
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
                <p className="px-3.5 py-2 text-xs text-muted-foreground">
                  Each rate uses its own qualifying decision. The
                  action-position chart is restricted to hands that reached the
                  flop heads-up.
                </p>
              </ReportPanel>
            )}
          {showdownGroup && (
            <ReportPanel title="Showdown in this hand sample">
              <div className="grid gap-2 px-3.5 pb-3 sm:grid-cols-3">
                {showdownKeys.map((key) => (
                  <div key={key}>
                    <p className="text-sm font-medium">{metricTitle(key)}</p>
                    <Measure
                      keyName={key}
                      result={metricFor(showdownGroup, key)}
                      bar
                    />
                  </div>
                ))}
              </div>
              <p className="px-3.5 pb-2 text-xs text-muted-foreground">
                Uses the hand filters. Action position applies only to street
                decisions.
              </p>
            </ReportPanel>
          )}
          <DetailGroups
            groups={streetMetrics(street, Boolean(filters.relative))}
            report={report}
            evidence={evidence}
          />
        </>
      )}
      {encounters && (
        <Encounters
          data={encounters}
          path={path}
          query={raw}
          bucket={bucket}
          handList={studyHref({})}
        />
      )}
      {cards && (
        <>
          <ReportPanel
            title="Revealed starting hands"
            action={
              <span className="text-xs text-muted-foreground">
                {countLabel(cards.status.known)} known /{" "}
                {countLabel(cards.status.recorded)} observed
              </span>
            }
          >
            <p className="px-3.5 pb-3 text-sm text-muted-foreground">
              This matrix contains observed hole cards. Revealed hands are a
              selected sample and do not establish a complete starting-hand
              range.
            </p>
          </ReportPanel>
          <StartingMatrix
            selected={className}
            scrollOnSelect
            cells={matrix.map((name) => {
              const recorded = classes.get(name)?.recorded;
              return {
                name,
                value: recorded ? countLabel(recorded) : "·",
                style: recorded
                  ? "bg-primary/15"
                  : "bg-muted/25 text-muted-foreground",
                sample: "",
                spoken: `${name}, ${recorded ? countLabel(recorded) + " observed" : "unobserved"}`,
                href:
                  playerUrl(path, raw, { tab: "cards", cell: name }) +
                  "#revealed-class",
              };
            })}
          />
          {className && (
            <section id="revealed-class" className="scroll-mt-20">
              <ReportPanel
                title={
                  className +
                  " · " +
                  countLabel(selectedCard?.recorded ?? 0n) +
                  " revealed"
                }
                action={
                  <Link
                    className={reportLink + " text-xs"}
                    href={studyHref({ starting: className })}
                  >
                    Supporting hands
                  </Link>
                }
              >
                <div className="grid gap-2 p-3 sm:grid-cols-5">
                  {(["vpip", "pfr", "rfi", "cold_call", "wtsd"] as const).map(
                    (key) => (
                      <div key={key}>
                        <p className="text-sm font-semibold">
                          {metricTitle(key)}
                        </p>
                        <Measure
                          keyName={key}
                          result={metricFor(selectedCard, key)}
                        />
                      </div>
                    ),
                  )}
                </div>
                <p className="px-3.5 pb-2 text-xs text-muted-foreground">
                  {positionsInOrder
                    .filter((pos) => revealPositions.has(pos))
                    .map(
                      (pos) =>
                        positionNames[pos] +
                        " " +
                        countLabel(revealPositions.get(pos)!.recorded),
                    )
                    .join(" · ") || "No observed seat positions."}
                </p>
              </ReportPanel>
            </section>
          )}
        </>
      )}
      <details className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer">
          Evidence definitions and sample details
        </summary>
        <p className="mt-2">
          Rates use weighted eligible opportunities. Rows with no opportunities
          remain unavailable. Zero means an eligible sample with no successes.
          Source namespaces identify recorded labels, and selecting a shared
          scope makes comparisons easier to interpret.
        </p>
        <p className="mt-1">
          {report.sample.coverage
            .map(
              (entry) =>
                entry.coverage.replaceAll("_", " ") + " " + entry.count,
            )
            .join(" · ")}
        </p>
        <div className="mt-2 flex gap-4">
          <Link
            className={reportLink}
            href={playerUrl("/reports/positions", raw, {
              player: player === "hero" ? undefined : player,
            })}
          >
            Positions
          </Link>
          <Link
            className={reportLink}
            href={playerUrl("/reports/starting-hands", raw, {
              player: player === "hero" ? undefined : player,
            })}
          >
            Starting hands
          </Link>
        </div>
      </details>
    </div>
  );
}
