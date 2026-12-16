import { ranks, type Card } from "@/domain/poker/hand";
import { startingHand } from "@/domain/poker/statistics/starting-hand";
import { coreVersion } from "@/domain/poker/statistics/model";
import {
  advancedGroups,
  advancedKeys,
  advancedVersion,
} from "@/domain/poker/statistics/advanced-model";
import {
  aggregateReport,
  type ReportInput,
  type MetricResult,
  type StatisticsMetric,
} from "@/domain/poker/statistics/aggregate";
import { statsFilters, type StatsFilters } from "./filters";
import { isUuid } from "@/application/poker/imports/model";

export const studyCore = [
  "hands",
  "vpip",
  "pfr",
  "three_bet",
  "four_bet",
  "fold_to_three_bet",
  "af",
  "afq",
  "af_flop",
  "afq_flop",
  "af_turn",
  "afq_turn",
  "af_river",
  "afq_river",
  "net",
  "bb100",
  "average_net",
  "wins",
  "losses",
] as const;
export const profileKeys = [...studyCore, ...advancedKeys];
export const positionKeys = [
  "hands",
  "vpip",
  "pfr",
  "rfi",
  "three_bet",
  "cold_call",
  "steal_attempt",
  "net",
  "bb100",
] as const;
export const relativeKeys = [
  "position_af",
  "position_afq",
  "cbet_flop",
  "cbet_turn",
  "cbet_river",
  "fold_cbet_flop",
] as const;
export const comparisonKeys = [
  "vpip",
  "pfr",
  "three_bet",
  "four_bet",
  "fold_to_three_bet",
  "af",
  "afq",
  "rfi",
  "open_limp",
  "cold_call",
  "squeeze",
  "steal_attempt",
  "cbet_flop",
  "cbet_turn",
  "cbet_river",
  "fold_cbet_flop",
  "wtsd",
  "wsd",
  "wwsf",
] as const;
export const profileGroups = {
  "Core statistics": studyCore.slice(1, 8),
  "Advanced preflop": [
    ...advancedGroups["Advanced preflop"],
    ...advancedGroups["Steals and blind defense"],
  ],
  Postflop: [
    ...studyCore.slice(8, 14),
    ...advancedGroups["Continuation bets"],
    ...advancedGroups["Postflop tendencies"],
  ],
  Showdown: advancedGroups.Showdown,
  "Financial performance": [
    "net",
    "bb100",
    "average_net",
    "wins",
    "losses",
  ] as const,
};
export const matrixMetrics = {
  recorded: "Recorded hands",
  hands: "Eligible hands",
  vpip: "VPIP",
  pfr: "PFR",
  rfi: "RFI",
  three_bet: "3-bet",
  net: "Net result",
  bb100: "BB/100",
  wtsd: "Went to showdown",
} as const;
export type MatrixMetric = keyof typeof matrixMetrics;
const rankOrder = [...ranks].reverse();
export const matrix = rankOrder.flatMap((row, i) =>
  rankOrder.map(
    (col, j) =>
      startingHand((row + "s") as Card, (col + (i < j ? "s" : "h")) as Card)
        .className!,
  ),
);
const matrixClasses = new Set(matrix);
export const isClass = (value: unknown): value is string =>
  typeof value === "string" && matrixClasses.has(value);

