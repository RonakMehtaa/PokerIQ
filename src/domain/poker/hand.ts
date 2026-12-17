export const ranks = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "T",
  "J",
  "Q",
  "K",
  "A",
] as const;
export const suits = ["c", "d", "h", "s"] as const;
export type Card = `${(typeof ranks)[number]}${(typeof suits)[number]}`;
export type Street =
  "preflop" | "flop" | "turn" | "river" | "showdown" | "settlement";
export const positions = [
  "BTN",
  "SB",
  "BB",
  "BTN_SB",
  "UTG",
  "UTG+1",
  "UTG+2",
  "MP",
  "LJ",
  "HJ",
  "CO",
] as const;
export type Position = (typeof positions)[number];
export type Unit =
  | { kind: "currency"; currency: string; scale: number }
  | { kind: "chips"; tournamentId: string };
export type PlayerIdentity = {
  id: string;
  namespace: string;
  sourceKey: string;
  alias: string | null;
};
export type Seat = {
  index: number;
  playerId: string | null;
  position: Position | null;
  dealtIn: boolean | null;
  startingStack: bigint | null;
  endingStack: bigint | null;
};

export type SourceLocation = {
  sourceRecordId: string;
  byteFrom: number | null;
  byteTo: number | null;
};
export type Provenance = {
  origin: "import" | "manual";
  source: SourceLocation | null;
};
export type ValidationIssue = {
  code: string;
  severity: "warning" | "error";
  path: string;
  message: string;
};

type EventBase = { sequence: number; street: Street; source?: SourceLocation };
export type Event = EventBase &
  (
    | { kind: "check" | "fold" | "show" | "muck"; seat: number }
    | {
        kind: "post";
        forcedBet:
          | "small_blind"
          | "big_blind"
          | "posted_blind"
          | "ante"
          | "straddle"
          | "dead_blind"
          | "other";
        seat: number;
        contributed: bigint | null;
        allIn: boolean | null;
      }
    | {
        kind: "call" | "bet" | "raise" | "all_in";
        seat: number;
        contributed: bigint | null;
        raiseTo: bigint | null;
        allIn: boolean | null;
      }
    | { kind: "return"; seat: number; amount: bigint | null }
    | { kind: "deal"; runout: number }
  );

export type CardObservation = {
  slot: number;
  card: Card | null;
  visibility: "known" | "unknown" | "withheld";
  firstObservedAt: number | null;
  source?: SourceLocation;
} & (
  { location: "hole"; seat: number } | { location: "board"; runout: number }
);

export type Pot = {
  index: number;
  evidence?:
    { kind: "observed" | "asserted" } | { kind: "derived"; version: string };
  gross: bigint | null;
  rake: bigint | null;
  fees: bigint | null;
  eligibleSeats: readonly number[] | null;
  awards: readonly { seat: number; runout: number; amount: bigint | null }[];
};

export type Hand = {
  id: string;
  namespace: string;
  nativeId: string | null;
  variant: "nlhe";
  unit: Unit;
  status: "complete" | "partial" | "incomplete";
  occurredAt: string | null;
  sourceTimezone: string | null;
  sourceOffsetMinutes: number | null;
  capacity: number;
  buttonSeat: number | null;
  heroSeat: number | null;
  smallBlind: bigint | null;
  bigBlind: bigint | null;
  ante: bigint | null;
  runouts: number | null;
  seats: readonly Seat[];
  events: readonly Event[];
  cards: readonly CardObservation[];
  pots: readonly Pot[];
  provenance: Provenance;
  issues: readonly ValidationIssue[];
};
