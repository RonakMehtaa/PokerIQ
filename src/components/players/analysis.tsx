import Link from "next/link";
import {
  frequencyLabel,
  countLabel,
  plainMetric,
  shortMetric,
} from "@/application/poker/statistics/presentation";
import { statsFilters } from "@/application/poker/statistics/filters";
import {
  definitionFor,
  positionNames,
  positionsInOrder,
  type Group,
  type Query,
} from "@/application/poker/statistics/study";
import { decimal, formatMetric } from "@/application/poker/statistics/format";
import {
  encounterTitles,
  metricFor,
  playerUrl,
  type Encounter,
} from "@/application/poker/statistics/player-analysis";
import { addFraction, fraction } from "@/domain/poker/statistics/model";
import { money } from "@/application/poker/finance/report";
import {
  statisticsDefinitions,
  type StatisticsMetric,
  type MetricResult,
} from "@/domain/poker/statistics/aggregate";
import type { PlayerEncounters } from "@/data/supabase/statistics-repository";
import {
  FrequencyBar,
  ReportPanel,
  reportLink,
  reportTable,
  tabStyle,
} from "@/components/statistics/report";

export const metricTitle = (key: StatisticsMetric) =>
  shortMetric[key] ?? statisticsDefinitions[key].title;

export function Measure({
  result,
  keyName,
  bar = false,
}: {
  result?: MetricResult;
  keyName: StatisticsMetric;
  bar?: boolean;
}) {
  const kind = statisticsDefinitions[keyName].kind;
  return (
    <div className="min-w-0">
      {bar && kind === "percent" ? (
        <FrequencyBar value={result} />
      ) : (
        <p className="font-semibold tabular-nums">
          {result?.value ? formatMetric(result) : "—"}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {result?.denominator
          ? kind === "percent"
            ? frequencyLabel(result) +
              (result.denominator < 20n ? " · Small sample" : "")
            : kind === "ratio"
              ? `${countLabel(result.numerator)} bets or raises / ${countLabel(result.denominator)} calls`
              : countLabel(result.qualified) + " covered"
          : kind === "ratio" && result?.opportunities
            ? countLabel(result.numerator) + " bets or raises · 0 calls"
            : "0 eligible"}
      </p>
    </div>
  );
}

export function DetailGroups({
  groups,
  report,
  evidence,
}: {
  groups: Record<string, readonly StatisticsMetric[]>;
  report: Group;
  evidence: (metric: StatisticsMetric) => string;
}) {
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      {Object.entries(groups).map(([label, keys]) => (
        <ReportPanel title={label} key={label}>
          <table className={reportTable}>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Observed evidence</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key}>
                  <td>
                    <Link href={evidence(key)} className={reportLink}>
                      {metricTitle(key)}
                    </Link>
                    <details className="text-xs text-muted-foreground">
                      <summary className="cursor-pointer">Definition</summary>
                      <p>{definitionFor(key, metricTitle(key))}</p>
                    </details>
                  </td>
                  <td>
                    <Measure
                      keyName={key}
                      result={metricFor(report, key)}
                      bar
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ReportPanel>
      ))}
    </div>
  );
}

export function PlayerCards({
  report,
  keys,
  evidence,
}: {
  report: Group;
  keys: readonly StatisticsMetric[];
  evidence: (metric: StatisticsMetric) => string;
}) {
  return (
    <section
      aria-label="Player summary metrics"
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5"
    >
      {keys.map((key) => (
        <Link
          key={key}
          href={evidence(key)}
          className="rounded-lg border border-border bg-card px-3 py-2.5 hover:border-primary/50"
        >
          <h2 className="text-sm font-semibold text-primary">
            {metricTitle(key)}
          </h2>
          {plainMetric[key] && (
            <p className="text-xs text-muted-foreground">{plainMetric[key]}</p>
          )}
          <div className="mt-1">
            <Measure keyName={key} result={metricFor(report, key)} />
          </div>
        </Link>
      ))}
    </section>
  );
}