export const positionsInOrder = [
  "UTG",
  "UTG+1",
  "UTG+2",
  "MP",
  "LJ",
  "HJ",
  "CO",
  "BTN",
  "SB",
  "BB",
  "BTN_SB",
  "unknown",
] as const;
export const positionNames: Record<string, string> = {
  UTG: "UTG · Early",
  "UTG+1": "UTG+1 · Early",
  "UTG+2": "UTG+2 · Early",
  MP: "MP · Middle",
  LJ: "LJ · Middle",
  HJ: "HJ · Late",
  CO: "Cutoff",
  BTN: "Button",
  SB: "Small blind",
  BB: "Big blind",
  BTN_SB: "Heads-up BTN/SB",
  ip: "In position",
  oop: "Out of position",
  first: "First to act",
  middle: "Middle to act",
  last: "Last to act",
  unknown: "Unknown",
};
export const shortName: Partial<Record<StatisticsMetric, string>> = {
  af: "AF",
  afq: "AFq",
  rfi: "RFI",
  position_af: "AF",
  position_afq: "AFq",
  steal_attempt: "Steal attempt",
  hands: "Eligible hands",
  net: "Net result",
  average_net: "Average result",
  wsd: "W$SD",
  wtsd: "WTSD",
  wwsf: "WWSF",
};
export const definition: Partial<Record<StatisticsMetric, string>> = {
  hands:
    "Recorded dealt-in player-hands with qualified evidence in the selected sample.",
  vpip: "Hands with a voluntary preflop contribution divided by hands with a known voluntary decision.",
  pfr: "Hands with a voluntary preflop raise divided by hands with a known legal raise opportunity.",
  three_bet:
    "Full 3-bets divided by player-hands with a legal 3-bet opportunity.",
  four_bet: "Full 4-bets by the opener divided by legal 4-bet opportunities.",
  fold_to_three_bet:
    "Folds divided by first decisions directly facing a full 3-bet.",
  af: "Postflop bets and raises divided by calls. Checks are excluded.",
  afq: "Bets and raises divided by bets, raises, calls and folds.",
  position_af:
    "Postflop bets and raises divided by calls within this action-position cohort.",
  position_afq:
    "Bets and raises divided by bets, raises, calls and folds in this action-position cohort.",
  rfi: "Raises before voluntary money enters divided by legal first-in raise decisions.",
  open_limp:
    "Full calls before voluntary money enters divided by unopened decisions with chips owed.",
  cold_call:
    "Calls divided by first decisions facing a current full raise without a prior voluntary contribution.",
  limp_call:
    "Calls divided by first decisions facing a raise after making a full-price limp.",
  limp_fold:
    "Folds divided by first decisions facing a raise after making a full-price limp.",
  limp_raise:
    "Raises divided by first decisions facing a raise after making a full-price limp.",
  fold_to_four_bet:
    "Folds divided by first decisions directly facing the full fourth betting level.",
  fold_check_raise:
    "Folds divided by first responses directly facing a check-raise on a street.",
  showdowns: "Count of hands with confirmed showdown participation.",
  won_showdown:
    "Count of confirmed showdowns with a positive observed pot award.",
  won_no_showdown: "Count of positive observed awards without showdown.",
  saw_flop: "Count of hands where the player is known to have seen the flop.",
  saw_turn: "Count of hands where the player is known to have seen the turn.",
  saw_river: "Count of hands where the player is known to have seen the river.",
  squeeze:
    "Full re-raises divided by legal decisions to re-raise an open after another player calls it.",
  steal_attempt:
    "Raises divided by unopened legal raise decisions from the cutoff, button, small blind or heads-up button.",
  steal_success:
    "Successful uncontested steals divided by attempts with known outcomes.",
  cbet_flop:
    "Opening flop bets by the final preflop aggressor divided by their legal opening decisions.",
  cbet_turn:
    "Opening turn bets divided by legal opening decisions in a continuing continuation-bet line.",
  cbet_river:
    "Opening river bets divided by legal opening decisions in a continuing continuation-bet line.",
  delayed_cbet_turn:
    "Turn bets by the preflop aggressor divided by legal turn opens after declining a flop continuation bet and checking through.",
  wtsd: "Confirmed showdowns divided by hands with a known showdown outcome where the player saw the flop.",
  wsd: "Positive pot awards divided by confirmed showdowns with a known award outcome.",
  wwsf: "Positive pot awards divided by hands with a known award outcome where the player saw the flop.",
  net: "Total reconciled awards and returns minus contributions. Cash currencies and tournament chip units stay separate.",
  bb100:
    "Exact cash net converted at each hand's big blind, per 100 eligible hands.",
  average_net:
    "Reconciled net divided by eligible hands in this currency or tournament unit.",
  wins: "Eligible reconciled hands with positive net.",
  losses: "Eligible reconciled hands with negative net.",
};
export function definitionFor(metric: StatisticsMetric, metricName: string) {
  if (definition[metric]) return definition[metric];
  if (
    metric.startsWith("fold_cbet") ||
    metric === "call_cbet" ||
    metric === "raise_cbet"
  )
    return `${metricName} uses directly faced continuation bets before any intervening raise.`;
  if (metric.includes("_steal"))
    return `${metricName} uses decisions directly facing the original steal price from the eligible blind.`;
  if (metric.startsWith("donk"))
    return "Bets before the previous street's closing aggressor acts, divided by qualifying unopened decisions.";
  if (metric.startsWith("probe"))
    return "Bets against the previous initiative holder after a checked-through street, divided by qualifying unopened decisions.";
  if (metric.startsWith("check_raise"))
    return "Raises after checking divided by first legally raisable responses to a wager on that street.";
  if (metric.endsWith("barrel"))
    return "Another opening bet divided by legal opening decisions after opening and closing the required consecutive prior streets.";
  return `${metricName} uses the observed qualifying ${metric.startsWith("af_") || metric.startsWith("afq_") ? "street actions" : "hands or decisions"} for the shown evidence version.`;
}

