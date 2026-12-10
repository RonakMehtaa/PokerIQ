import { type Fraction } from "@/domain/poker/statistics/model";
import {
  statisticsDefinitions,
  type MetricResult,
} from "@/domain/poker/statistics/aggregate";

export function decimal(
  value: Fraction | null,
  places = 2,
  multiplier = 1n,
  unitScale = 0,
): string {
  if (value === null || value.denominator === 0n) return "Unavailable";
  const n = value.numerator * multiplier;
  const sign = n < 0n ? "−" : "";
  const denominator = value.denominator * 10n ** BigInt(unitScale);
  const rounded =
    ((n < 0n ? -n : n) * 10n ** BigInt(places) * 2n + denominator) /
    (2n * denominator);
  const digits = rounded.toString().padStart(places + 1, "0");
  const number = places
    ? digits.slice(0, -places) + "." + digits.slice(-places)
    : digits;
  return (rounded === 0n ? "" : sign) + number;
}
export function formatMetric(result: MetricResult) {
  const def = statisticsDefinitions[result.metric];
  const monetary =
    def.financial &&
    !["bb100", "wins", "losses", "break_even"].includes(result.metric);
  if (!result.value) return "Unavailable";
  if (monetary) {
    const [code, scale] = result.unit?.split(":") ?? [];
    if (code === "chips")
      return (
        decimal(result.value, result.metric === "average_net" ? 2 : 0) +
        " chips"
      );
    const digits = Number(scale ?? 2);
    return decimal(result.value, digits, 1n, digits) + " " + (code ?? "");
  }
  if (def.kind === "percent") return decimal(result.value, 2, 100n) + "%";
  return (
    decimal(result.value, def.kind === "sum" ? 0 : 2) +
    (def.kind === "bb100" ? " bb/100" : "")
  );
}

export const coverageLabel: Record<string, string> = {
  complete_import: "Complete imported",
  complete_manual: "Complete manual reconstruction",
  partial_import: "Partial imported",
  partial_manual: "Partial reconstruction",
  selective_live_hand: "Selective live sample",
  partial_live_note: "Partial live notes",
  invalid: "Invalid evidence",
};
export const exclusionLabel: Record<string, string> = {
  action_prefix_unknown: "Action prefix incomplete",
  street_unknown: "Street participation unknown",
  showdown_unknown: "Showdown participation unknown",
  settlement_unknown: "Pot awards incomplete",
  did_not_see_flop: "Did not see the flop",
  did_not_showdown: "Did not reach showdown",
  no_qualifying_opportunity: "No qualifying opportunity",
  no_four_bet: "No full 4-bet",
  position_unknown: "Position unknown",
  awaiting_calculation: "Awaiting calculation",
  calculation_failed: "Calculation failed",
  non_representative_sample: "Non-representative sample",
  invalid_evidence: "Invalid evidence",
  ambiguous_identity: "Ambiguous player identity",
  not_dealt_in: "Sitting out",
  participation_unknown: "Participation unknown",
  no_voluntary_decision: "No voluntary decision",
  preflop_indeterminate: "Preflop evidence incomplete",
  unsupported_forced_bet: "Unsupported forced-bet rule",
  no_legal_raise_opportunity: "No legal raise opportunity",
  outside_opener_cohort: "Outside opener cohort",
  did_not_face_three_bet: "Did not face the 3-bet",
  no_three_bet: "No full 3-bet",
  postflop_indeterminate: "Postflop evidence incomplete",
  no_postflop_action: "No eligible postflop action",
  tournament_chip_unit: "Tournament chip unit",
  big_blind_unknown: "Big blind unknown",
  unreconciled_settlement: "Settlement unreconciled",
  no_reported_result: "No user-reported result",
};
