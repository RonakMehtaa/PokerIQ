import { ranks, suits, type Card } from "../hand";
import { isCard } from "../validate";

export const deck: readonly Card[] = ranks.flatMap((rank) =>
  suits.map((suit) => `${rank}${suit}` as Card),
);
const indices = new Map(deck.map((card, index) => [card, index]));

export class EquityError extends Error {
  constructor(
    readonly code:
      | "invalid_card"
      | "duplicate_card"
      | "invalid_count"
      | "invalid_range"
      | "impossible"
      | "work_limit"
      | "cancelled"
      | "invalid_options",
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "EquityError";
  }
}

export function cardIndex(card: unknown, field: string) {
  const index = isCard(card) ? indices.get(card) : undefined;
  if (index === undefined)
    throw new EquityError(
      "invalid_card",
      "Choose an exact rank and suit.",
      field,
    );
  return index;
}
export function cardIndices(cards: readonly Card[], field: string) {
  const result = cards.map((card) => cardIndex(card, field));
  if (new Set(result).size !== result.length)
    throw new EquityError(
      "duplicate_card",
      "A card was selected more than once.",
      field,
    );
  return result;
}
