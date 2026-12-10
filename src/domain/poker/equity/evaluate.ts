import type { Card } from "../hand";
import { cardIndices, deck, EquityError } from "./cards";

export const categories = [
  "High card",
  "One pair",
  "Two pair",
  "Three of a kind",
  "Straight",
  "Flush",
  "Full house",
  "Four of a kind",
  "Straight flush",
] as const;

const radix = 16;
const categoryStride = radix ** 5;
function encode(category: number, a: number, b = 0, c = 0, d = 0, e = 0) {
  return (
    ((((category * radix + a) * radix + b) * radix + c) * radix + d) * radix + e
  );
}
function straight(mask: number) {
  for (let high = 14; high >= 6; high--) {
    const window = 31 << (high - 4);
    if ((mask & window) === window) return high;
  }
  const wheel = (1 << 14) | (15 << 2);
  return (mask & wheel) === wheel ? 5 : 0;
}
function highCards(category: number, mask: number) {
  let value = category;
  let used = 0;
  for (let rank = 14; rank >= 2 && used < 5; rank--) {
    if (mask & (1 << rank)) {
      value = value * radix + rank;
      used++;
    }
  }
  return value;
}

/** One scratchpad per caller. Indices must already be distinct, valid deck cards. */
export function createScorer() {
  const counts = new Uint8Array(15);
  const suitCount = new Uint8Array(4);
  const suitMask = new Uint16Array(4);
  return (cards: readonly number[]) => {
    counts.fill(0);
    suitMask.fill(0);
    suitCount.fill(0);
    let mask = 0;
    let flush = 0;
    for (const card of cards) {
      const rank = (card >> 2) + 2,
        suit = card & 3,
        bit = 1 << rank;
      counts[rank]++;
      mask |= bit;
      suitMask[suit] |= bit;
      if (++suitCount[suit] >= 5) flush = suitMask[suit];
    }
    if (flush) {
      const high = straight(flush);
      if (high) return encode(8, high);
    }

    let four = 0,
      trips = 0,
      secondTrips = 0,
      firstPair = 0,
      secondPair = 0;
    for (let rank = 14; rank >= 2; rank--) {
      if (counts[rank] === 4) four = rank;
      else if (counts[rank] === 3) {
        if (!trips) trips = rank;
        else secondTrips = rank;
      } else if (counts[rank] === 2) {
        if (!firstPair) firstPair = rank;
        else if (!secondPair) secondPair = rank;
      }
    }
    if (four) return encode(7, four, 31 - Math.clz32(mask & ~(1 << four)));
    const boatPair = Math.max(secondTrips, firstPair);
    if (trips && boatPair) return encode(6, trips, boatPair);
    if (flush) return highCards(5, flush);
    const high = straight(mask);
    if (high) return encode(4, high);
    if (trips) {
      const rest = mask & ~(1 << trips);
      const kicker = 31 - Math.clz32(rest);
      return encode(3, trips, kicker, 31 - Math.clz32(rest & ~(1 << kicker)));
    }
    if (secondPair)
      return encode(
        2,
        firstPair,
        secondPair,
        31 - Math.clz32(mask & ~((1 << firstPair) | (1 << secondPair))),
      );
    if (firstPair) {
      const rest = mask & ~(1 << firstPair);
      const a = 31 - Math.clz32(rest);
      const b = 31 - Math.clz32(rest & ~(1 << a));
      const c = 31 - Math.clz32(rest & ~((1 << a) | (1 << b)));
      return encode(1, firstPair, a, b, c);
    }
    return highCards(0, mask);
  };
}
export function categoryOf(score: number) {
  return Math.floor(score / categoryStride);
}

export function evaluateHand(cards: readonly Card[]) {
  if (cards.length < 5 || cards.length > 7)
    throw new EquityError(
      "invalid_count",
      "Hand evaluation requires five, six, or seven cards.",
      "hand",
    );
  const ids = cardIndices(cards, "hand").sort((a, b) => a - b);
  const score = createScorer();
  const rank = score(ids);
  const category = categoryOf(rank);
  let best = ids;
  find: for (let a = 0; a < ids.length - 4; a++)
    for (let b = a + 1; b < ids.length - 3; b++)
      for (let c = b + 1; c < ids.length - 2; c++)
        for (let d = c + 1; d < ids.length - 1; d++)
          for (let e = d + 1; e < ids.length; e++) {
            const subset = [ids[a], ids[b], ids[c], ids[d], ids[e]];
            if (score(subset) === rank) {
              best = subset;
              break find;
            }
          }
  const first = (rank >> 16) & 15;
  const tiebreak = Array.from(
    { length: 5 },
    (_, i) => (rank >> ((4 - i) * 4)) & 15,
  ).filter(Boolean);
  const rankName = (value: number) =>
    [
      "",
      "",
      "Two",
      "Three",
      "Four",
      "Five",
      "Six",
      "Seven",
      "Eight",
      "Nine",
      "Ten",
      "Jack",
      "Queen",
      "King",
      "Ace",
    ][value];
  const name =
    category === 8 && first === 14
      ? "Royal flush"
      : `${categories[category]} · ${rankName(first)}${[0, 4, 5, 8].includes(category) ? " high" : ""}`;
  return {
    rank,
    category: categories[category],
    description: name,
    tiebreak,
    bestFive: best.map((id) => deck[id]),
  };
}
