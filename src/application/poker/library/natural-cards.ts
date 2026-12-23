import type { BuilderDraft } from "./model";
import { extent, type Round } from "./text-entry";

const ranks = "23456789TJQKA";
const names =
  "two three four five six seven eight nine ten jack queen king ace".split(" ");
const suits = "sdch";
const suitNames = "spade diamond club heart".split(" ");
export const symbols = (cards: string[]) =>
  cards.map((c) => c[0] + "♠♦♣♥"[suits.indexOf(c[1])]).join(" ");

export function streetCards(d: BuilderDraft, street: Round) {
  return street === "preflop"
    ? (d.seats.find((s) => s.index === d.hero)?.cards ?? [null, null])
    : d.board.slice(street === "flop" ? 0 : extent(street) - 1, extent(street));
}

// Small bounded search (at most 4³ combinations) so an assigned suit never
// takes a card needed by a later explicit slot.
export function withCards(
  d: BuilderDraft,
  street: Round,
  description: string,
  correct = false,
) {
  const old = streetCards(d, street);
  let text = description
    .toLowerCase()
    .trim()
    .replace(/^(?:the |a (?=(?:diamond|heart|spade|club)))/, "")
    .replace(/^pocket sixes$/, "six six")
    .replace(/^pocket (\w+)s$/, "$1 $1")
    .replace(
      /^([2-9tjqka]{2})([so])$/,
      (_, r, k) => r + (k === "s" ? " suited" : " offsuit"),
    )
    .replace(/\b10\b/g, "t")
    .replace(/\b(?:of|with)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (
    correct &&
    old.length === 1 &&
    old[0] &&
    /^(heart|club|diamond|spade)s?$/.test(text)
  )
    text = old[0][0].toLowerCase() + " " + text;
  const tone = /\b(?:two|2) (hearts|diamonds|spades|clubs)\b/.exec(text);
  const distinct = /\brainbow\b/.test(text)
    ? 3
    : /\b(?:offsuit|two[ -]?tone)\b/.test(text) || tone
      ? 2
      : /\b(?:monotone|suited)\b/.test(text)
        ? 1
        : 0;
  if (tone) text = text.replace(tone[0], "");
  text = text.replace(
    /\b(?:rainbow|offsuit|suited|two[ -]?tone|monotone)\b/g,
    "",
  );
  const values: string[] = [],
    fixed: string[] = [];
  for (const token of text.trim().split(/\s+/)) {
    const r = names.indexOf(token),
      s = suitNames.indexOf(token.replace(/s$/, ""));
    if (r >= 0) values.push(ranks[r]);
    else if (s >= 0) fixed.push(suits[s]);
    else if (/^[2-9tjqka]+$/.test(token)) values.push(...token.toUpperCase());
    else if (/^[2-9tjqka][sdch]$/.test(token)) {
      fixed[values.length] = token[1];
      values.push(token[0].toUpperCase());
    } else throw new Error("Check the card description or use the picker.");
  }
  if (values.length !== old.length || fixed.length > values.length)
    throw new Error("Check the number of cards for " + street + ".");
  if (distinct === 1 && fixed.length === 1)
    while (fixed.length < values.length) fixed.push(fixed[0]);
  const occupied = new Set([
    ...d.seats.flatMap((s) => s.cards),
    ...d.board,
    ...(d.runouts ?? []).flat(),
  ]);
  old.forEach((c) => occupied.delete(c));
  function choose(cards: string[]): string[] | undefined {
    const i = cards.length;
    if (i === values.length) {
      const used = cards.map((c) => c[1]);
      if (distinct && new Set(used).size !== distinct) return;
      if (tone && used.filter((s) => s === tone[1][0]).length !== 2) return;
      return cards;
    }
    for (const suit of fixed[i] || suits) {
      const card = values[i] + suit;
      if (!correct && old[i] && old[i] !== card) continue;
      if (occupied.has(card) || cards.includes(card)) continue;
      const result = choose([...cards, card]);
      if (result) return result;
    }
  }
  const cards = choose([]);
  if (!cards)
    throw new Error(
      "These suits or ranks conflict with known cards. Check for duplicates or use Change to replace cards.",
    );
  const inferred = cards.filter(
    (c, i) =>
      !fixed[i] &&
      (correct || !old[i] || d.inferredSuits?.[street]?.includes(c)),
  );
  const changed = {
    ...d,
    inferredSuits: { ...d.inferredSuits, [street]: inferred },
  };
  if (street === "preflop")
    return {
      ...changed,
      seats: d.seats.map((s) => (s.index === d.hero ? { ...s, cards } : s)),
    };
  const board = d.board.slice();
  board.splice(extent(street) - cards.length, cards.length, ...cards);
  return { ...changed, board };
}
