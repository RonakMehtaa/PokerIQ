import type { Hand, Position } from "../hand";
import type { Settlement } from "../replay-validation";

export const coreVersion = "core-nlhe-1";
export const coverageKinds = [
  "complete_import",
  "complete_manual",
  "partial_import",
  "partial_manual",
  "selective_live_hand",
  "partial_live_note",
  "invalid",
] as const;
export type Coverage = (typeof coverageKinds)[number];
export const preflopMetrics = [
  "vpip",
  "pfr",
  "three_bet",
  "four_bet",
  "cold_four_bet",
  "fold_to_three_bet",
  "fold_to_three_bet_opener",
  "fold_to_three_bet_other",
] as const;
export const postflopStreets = ["flop", "turn", "river"] as const;
export const financeMetrics = [
  "net",
  "awards",
  "contributions",
  "returns",
  "wins",
  "losses",
  "break_even",
  "average_net",
  "bb100",
  "reported_net",
] as const;
export const aggressionMetrics = [
  "af",
  "afq",
  "af_flop",
  "afq_flop",
  "af_turn",
  "afq_turn",
  "af_river",
  "afq_river",
] as const;
export const metricKeys = [
  "hands",
  ...preflopMetrics,
  ...aggressionMetrics,
  ...financeMetrics,
] as const;
export type Metric = (typeof metricKeys)[number];
export type Evidence = {
  metric: Metric;
  player: string;
  seat: number;
  coverage: Coverage;
  position: Position | null;
  qualified: boolean;
  opportunities: bigint;
  numerator: bigint;
  denominator: bigint;
  reason: string | null;
  sequences: number[];
};
export type RevisionInput = {
  id: string;
  hand: Hand;
  coverage: Coverage;
  settlement?: Settlement;
  uncertainFrom?: number;
  reportedHeroNet?: bigint | null;
};
export type Fraction = { numerator: bigint; denominator: bigint };
export type MetricDefinition = {
  title: string;
  kind: "sum" | "ratio" | "percent" | "bb100";
  opportunityUnit: "player-hand" | "decision";
  denominatorUnit: "player-hand" | "decision" | "call";
  financial: boolean;
};
const hand = (
  title: string,
  kind: MetricDefinition["kind"],
  financial = false,
): MetricDefinition => ({
  title,
  kind,
  opportunityUnit: "player-hand",
  denominatorUnit: "player-hand",
  financial,
});
const aggression = (title: string, ratio: boolean): MetricDefinition => ({
  title,
  kind: ratio ? "ratio" : "percent",
  opportunityUnit: "decision",
  denominatorUnit: ratio ? "call" : "decision",
  financial: false,
});
export const definitions: Record<Metric, MetricDefinition> = {
  hands: hand("Hands played", "sum"),
  vpip: hand("VPIP", "percent"),
  pfr: hand("PFR", "percent"),
  three_bet: hand("3-bet", "percent"),
  four_bet: hand("4-bet", "percent"),
  cold_four_bet: hand("Cold 4-bet", "percent"),
  fold_to_three_bet: hand("Fold to 3-bet", "percent"),
  fold_to_three_bet_opener: hand("Opener fold to 3-bet", "percent"),
  fold_to_three_bet_other: hand("Non-opener fold to 3-bet", "percent"),
  af: aggression("Aggression factor", true),
  afq: aggression("Aggression frequency", false),
  af_flop: aggression("Flop AF", true),
  afq_flop: aggression("Flop AFq", false),
  af_turn: aggression("Turn AF", true),
  afq_turn: aggression("Turn AFq", false),
  af_river: aggression("River AF", true),
  afq_river: aggression("River AFq", false),
  net: hand("Known net", "sum", true),
  awards: hand("Gross awards", "sum", true),
  contributions: hand("Gross contributions", "sum", true),
  returns: hand("Returned wagers", "sum", true),
  wins: hand("Winning hands", "sum", true),
  losses: hand("Losing hands", "sum", true),
  break_even: hand("Break-even hands", "sum", true),
  average_net: hand("Average net", "ratio", true),
  bb100: hand("BB/100", "bb100", true),
  reported_net: hand("Reported partial net", "sum", true),
};
export const representative = (coverage: Coverage) =>
  coverage === "complete_import" || coverage === "partial_import";

export function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x || 1n;
}
export function fraction(numerator: bigint, denominator: bigint): Fraction {
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}
export function addFraction(a: Fraction, b: Fraction): Fraction {
  const shared = gcd(a.denominator, b.denominator);
  return fraction(
    a.numerator * (b.denominator / shared) +
      b.numerator * (a.denominator / shared),
    (a.denominator / shared) * b.denominator,
  );
}
