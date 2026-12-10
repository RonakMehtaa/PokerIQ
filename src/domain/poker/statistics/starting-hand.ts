import { ranks, type Card } from "../hand";
import { isCard } from "../validate";

export type StartingHand = {
  className: string | null;
  coverage: "known" | "partial" | "unknown";
};
export function startingHand(
  first: Card | null,
  second: Card | null,
): StartingHand {
  if (!isCard(first) || !isCard(second))
    return {
      className: null,
      coverage: isCard(first) || isCard(second) ? "partial" : "unknown",
    };
  if (first === second) return { className: null, coverage: "unknown" };
  const [high, low] =
    ranks.indexOf(first[0] as (typeof ranks)[number]) >=
    ranks.indexOf(second[0] as (typeof ranks)[number])
      ? [first, second]
      : [second, first];
  return {
    className:
      high[0] +
      low[0] +
      (high[0] === low[0] ? "" : high[1] === low[1] ? "s" : "o"),
    coverage: "known",
  };
}