export function PositionTable({
  groups,
  evidence,
}: {
  groups: Map<string, Group>;
  evidence: (metric: StatisticsMetric, position: string) => string;
}) {
  return (
    <ReportPanel title="Preflop decisions by seat">
      <div className="overflow-x-auto">
        <table className={reportTable}>
          <thead>
            <tr>
              <th>Position</th>
              <th>Hands</th>
              {(["vpip", "pfr", "rfi", "cold_call", "three_bet"] as const).map(
                (key) => (
                  <th key={key}>{metricTitle(key)}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {positionsInOrder
              .filter((key) => groups.has(key))
              .map((position) => {
                const row = groups.get(position);
                return (
                  <tr key={position}>
                    <td>{positionNames[position]}</td>
                    <td>{countLabel(row?.recorded ?? 0n)}</td>
                    {(
                      ["vpip", "pfr", "rfi", "cold_call", "three_bet"] as const
                    ).map((key) => (
                      <td key={key}>
                        <Link
                          className={reportLink}
                          href={evidence(key, position)}
                        >
                          <Measure keyName={key} result={metricFor(row, key)} />
                        </Link>
                      </td>
                    ))}
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </ReportPanel>
  );
}

export function Encounters({
  data,
  path,
  query,
  bucket,
  handList,
}: {
  data: PlayerEncounters;
  path: string;
  query: Query;
  bucket: Encounter;
  handList: string;
}) {
  function bb(row: PlayerEncounters["financial"][number], perHundred = false) {
    if (!row.bb_hands) return "—";
    const total = row.bb_groups.reduce(
      (sum, block) =>
        addFraction(sum, fraction(BigInt(block.net), BigInt(block.blind))),
      fraction(0n, 1n),
    );
    return perHundred
      ? decimal(
          fraction(total.numerator, total.denominator * BigInt(row.bb_hands)),
          2,
          100n,
        )
      : decimal(total, 2);
  }
  return (
    <>
      <ReportPanel
        title="Historical encounters with hero"
        action={
          <Link href={handList} className={reportLink + " text-xs"}>
            Browse recorded hands
          </Link>
        }
      >
        <div className="space-y-2 px-3.5 pb-3 text-sm text-muted-foreground">
          <p>
            Each row counts completed hands. A shared pot requires known
            eligibility for both seats. If a hand has both types of shared pot,
            the larger field determines its classification.
          </p>
          <p>
            Financial results are hero’s full reconciled hand results in each
            sample, including any multiway or side-pot action.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className={reportTable}>
            <thead>
              <tr>
                <th>Encounter sample</th>
                <th>Hands</th>
                <th>Hero net / financial coverage</th>
                <th>Net BB</th>
                <th>BB/100</th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(encounterTitles) as Encounter[]).map((key) => {
                const count =
                  data.summary.find((item) => item.bucket === key)?.hands ?? 0;
                const financial = data.financial.filter(
                  (item) => item.bucket === key,
                );
                return (
                  <tr key={key}>
                    <td>
                      <Link
                        className={reportLink}
                        aria-current={key === bucket ? "true" : undefined}
                        href={
                          playerUrl(path, query, {
                            tab: "encounters",
                            bucket: key,
                          }) + "#encounter-hands"
                        }
                      >
                        {encounterTitles[key]}
                      </Link>
                    </td>
                    <td>{countLabel(String(count))}</td>
                    <td>
                      {financial.length
                        ? financial.map((row) => (
                            <p key={row.unit}>
                              {money(row.net, row.unit)}{" "}
                              <span className="text-xs text-muted-foreground">
                                · {row.reconciled} reconciled
                              </span>
                            </p>
                          ))
                        : "—"}
                    </td>
                    <td>
                      {financial.length
                        ? financial.map((row) => (
                            <p key={row.unit}>{bb(row)}</p>
                          ))
                        : "—"}
                    </td>
                    <td>
                      {financial.length
                        ? financial.map((row) => (
                            <p key={row.unit}>{bb(row, true)}</p>
                          ))
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-3.5 py-2 text-xs text-muted-foreground">
          Voluntary entry and showdown require positive existing evidence.
          Unknown pot eligibility and missing results are excluded from those
          fields. Cash big blinds are calculated within each currency using each
          hand’s blind.
        </p>
      </ReportPanel>
      <section id="encounter-hands" className="scroll-mt-20">
        <ReportPanel title={encounterTitles[bucket] + " · Recent examples"}>
          {data.examples.length ? (
            <ul className="grid gap-2 px-3.5 pb-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.examples.map((item) => (
                <li key={item.hand_id}>
                  <Link
                    className={reportLink}
                    href={
                      "/hand-history/" +
                      item.hand_id +
                      "?revision=" +
                      item.revision_id
                    }
                  >
                    {item.native_hand_id ?? item.hand_id.slice(0, 8)}
                  </Link>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {item.occurred_at?.slice(0, 10) ?? "Date unknown"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3.5 pb-3 text-sm text-muted-foreground">
              No hands with verified evidence for this encounter sample.
            </p>
          )}
        </ReportPanel>
      </section>
    </>
  );
}

export function PostflopContexts({
  path,
  query,
  street,
}: {
  path: string;
  query: Query;
  street: "flop" | "turn" | "river";
}) {
  const filters = statsFilters(query);
  return (
    <nav
      aria-label="Postflop contexts"
      className="flex flex-wrap items-center gap-1 text-sm"
    >
      {(
        [
          ["relative", "ip", "In position"],
          ["relative", "oop", "Out of position"],
          ["flopCohort", "heads_up", "Heads-up flop"],
          ["flopCohort", "multiway", "Multiway flop"],
          ["pot", "single_raised", "Single-raised"],
          ["pot", "three_bet", "Three-bet pot"],
        ] as const
      ).map(([key, value, label]) => (
        <Link
          key={value}
          href={playerUrl(path, query, {
            tab: street,
            [key]: filters[key] === value ? undefined : value,
          })}
          className={tabStyle(filters[key] === value)}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
