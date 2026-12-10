import type { Card, Position } from "@/domain/poker/hand";

export const liveStreets = [
  "preflop",
  "flop",
  "turn",
  "river",
  "showdown",
] as const;
export const liveActions = [
  "fold",
  "check",
  "call",
  "bet",
  "raise",
  "all_in",
] as const;
export const liveTags = [
  "Review later",
  "Interesting spot",
  "Potential mistake",
  "Big pot",
  "Difficult decision",
  "Bluff",
  "Value bet",
  "Bad beat",
] as const;
export type LiveStreet = (typeof liveStreets)[number];
export type LiveAction = {
  street: LiveStreet;
  actor: string;
  kind: (typeof liveActions)[number];
  amount: string;
  raiseTo: boolean;
};
export type LiveDraft = {
  position: Position | "";
  hole: (Card | null)[];
  board: (Card | null)[];
  stack: string;
  stackUnit: "amount" | "bb";
  actions: LiveAction[];
  result: "unknown" | "won" | "lost" | "split";
  net: string;
  notes: string;
  tags: string[];
  coverage: "selective_live_hand" | "partial_live_note";
};
export type LiveEntry =
  | { kind: "buy-in" | "stack"; at: string; amount: string }
  | { kind: "levels"; at: string; small: string; big: string };

export type LiveSettings = {
  venue: string;
  currency: string;
  scale: number;
  capacity: number;
  small: string;
  big: string;
  ante: string;
  anteType: "none" | "per-player" | "big-blind";
  initial: string;
  startingStack: string;
  notes: string;
  additional: string[];
  breakStarted: string | null;
  breakSeconds: number;
  cashOut: string;
  expenses: string;
  tips?: string;
  rewards?: string;
  entries?: LiveEntry[];
  fees: string;
  payout: string;
  bounties: string;
  refunds: string;
  finish: string;
};
export type LiveSession = {
  id: string;
  mode: "cash" | "tournament";
  started: string;
  ended: string | null;
  version: number;
  settings: LiveSettings;
};
export type RecentHand = {
  id: string;
  revision: string;
  created: string;
  draft: LiveDraft;
  defaults: LiveSettings;
};
export const emptyDraft = (): LiveDraft => ({
  position: "",
  hole: [null, null],
  board: [null, null, null, null, null],
  stack: "",
  stackUnit: "amount",
  actions: [],
  result: "unknown",
  net: "",
  notes: "",
  tags: [],
  coverage: "selective_live_hand",
});
export const emptySettings: LiveSettings = {
  venue: "",
  currency: "CAD",
  scale: 2,
  capacity: 9,
  small: "1",
  big: "2",
  ante: "",
  anteType: "none",
  initial: "",
  startingStack: "",
  notes: "",
  additional: [],
  breakStarted: null,
  breakSeconds: 0,
  cashOut: "",
  expenses: "",
  tips: "",
  rewards: "",
  fees: "",
  payout: "",
  bounties: "",
  refunds: "",
  finish: "",
};

export function livePositions(capacity: number): readonly Position[] {
  const middle: Readonly<Record<number, readonly Position[]>> = {
    3: [],
    4: ["CO"],
    5: ["HJ", "CO"],
    6: ["UTG", "HJ", "CO"],
    7: ["UTG", "LJ", "HJ", "CO"],
    8: ["UTG", "UTG+1", "LJ", "HJ", "CO"],
    9: ["UTG", "UTG+1", "MP", "LJ", "HJ", "CO"],
    10: ["UTG", "UTG+1", "UTG+2", "MP", "LJ", "HJ", "CO"],
  };
  return capacity === 2
    ? ["BTN_SB", "BB"]
    : ["BTN", "SB", "BB", ...(middle[capacity] ?? [])];
}
export const positionLabel = (position: string) =>
  position === "BTN_SB" ? "BTN/SB" : position;

export function minor(value: string, scale: number): bigint | null {
  if (value === "") return null;
  const match = /^(-?)([0-9]{1,19})(?:\.([0-9]{1,6}))?$/.exec(value);
  if (!match || (match[3]?.length ?? 0) > scale)
    throw new RangeError(
      "Enter a valid amount for this currency or chip unit.",
    );
  const magnitude = BigInt(match[2] + (match[3] ?? "").padEnd(scale, "0"));
  if (magnitude > 9_223_372_036_854_775_807n)
    throw new RangeError("This amount is too large.");
  return match[1] === "-" ? -magnitude : magnitude;
}

export function displayMinor(amount: bigint, scale: number) {
  const negative = amount < 0n;
  const digits = (negative ? -amount : amount)
    .toString()
    .padStart(scale + 1, "0");
  return (
    (negative ? "−" : "") +
    (scale ? digits.slice(0, -scale) + "." + digits.slice(-scale) : digits)
  );
}

export function finances(session: LiveSession) {
  const s = session.settings;
  const initial = minor(s.initial, s.scale);
  const invested =
    initial === null
      ? null
      : s.additional.reduce(
          (sum, value) => sum + (minor(value, s.scale) ?? 0n),
          initial,
        );
  const returns = minor(
    session.mode === "cash" ? s.cashOut : s.payout,
    s.scale,
  );
  const cash = session.mode === "cash";
  const expenses = cash ? minor(s.expenses, s.scale) : null;
  const tips = cash ? minor(s.tips ?? "", s.scale) : null;
  const rewards = cash ? minor(s.rewards ?? "", s.scale) : null;
  const adjustments = cash
    ? (rewards ?? 0n) - (expenses ?? 0n) - (tips ?? 0n)
    : (minor(s.bounties, s.scale) ?? 0n) +
      (minor(s.refunds, s.scale) ?? 0n) -
      (minor(s.fees, s.scale) ?? 0n);
  const before =
    invested === null || returns === null ? null : returns - invested;
  return {
    invested,
    returns,
    before,
    expenses,
    tips,
    rewards,
    net: before === null ? null : before + adjustments,
  };
}

export function playingSeconds(session: LiveSession, now: number) {
  const s = session.settings;
  return Math.max(
    0,
    Math.floor(
      ((session.ended ? Date.parse(session.ended) : now) -
        Date.parse(session.started)) /
        1000,
    ) -
      s.breakSeconds -
      (s.breakStarted
        ? Math.max(0, Math.floor((now - Date.parse(s.breakStarted)) / 1000))
        : 0),
  );
}
