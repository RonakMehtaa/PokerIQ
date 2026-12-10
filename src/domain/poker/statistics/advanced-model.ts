import type { MetricDefinition } from "./model";

export const advancedVersion = "advanced-nlhe-1";
export const streetNames = ["flop", "turn", "river"] as const;
export const advancedGroups = {
  "Advanced preflop": [
    "rfi",
    "open_limp",
    "limp_call",
    "limp_fold",
    "limp_raise",
    "cold_call",
    "squeeze",
    "fold_to_four_bet",
  ],
  "Steals and blind defense": [
    "steal_attempt",
    "steal_success",
    "sb_fold_steal",
    "bb_fold_steal",
    "sb_call_steal",
    "bb_call_steal",
    "sb_raise_steal",
    "bb_raise_steal",
  ],
  "Continuation bets": [
    "cbet_flop",
    "cbet_turn",
    "cbet_river",
    "delayed_cbet_turn",
    "fold_cbet_flop",
    "fold_cbet_turn",
    "fold_cbet_river",
    "call_cbet",
    "raise_cbet",
  ],
  "Postflop tendencies": [
    "donk_flop",
    "donk_turn",
    "donk_river",
    "check_raise_flop",
    "check_raise_turn",
    "check_raise_river",
    "fold_check_raise",
    "fold_bet_flop",
    "fold_bet_turn",
    "fold_bet_river",
    "call_bet_flop",
    "call_bet_turn",
    "call_bet_river",
    "raise_bet_flop",
    "raise_bet_turn",
    "raise_bet_river",
    "probe_turn",
    "probe_river",
    "double_barrel",
    "triple_barrel",
  ],
  Showdown: [
    "wtsd",
    "wsd",
    "wwsf",
    "saw_flop",
    "saw_turn",
    "saw_river",
    "showdowns",
    "won_showdown",
    "won_no_showdown",
  ],
  "Positional breakdown": ["position_af", "position_afq"],
} as const;
export type AdvancedMetric =
  (typeof advancedGroups)[keyof typeof advancedGroups][number];
export const advancedKeys = Object.values(
  advancedGroups,
).flat() as AdvancedMetric[];
const handGroup = new Set<string>([
  ...advancedGroups["Advanced preflop"],
  ...advancedGroups["Steals and blind defense"],
  ...advancedGroups.Showdown,
]);
const sums = new Set<string>([
  "saw_flop",
  "saw_turn",
  "saw_river",
  "showdowns",
  "won_showdown",
  "won_no_showdown",
]);
const titles: Partial<Record<AdvancedMetric, string>> = {
  rfi: "Raise first in",
  wsd: "W$SD",
  wtsd: "WTSD",
  wwsf: "WWSF",
  fold_to_four_bet: "Fold to 4-bet",
  position_af: "Aggression factor by action position",
  position_afq: "Aggression frequency by action position",
  steal_attempt: "Attempt to steal",
  steal_success: "Successful steal",
  delayed_cbet_turn: "Delayed turn continuation bet",
  fold_check_raise: "Fold to check-raise",
  won_no_showdown: "Won without showdown",
  won_showdown: "Won at showdown",
};
function title(k: AdvancedMetric) {
  if (titles[k]) return titles[k];
  return k
    .replace(/^sb_/, "Small blind ")
    .replace(/^bb_/, "Big blind ")
    .replace(/_cbet/, " versus c-bet")
    .replace(/^cbet_/, "Continuation bet · ")
    .replace(/_/g, " ")
    .replace(/^./, (l) => l.toUpperCase());
}
export const advancedDefinitions = Object.fromEntries(
  advancedKeys.map((key) => {
    const action = !handGroup.has(key);
    return [
      key,
      {
        title: title(key),
        kind: sums.has(key)
          ? "sum"
          : key === "position_af"
            ? "ratio"
            : "percent",
        financial: false,
        opportunityUnit: action ? "decision" : "player-hand",
        denominatorUnit:
          key === "position_af" ? "call" : action ? "decision" : "player-hand",
      } satisfies MetricDefinition,
    ];
  }),
) as Record<AdvancedMetric, MetricDefinition>;
