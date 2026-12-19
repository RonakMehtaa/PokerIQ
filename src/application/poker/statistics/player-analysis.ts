import { isUuid } from "@/application/poker/imports/model";
import {
  analyticalScope,
  analyticalUrl,
} from "@/application/poker/analytics/scope";
import type {
  StatisticsMetric,
  MetricResult,
} from "@/domain/poker/statistics/aggregate";
import { decimal } from "./format";
import { countLabel, frequencyLabel } from "./presentation";
import { positionNames, type Group, type Query } from "./study";

export const playerMetric = {
  vpip: "VPIP",
  pfr: "PFR",
  three_bet: "3-bet",
  fold_to_three_bet: "Fold to 3-bet",
  cbet_flop: "Flop c-bet",
  af: "AF",
  wtsd: "WTSD",
  wsd: "W$SD",
} as const;
export type PlayerRate = keyof typeof playerMetric;
export const playerSummary = [
  "vpip",
  "pfr",
  "three_bet",
  "fold_to_three_bet",
  "cbet_flop",
  "af",
  "afq",
  "wtsd",
  "wsd",
  "wwsf",
] as const;
export const minPresets = [25, 50, 100, 250, 500];
export const encounterTitles = {
  table: "Dealt in at the same table",
  voluntary: "Both voluntarily entered",
  shared: "Shared an eligible pot",
  heads_up: "Heads-up contested pots",
  multiway: "Multiway contested pots",
  showdown: "Both reached showdown in a shared-pot hand",
} as const;
export type Encounter = keyof typeof encounterTitles;

export function reliableSourceLabel(value: string) {
  const label = value.trim();
  return (
    Boolean(label) &&
    !/^(anonymous|anon|unknown|hidden|masked|player|seat|opponent)([ _#-]*[0-9]+)?$/i.test(
      label,
    ) &&
    !/[*]{2,}|^[?]+$/.test(label)
  );
}

export function playerScope(query: Query) {
  const scope = analyticalScope(query);
  if (isUuid(scope.filters.player))
    scope.filters.heroIdentity = scope.filters.player;
  delete scope.filters.player;
  return scope;
}
export const playerUrl = (
  path: string,
  query: Query,
  extra: Record<string, string | undefined> = {},
) => analyticalUrl(path, query, extra);
export const metricFor = (group: Group | undefined, metric: StatisticsMetric) =>
  group?.metrics.find((result) => result.metric === metric);

export function playerTendencies(group: Group, positions: Map<string, Group>) {
  const result: string[] = [];
  const vpip = metricFor(group, "vpip"),
    pfr = metricFor(group, "pfr");
  const ratio = (m: MetricResult) => decimal(m.value, 1, 100n) + "%";
  if (vpip?.value && pfr?.value)
    result.push(
      `Voluntarily entered ${ratio(vpip)} of eligible hands (${frequencyLabel(vpip)}) and raised preflop in ${ratio(pfr)} (${frequencyLabel(pfr)}).`,
    );
  const rates = [...positions.entries()]
    .filter(([seat]) => seat !== "unknown" && seat !== "BTN_SB")
    .flatMap(([seat, g]) => {
      const metric = metricFor(g, "pfr");
      return metric?.value ? [{ seat, metric }] : [];
    });
  const compare = (a: MetricResult, b: MetricResult) =>
    a.numerator * b.denominator - b.numerator * a.denominator;
  if (rates.length > 1) {
    const best = rates.reduce((a, b) =>
      compare(b.metric, a.metric) > 0n ? b : a,
    );
    const lowest = rates.reduce((a, b) =>
      compare(b.metric, a.metric) < 0n ? b : a,
    );
    if (compare(best.metric, lowest.metric) > 0n)
      result.push(
        `Raised from ${positionNames[best.seat]} in ${frequencyLabel(best.metric)} eligible hands, compared with ${frequencyLabel(lowest.metric)} from ${positionNames[lowest.seat]}.`,
      );
  }
  const af = metricFor(group, "af");
  if (af?.opportunities)
    result.push(
      `Recorded ${countLabel(af.numerator)} postflop bets or raises and ${countLabel(af.denominator)} calls.`,
    );
  const fold = metricFor(group, "fold_cbet_flop");
  if (fold?.value && result.length < 4)
    result.push(
      `Folded to a flop continuation bet ${frequencyLabel(fold)} times (${ratio(fold)}).`,
    );
  return result;
}
