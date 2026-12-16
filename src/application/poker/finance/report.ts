import type { LiveSettings } from "@/application/poker/live/model";
import {
  addFraction,
  fraction,
  type Fraction,
} from "@/domain/poker/statistics/model";
import { decimal } from "@/application/poker/statistics/format";

export type Value = string | null;
export type SessionTotals = {
  sessions: Value;
  completed: Value;
  active: Value;
  qualified: Value;
  net: Value;
  sec: Value;
  timed_net: Value;
  timed_sec: Value;
  wins: Value;
  largest_win: Value;
  largest_loss: Value;
  expenses: Value;
  tips: Value;
  rewards: Value;
  recorded: Value;
  eligible: Value;
};
export type FinancePoint = {
  day: string;
  ref: string | null;
  increment: string;
  cumulative: string;
  spanDelta: string;
  spanCount: number;
  count: number;
};
export type SessionRow = {
  id: string;
  label: string;
  mode: "cash" | "tournament";
  source: string;
  started_at: string | null;
  ended_at: string | null;
  day: string | null;
  unit: Value;
  stake: Value;
  sec: number | null;
  invested: Value;
  returned: Value;
  before: Value;
  net: Value;
  expenses: Value;
  tips: Value;
  rewards: Value;
  fees: Value;
  bounties: Value;
  refunds: Value;
  recorded: number;
  eligible: number;
  coverage: string[];
  notes: Value;
  status: "active" | "complete" | "incomplete";
  settings?: LiveSettings;
};
export type SessionReport = {
  unit: Value;
  units: string[];
  venues: string[];
  totals: SessionTotals;
  status: { sessions: number; active: number; completed: number };
  history: SessionRow[];
  groups: (SessionTotals & { label: Value; unit?: Value })[];
  series: FinancePoint[];
  risk: Record<
    | "high"
    | "current_drawdown"
    | "max_drawdown"
    | "largest_loss"
    | "longest_losing"
    | "monthly_variability",
    Value
  > | null;
  calendar: {
    day: string;
    sessions: string;
    sec: Value;
    net: Value;
    qualified: string;
  }[];
};
type RateTotals = Record<
  "vpip_n" | "vpip_d" | "pfr_n" | "pfr_d" | "raise_n" | "raise_d",
  Value
>;
export type HandTotals = RateTotals & {
  recorded: Value;
  eligible: Value;
  reconciled: Value;
  sample_count: Value;
  net: Value;
  reported_net: Value;
  reported_count: Value;
  showdown: Value;
  non_showdown: Value;
  unclassified: Value;
  showdown_count: Value;
  non_showdown_count: Value;
  unclassified_count: Value;
  bb_count: Value;
};
type BlindTally = { blind: string; net: string };
export type HandReport = {
  unit: Value;
  units: string[];
  venues: string[];
  totals: HandTotals;
  series: FinancePoint[];
  bbStakes: BlindTally[];
  progress: {
    pending: string;
    failed: string;
    class_pending: string;
    class_failed: string;
  };
  coverage: { coverage: string; count: string }[];
  groups: (RateTotals & {
    label: Value;
    net: Value;
    qualified: string;
    recorded: string;
    showdown: Value;
    non_showdown: Value;
    unclassified: Value;
    bb_count: Value;
    coverage: string[];
    bbStakes: BlindTally[];
  })[];
};
export type SessionDetail = {
  session: SessionRow;
  hands: {
    id: string;
    revision_id: string;
    native_hand_id: Value;
    occurred_at: Value;
    note: string;
    tags: string[];
    net: Value;
    net_kind: Value;
    coverage: string;
    largest: Value;
  }[];
  summary: {
    wins: number;
    losses: number;
    largestWin: Value;
    largestLoss: Value;
    largestPot: Value;
  };
};

function integer(value: string | number | bigint | null | undefined) {
  return value == null
    ? null
    : BigInt(typeof value === "string" ? value.replace(/\.0+$/, "") : value);
}
function quotient(n: Value, d: Value, multiplier = 1n) {
  const denom = integer(d);
  return n === null || denom === null || denom === 0n
    ? null
    : fraction(BigInt(n) * multiplier, denom);
}
export function unitScale(unit: Value) {
  return unit?.startsWith("chips:") ? 0 : Number(unit?.split(":").at(-1) ?? 0);
}
export function unitText(unit: Value) {
  if (unit?.startsWith("chips:"))
    return `Tournament chips · ${unit.slice(6, 14)}`;
  if (unit?.startsWith("tourmoney:"))
    return `${unit.split(":")[1]} tournament cash`;
  return unit?.split(":")[0] ?? "No unit";
}
function currencyText(unit: string) {
  return unit.startsWith("chips:") ? "chips" : unit.split(":").at(-2);
}

export function money(value: Value | bigint, unit: Value) {
  return value === null || unit === null
    ? "Unavailable"
    : decimal(
        fraction(integer(value)!, 1n),
        unitScale(unit),
        1n,
        unitScale(unit),
      ) +
        " " +
        currencyText(unit);
}
export function moneyRatio(value: Fraction | null, unit: Value) {
  return value === null || unit === null
    ? "Unavailable"
    : decimal(value, unitScale(unit), 1n, unitScale(unit)) +
        " " +
        currencyText(unit);
}
export function hours(seconds: string | number | null) {
  return seconds === null
    ? "Unavailable"
    : decimal(fraction(BigInt(seconds), 3600n)) + " h";
}
export function hourly(net: Value, sec: string | number | null, unit: Value) {
  const rate = quotient(net, sec === null ? null : String(sec), 3600n);
  return rate ? moneyRatio(rate, unit) + "/h" : "Unavailable";
}
export const average = (net: Value, count: Value, unit: Value) =>
  moneyRatio(quotient(net, count), unit);
export function rate(n: Value, d: Value) {
  const value = quotient(n, d);
  return value ? decimal(value, 2, 100n) + "%" : "Unavailable";
}
export function bb100(stakes: BlindTally[], count: Value) {
  const denominator = integer(count);
  if (!denominator || !stakes.length) return "Unavailable";
  const bb = stakes.reduce(
    (sum, row) =>
      addFraction(sum, fraction(BigInt(row.net), BigInt(row.blind))),
    fraction(0n, 1n),
  );
  return (
    decimal(fraction(100n * bb.numerator, bb.denominator * denominator)) +
    " bb/100"
  );
}
export const stakesText = (stake: Value, unit: Value) =>
  !stake
    ? "Unknown"
    : stake.startsWith("chips ")
      ? stake
      : stake
          .split("/")
          .map((value) =>
            decimal(
              fraction(BigInt(value), 1n),
              unitScale(unit),
              1n,
              unitScale(unit),
            ),
          )
          .join("/") +
        " " +
        unitText(unit);
export const labelBasis = (basis: "session" | "hand", measure = "money") =>
  basis === "session"
    ? "Recorded session cash flow"
    : measure === "bb"
      ? "Reconciled cash hands in big blinds"
      : "Reconciled canonical hands";
export function plot(points: FinancePoint[], unit: Value, measure: string) {
  const presentation = (value: string) =>
    measure === "bb" ? Number(value).toFixed(2) + " BB" : money(value, unit);
  return points.map((p) => ({
    ...p,
    delta: Number(p.increment) / (measure === "bb" ? 1 : 10 ** unitScale(unit)),
    total:
      Number(p.cumulative) / (measure === "bb" ? 1 : 10 ** unitScale(unit)),
    shownDelta: presentation(p.increment),
    shownTotal: presentation(p.cumulative),
    shownSpan: presentation(p.spanDelta),
  }));
}
