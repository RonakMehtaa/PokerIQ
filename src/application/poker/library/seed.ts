import type { Hand } from "@/domain/poker/hand";
import type { LiveDraft } from "../live/model";
import { displayMinor } from "../live/model";
import { verbs, type BuilderDraft } from "./model";

export const blankBuilder: BuilderDraft = {
  mode: "cash",
  currency: "CAD",
  scale: 2,
  tournament: "",
  occurred: "",
  capacity: 6,
  button: 0,
  hero: 0,
  small: "1",
  big: "2",
  ante: "",
  seats: [],
  board: [null, null, null, null, null],
  actions: [],
  pots: [],
  complete: false,
};

export function builderSeed(
  hand: Hand,
  aliases: { id: string; alias: string | null }[],
  quick?: LiveDraft,
): BuilderDraft {
  const scale = hand.unit.kind === "currency" ? hand.unit.scale : 0;
  const value = (amount: bigint | null) =>
    amount === null ? "" : displayMinor(amount, scale);
  const board = (runout: number) =>
    Array.from(
      { length: 5 },
      (_, i) =>
        hand.cards.find(
          (c) =>
            c.location === "board" && c.runout === runout && c.slot === i + 1,
        )?.card ?? null,
    );
  const mapped: BuilderDraft["actions"] = hand.events.flatMap((e) => {
    if (!("seat" in e) || e.street === "settlement") return [];
    const kind = e.kind === "post" ? e.forcedBet : e.kind;
    if (!verbs.some((v) => v === kind) || kind === "other") return [];
    return [
      {
        street: e.street,
        seat: e.seat,
        kind,
        amount:
          "contributed" in e
            ? value(e.contributed)
            : e.kind === "return"
              ? value(e.amount)
              : "",
        target: "raiseTo" in e ? value(e.raiseTo) : "",
        allIn: "allIn" in e && e.allIn === true,
      },
    ];
  });
  return {
    ...blankBuilder,
    mode: hand.unit.kind === "currency" ? "cash" : "tournament",
    currency: hand.unit.kind === "currency" ? hand.unit.currency : "CAD",
    scale,
    tournament: hand.unit.kind === "chips" ? hand.unit.tournamentId : "",
    occurred: hand.occurredAt ?? "",
    capacity: hand.capacity,
    button: hand.buttonSeat ?? 0,
    hero: hand.heroSeat ?? 0,
    small: value(hand.smallBlind),
    big: value(hand.bigBlind),
    ante: value(hand.ante),
    complete: hand.status === "complete" && hand.provenance.origin === "manual",
    seats: hand.seats.map((s) => ({
      index: s.index,
      alias:
        aliases.find((a) => a.id === s.playerId)?.alias ??
        (s.index === hand.heroSeat ? "Hero" : ""),
      start: value(s.startingStack),
      end: value(s.endingStack),
      cards: [1, 2].map(
        (i) =>
          hand.cards.find(
            (c) => c.location === "hole" && c.seat === s.index && c.slot === i,
          )?.card ??
          (s.index === hand.heroSeat ? (quick?.hole[i - 1] ?? null) : null),
      ),
    })),
    board: board(0),
    runouts: Array.from({ length: Math.min(hand.runouts ?? 0, 6) }, (_, i) =>
      board(i + 1),
    ).filter((b) => b.some(Boolean)),
    actions: mapped,
    pots: hand.pots.map((p) => ({
      gross: value(p.gross),
      rake: value(p.rake),
      fees: value(p.fees),
      eligible: p.eligibleSeats ? [...p.eligibleSeats] : null,
      awards: p.awards.map((a) => ({ ...a, amount: value(a.amount) })),
    })),
  };
}
