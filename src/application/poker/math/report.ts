import type { FinancePoint } from "@/application/poker/finance/report";
import { moneyRatio } from "@/application/poker/finance/report";
import { fraction } from "@/domain/poker/statistics/model";
import { awardScale } from "@/domain/poker/math/adjustment";

type Value = string | null;
export const variancePath = "/reports/variance";
export const varianceGroups = {
  street: "Locking street",
  stakes: "Stakes",
  date: "Month",
  source: "Source",
  starting: "Starting hand",
  position: "Position",
  players: "Number of contenders",
};
export const labels: Record<string, string> = {
  ordinary: "No all-in required adjustment",
  noncontender: "Hero was outside the locked pot",
  awaiting_net: "Awaiting reconciled net",
  pending: "Pending derivation",
  failed: "Calculation failed",
  ready: "Adjusted",
  excluded: "Excluded",
  unsupported_game: "Unsupported game",
  incomplete_hand: "Incomplete hand",
  unsupported_settlement: "Cash-out, insurance, or promotional settlement",
  multiple_runouts: "Multiple runouts",
  side_pots: "Multiple or unresolved side pots",
  unreconciled: "Unreconciled settlement",
  unknown_deductions: "Unknown deductions",
  unknown_eligibility: "Unknown eligible contenders",
  uncontested: "Uncontested pot",
  lock_unknown: "Unverified betting lock",
  river_complete: "River already complete",
  unknown_board: "Unknown cards at lock",
  incomplete_board: "Incomplete final board",
  unknown_hole_cards: "Unknown contender cards",
  net_mismatch: "Ledger and net evidence disagree",
  no_confirmed_all_in: "All-in contribution could not be confirmed",
  derivation_failed: "Derivation was interrupted",
};
export type VarianceRow = {
  hand_id: string;
  revision_id: string;
  native_id: Value;
  stamp: Value;
  day: Value;
  unit: Value;
  source: string;
  stakes: Value;
  starting: Value;
  position_name: Value;
  coverage: string;
  status: string;
  reason: Value;
  actual: Value;
  award: Value;
  expected_micro: Value;
  delta_micro: Value;
  adjusted_micro: Value;
  street: Value;
  method: Value;
  engine: Value;
  definition: Value;
  equity_n: Value;
  equity_d: Value;
  standard_error: Value;
  sequence: number | null;
  samples: number | null;
  seed: number | null;
  outcomes: number | null;
  fingerprint: Value;
  contenders: number | null;
};
type Totals = {
  candidate: number;
  eligible: number;
  adjusted: number;
  excluded: number;
  pending: number;
  failed: number;
  noncontender: number;
  ordinary: number;
  exact: number;
  simulation: number;
  reconciled: number;
  actual: Value;
  awards: Value;
  expected: Value;
  delta: Value;
  adjusted_net: Value;
};
export type VarianceReport = {
  unit: Value;
  units: string[];
  totals: Totals;
  groups: {
    label: string;
    reconciled: number;
    adjusted: number;
    excluded: number;
    pending: number;
    actual: Value;
    delta: Value;
    adjusted_net: Value;
  }[];
  reasons: { reason: string; count: number }[];
  series: Record<"actual" | "adjusted" | "delta", FinancePoint[]>;
};
export const microMoney = (value: Value, unit: Value) =>
  moneyRatio(
    value === null
      ? null
      : fraction(BigInt(value.replace(/\.0+$/, "")), awardScale),
    unit,
  );
