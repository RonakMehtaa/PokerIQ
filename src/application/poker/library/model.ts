import type { Street } from "@/domain/poker/hand";
export const streets = [
  "preflop",
  "flop",
  "turn",
  "river",
  "showdown",
] as const;
export const verbs = [
  "small_blind",
  "big_blind",
  "posted_blind",
  "ante",
  "dead_blind",
  "straddle",
  "check",
  "fold",
  "call",
  "bet",
  "raise",
  "all_in",
  "return",
  "show",
  "muck",
] as const;
export type BuilderAction = {
  inferred?: string;
  villain?: boolean;
  street: Street;
  seat: number;
  kind: (typeof verbs)[number];
  amount: string;
  target: string;
  allIn: boolean;
};
export type BuilderSeat = {
  defaulted?: boolean;
  index: number;
  alias: string;
  range?: string;
  start: string;
  end: string;
  cards: (string | null)[];
};
export type BuilderPot = {
  gross: string;
  rake: string;
  fees: string;
  eligible: number[] | null;
  awards: { seat: number; runout: number; amount: string }[];
};
export type BuilderDraft = {
  defaultStack?: string;
  // Study-only provenance. Never persisted to playing history.
  natural?: Partial<Record<Street, string>>;
  inferredSuits?: Partial<Record<Street, string[]>>;
  stackGuess?: number;
  streetText?: Partial<Record<Street, string>>;

  mode: "cash" | "tournament";
  currency: string;
  scale: number;
  tournament: string;
  occurred: string;
  capacity: number;
  button: number;
  hero: number;
  small: string;
  big: string;
  ante: string;
  seats: BuilderSeat[];
  board: (string | null)[];
  runouts?: (string | null)[][];
  actions: BuilderAction[];
  pots: BuilderPot[];
  complete: boolean;
};
