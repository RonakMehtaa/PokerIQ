import { advancedGroups } from "@/domain/poker/statistics/advanced-model";
import type { StatisticsMetric } from "@/domain/poker/statistics/aggregate";

export const tabs = {
  overall: "Summary",
  preflop: "Preflop",
  flop: "Flop",
  turn: "Turn",
  river: "River",
  showdown: "Showdown",
  position: "Position",
  starting: "Starting Hands",
} as const;
export type Tab = keyof typeof tabs;

export const summaryMetrics = [
  "vpip",
  "pfr",
  "three_bet",
  "cbet_flop",
  "af",
  "wtsd",
  "wsd",
] as const;

export const positionMetrics = [
  "hands",
  "vpip",
  "pfr",
  "rfi",
  "three_bet",
  "bb100",
  "net",
] as const;
export const matrixKeys = [
  "hands",
  "vpip",
  "pfr",
  "rfi",
  "net",
  "bb100",
] as const;

export const preflopGroups = {
  "Entering pots": ["vpip", "pfr", "rfi", "open_limp", "cold_call"],
  Reraising: ["three_bet", "four_bet", "squeeze", "cold_four_bet"],
  "Facing aggression": [
    "fold_to_three_bet",
    "fold_to_four_bet",
    "fold_to_three_bet_opener",
    "fold_to_three_bet_other",
    "limp_fold",
    "limp_call",
    "limp_raise",
  ],
  "Blind play": advancedGroups["Steals and blind defense"],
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
): Record<string, StatisticsMetric[]> {
  return {
    "Continuation betting": [
      `cbet_${street}`,
      `fold_cbet_${street}`,
      "call_cbet",
      "raise_cbet",
    ],
    "Betting aggression": relative
      ? ["position_af", "position_afq"]
      : [`af_${street}`, `afq_${street}`],
    "Responding to bets": [
      `fold_bet_${street}`,
      `call_bet_${street}`,
      `raise_bet_${street}`,
    ],
    "Check-raises and leads": [
      `check_raise_${street}`,
      "fold_check_raise",
      `donk_${street}`,
    ],
    ...(street === "turn"
      ? {
          "Probes and delayed bets": [
            "delayed_cbet_turn",
            "probe_turn",
            "double_barrel",
          ],
        }
      : street === "river"
        ? { "Probes and later barrels": ["probe_river", "triple_barrel"] }
        : {}),
  };
}

export const postflopComparisons = {
  relative: {
    label: "Action position",
    cohorts: [
      ["ip", "In position"],
      ["oop", "Out of position"],
    ],
    description: "Heads-up decisions only.",
  },
  flopCohort: {
    label: "Flop players",
    cohorts: [
      ["heads_up", "Heads-up"],
      ["multiway", "Multiway"],
    ],
    description: "Grouped by number of players who saw the flop.",
  },
  pot: {
    label: "Pot type",
    cohorts: [
      ["single_raised", "Single-raised"],
      ["three_bet", "Three-bet"],
    ],
    description: "Grouped by the observed preflop betting.",
  },
  depth: {
    label: "Effective stack",
    cohorts: [
      ["under20", "Under 20 BB"],
      ["20to39", "20–39 BB"],
      ["40to79", "40–79 BB"],
      ["80to119", "80–119 BB"],
      ["120plus", "120+ BB"],
    ],
    description: "Grouped by effective stack at the start of the hand.",
  },
} as const;
