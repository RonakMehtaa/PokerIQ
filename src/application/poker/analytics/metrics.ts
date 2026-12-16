import { advancedGroups } from "@/domain/poker/statistics/advanced-model";
import type { StatisticsMetric } from "@/domain/poker/statistics/aggregate";

export const tabs = {
  overall: "Overall",
  preflop: "Preflop",
  flop: "Flop",
  turn: "Turn",
  river: "River",
  showdown: "Showdown",
  position: "Position",
  starting: "Starting Hands",
} as const;
export type Tab = keyof typeof tabs;

export const overviewMetrics = [
  "vpip",
  "pfr",
  "three_bet",
  "four_bet",
  "fold_to_three_bet",
  "af",
  "afq",
  "wtsd",
  "wsd",
  "wwsf",
  "net",
  "bb100",
] as const;
export const positionMetrics = [
  "hands",
  "net",
  "bb100",
  "vpip",
  "pfr",
  "three_bet",
] as const;
export const matrixKeys = ["hands", "vpip", "pfr", "net", "bb100"] as const;
export const preflopGroups = {
  "Entering the pot": [
    "vpip",
    "pfr",
    "rfi",
    "open_limp",
    "cold_call",
    "limp_fold",
    "limp_call",
    "limp_raise",
  ],
  "Re-raises": [
    "three_bet",
    "four_bet",
    "cold_four_bet",
    "squeeze",
    "fold_to_three_bet",
    "fold_to_four_bet",
  ],
  "Steals and blind defense": advancedGroups["Steals and blind defense"],
} satisfies Record<string, readonly StatisticsMetric[]>;
export const showdownMetrics = [
  "wtsd",
  "wsd",
  "wwsf",
  "showdowns",
  "won_showdown",
  "won_no_showdown",
  "saw_flop",
  "saw_turn",
  "saw_river",
] as const;

export function streetMetrics(
  street: "flop" | "turn" | "river",
  relative: boolean,
) {
  const initiative: StatisticsMetric[] = [
    `cbet_${street}`,
    `fold_cbet_${street}`,
    "call_cbet",
    "raise_cbet",
    `donk_${street}`,
  ];
  if (street === "turn")
    initiative.push("delayed_cbet_turn", "probe_turn", "double_barrel");
  if (street === "river") initiative.push("probe_river", "triple_barrel");
  return {
    "Initiative and continuation betting": initiative,
    "Responses and aggression": [
      `check_raise_${street}`,
      "fold_check_raise",
      `fold_bet_${street}`,
      `call_bet_${street}`,
      `raise_bet_${street}`,
      ...(relative
        ? (["position_af", "position_afq"] as const)
        : ([`af_${street}`, `afq_${street}`] as const)),
    ] satisfies StatisticsMetric[],
  };
}