export type Query = Record<string, string | string[] | undefined>;
export type Dimension = "player" | "position" | "relative" | "starting";
export type GroupStatus = Record<
  | "recorded"
  | "known"
  | "partial"
  | "unknown"
  | "core_pending"
  | "core_failed"
  | "advanced_pending"
  | "advanced_failed",
  string
>;
export type StudyInput = {
  status: GroupStatus;
  units: string[];
  rows: {
    cohort: string;
    version: string;
    sample: ReportInput & { modes?: string[] };
  }[];
};
export type Group = {
  recorded: bigint;
  eligible: bigint;
  sample: ReportInput & { modes?: string[] };
  metrics: MetricResult[];
};
const emptySample: ReportInput = {
  recorded: "0",
  selected: "0",
  pending: "0",
  failed: "0",
  coverage: [],
  tallies: [],
  units: [],
};
export function studyGroups(
  data: StudyInput,
  keys: readonly StatisticsMetric[],
) {
  const groups = new Map<string, Group>();
  for (const row of data.rows) {
    const old = groups.get(row.cohort);
    const advanced = row.version === advancedVersion;
    const results = aggregateReport(
      row.sample,
      keys.filter((m) => advancedKeys.some((key) => key === m) === advanced),
      advanced ? advancedVersion : coreVersion,
    );
    groups.set(row.cohort, {
      recorded: BigInt(row.sample.recorded),
      eligible:
        results.find((r) => r.metric === "hands" || r.metric === "position_afq")
          ?.qualified ??
        old?.eligible ??
        0n,
      sample: advanced ? (old?.sample ?? row.sample) : row.sample,
      metrics: [...(old?.metrics ?? []), ...results],
    });
  }
  return groups;
}
export const emptyGroup: Group = {
  recorded: 0n,
  eligible: 0n,
  sample: emptySample,
  metrics: [],
};

export const selectedPlayer = (value: unknown) =>
  isUuid(value) ? value : "hero";
export const validUnit = (value: unknown) =>
  typeof value === "string" &&
  (/^[A-Z]{3}:[0-6]$/.test(value) ||
    (value.startsWith("chips:") && isUuid(value.slice(6))))
    ? value
    : undefined;
export const unitName = (unit: string) =>
  unit.startsWith("chips:")
    ? `Tournament chips · ${unit.slice(6, 14)}`
    : `${unit.split(":")[0]} cash · scale ${unit.split(":")[1]}`;
export function studyFilters(query: Query): StatsFilters {
  const filters = statsFilters(query);
  for (const key of [
    "player",
    "relative",
    "street",
    "stealPosition",
    "starting",
    "cardCoverage",
    "flopPlayers",
    "flopCohort",
    "flopPosition",
    "aggressor",
  ])
    delete filters[key];
  return filters;
}
export function parameters(query: Query) {
  const result: Record<string, string> = {};
  const filters = studyFilters(query);
  for (const key of Object.keys(filters)) {
    if (key === "through") result.to = String(query.to);
    else if (key === "from") result.from = String(query.from);
    else if (key === "scopeUnit") result.unit = filters.scopeUnit;
    else result[key] = filters[key];
  }
  if (query.scope === "1") result.scope = "1";
  if (isUuid(query.player)) result.player = query.player;
  return result;
}
export function studyUrl(
  path: string,
  query: Query = {},
  extra: Record<string, string | undefined> = {},
) {
  const values = { ...parameters(query), ...extra };
  const search = new URLSearchParams(
    Object.entries(values).filter((entry): entry is [string, string] =>
      Boolean(entry[1]),
    ),
  );
  return path + (search.size ? `?${search}` : "");
}
export function pageNumber(value: unknown) {
  return typeof value === "string" && /^\d{1,3}$/.test(value)
    ? Math.min(400, Math.max(1, Number(value)))
    : 1;
}
export const matrixMetric = (value: unknown): MatrixMetric =>
  typeof value === "string" && Object.hasOwn(matrixMetrics, value)
    ? (value as MatrixMetric)
    : "recorded";
export function direction(value: unknown) {
  return value === "asc" ? "asc" : "desc";
}
export function compareMetric(
  a: MetricResult | undefined,
  b: MetricResult | undefined,
  ascending: boolean,
) {
  if (!a?.value) return b?.value ? 1 : 0;
  if (!b?.value) return -1;
  const difference =
    a.value.numerator * b.value.denominator -
    b.value.numerator * a.value.denominator;
  return (
    (difference > 0n ? 1 : difference < 0n ? -1 : 0) * (ascending ? 1 : -1)
  );
}
