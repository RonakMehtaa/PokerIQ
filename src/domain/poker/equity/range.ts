import { startingHand } from "../statistics/starting-hand";
import { cardIndex, deck, EquityError } from "./cards";

export type RangeEntry = { selection: string; weight?: string };
export type Combination = { cards: [number, number]; weight: bigint };

const byClass = new Map<string, [number, number][]>();
for (let first = 0; first < deck.length; first++) {
  for (let second = first + 1; second < deck.length; second++) {
    const key = startingHand(deck[first], deck[second]).className!;
    const combinations = byClass.get(key) ?? [];
    combinations.push([first, second]);
    byClass.set(key, combinations);
  }
}

const weightPattern = /^(?:\d{1,6})(?:\.\d{1,6})?$/;
export function parseRange(value: string): RangeEntry[] {
  if (value.length > 8000)
    throw new EquityError(
      "invalid_range",
      "Use at most 8,000 characters per range.",
    );
  return value
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((term) => {
      const [selection, weight, ...rest] = term.split(":");
      if (rest.length)
        throw new EquityError(
          "invalid_range",
          "Use a class or exact combination, optionally followed by :weight.",
        );
      return { selection, weight };
    });
}

export function expandRange(
  entries: readonly RangeEntry[],
  blocked: ReadonlySet<number> = new Set(),
) {
  const result = new Map<number, Combination>();
  if (!entries.length || entries.length > 1326)
    throw new EquityError(
      "invalid_range",
      "Enter between 1 and 1,326 range terms.",
    );
  for (const { selection, weight = "1" } of entries) {
    if (!weightPattern.test(weight))
      throw new EquityError(
        "invalid_range",
        "Weights need a positive decimal with up to six decimal places.",
      );
    const [integer, decimal = ""] = weight.split(".");
    const units = BigInt(integer) * 1_000_000n + BigInt(decimal.padEnd(6, "0"));
    if (units === 0n)
      throw new EquityError(
        "invalid_range",
        "Weights must be greater than zero.",
      );
    let combos = byClass.get(selection);
    if (!combos && selection.length === 4) {
      const a = cardIndex(selection.slice(0, 2), "range");
      const b = cardIndex(selection.slice(2, 4), "range");
      if (a === b)
        throw new EquityError(
          "duplicate_card",
          "An exact combination needs two different cards.",
          "range",
        );
      combos = [[Math.min(a, b), Math.max(a, b)]];
    }
    if (!combos)
      throw new EquityError(
        "invalid_range",
        `Unknown starting-hand class "${selection}". Use AA, AKs, AKo, or an exact pair such as AsKd.`,
      );
    for (const cards of combos) {
      if (cards.some((card) => blocked.has(card))) continue;
      const key = cards[0] * 52 + cards[1];
      const prior = result.get(key);
      result.set(key, { cards, weight: units + (prior?.weight ?? 0n) });
    }
  }
  const combos = [...result.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, combo]) => combo);
  if (!combos.length)
    throw new EquityError(
      "impossible",
      "The known cards block every combination in a range.",
    );
  return {
    combos,
    total: combos.reduce((sum, combo) => sum + combo.weight, 0n),
  };
}
