import { coreVersion } from "../statistics/model";
import { advancedVersion } from "../statistics/advanced-model";
import { diagnosticVersion, thresholds } from "./engine";

export const rateGroups = {
  preflop: [
    "vpip",
    "pfr",
    "rfi",
    "open_limp",
    "cold_call",
    "three_bet",
    "fold_to_three_bet",
    "four_bet",
    "fold_to_four_bet",
    "squeeze",
    "steal_attempt",
    "sb_fold_steal",
    "bb_fold_steal",
    "sb_call_steal",
    "bb_call_steal",
    "sb_raise_steal",
    "bb_raise_steal",
  ],
  postflop: [
    "cbet_flop",
    "cbet_turn",
    "cbet_river",
    "delayed_cbet_turn",
    "fold_cbet_flop",
    "fold_cbet_turn",
    "fold_cbet_river",
    "call_cbet",
    "raise_cbet",
    "check_raise_flop",
    "check_raise_turn",
    "check_raise_river",
    "donk_flop",
    "donk_turn",
    "donk_river",
    "probe_turn",
    "probe_river",
    "double_barrel",
    "triple_barrel",
    "afq",
  ],
  showdown: ["wtsd", "wsd", "wwsf"],
} as const;
export type Rate = (typeof rateGroups)[keyof typeof rateGroups][number];
export const rateKeys = Object.values(rateGroups).flat();
export const coreRates = [
  "vpip",
  "pfr",
  "three_bet",
  "fold_to_three_bet",
  "four_bet",
  "afq",
] as const;
export function rateVersion(key: Rate) {
  return (coreRates as readonly string[]).includes(key)
    ? coreVersion
    : advancedVersion;
}
export function diagnosticDefinition(id: Rate) {
  return {
    id,
    version: diagnosticVersion,
    game: "NLHE cash",
    evidence: [rateVersion(id), id],
    sample: "Selected completed hero cash hands",
    reference: "Explicit historical cohort or descriptive value",
    minimum: thresholds,
    coverage: "Qualified evidence or known ineligibility",
    comparison: "Independent session-cluster bootstrap when supported",
    effect: "Percentage-point difference and Cohen’s h",
    exclusions: [
      "Overlapping hands or sessions",
      "Selective sampling",
      "Outcome-conditioned sample",
      "Substantial composition differences",
      "Incomplete or concentrated clusters",
      "Insufficient or low-variation evidence",
    ],
    report: { metrics: [id] },
  };
}
