import { dealtInSeats } from "../context";
import type { Hand, Street } from "../hand";
import type { Ledger, LedgerSnapshot } from "../ledger";
import { startingHand } from "./starting-hand";
import type { Decision } from "./evidence";

export type Relative = "ip" | "oop" | "first" | "middle" | "last" | "unknown";
export function relativePosition(
  button: number | null,
  snapshot: LedgerSnapshot,
  seat: number,
): Relative {
  if (
    button === null ||
    !snapshot.activeSeats?.includes(seat) ||
    snapshot.activeSeats.length < 2
  )
    return "unknown";
  const order = [...snapshot.activeSeats].sort(
    (a, b) => Number(a <= button) - Number(b <= button) || a - b,
  );
  const index = order.indexOf(seat);
  if (order.length === 2) return index === 0 ? "oop" : "ip";
  return index === 0 ? "first" : index === order.length - 1 ? "last" : "middle";
}
export function roundClosed(replay: Ledger, street: Street, complete: boolean) {
  const order: readonly Street[] = [
    "preflop",
    "flop",
    "turn",
    "river",
    "showdown",
    "settlement",
  ];
  return (
    replay.actions.some(
      (a) =>
        order.indexOf(a.before.street) > order.indexOf(street) &&
        a.before.players !== null,
    ) ||
    (complete &&
      replay.final.players !== null &&
      order.indexOf(replay.final.street) >= order.indexOf(street))
  );
}
export function handDimensions(
  hand: Hand,
  replay: Ledger,
  pre: Decision[],
  seat: number,
  unusual: boolean,
  invalid: boolean,
) {
  const dealt = dealtInSeats(hand);
  const valid = !invalid && !unusual;
  const closed =
    valid && roundClosed(replay, "preflop", hand.status === "complete");
  const full = pre.filter((d) => d.increase && d.fullRaise === true).length;
  const pot = !closed
    ? "unknown"
    : full >= 3
      ? "four_bet_plus"
      : full === 2
        ? "three_bet"
        : full === 1
          ? "single_raised"
          : pre.some((d) => d.increase)
            ? "unknown"
            : pre.some((d) => d.kind === "call")
              ? "limped"
              : "unraised";
  const deal = valid
    ? replay.actions.find(
        (a) =>
          a.event.kind === "deal" &&
          a.event.street === "flop" &&
          a.before.remainingSeats !== null,
      )
    : undefined;
  const flopPlayers =
    deal?.before.remainingSeats?.length ??
    (closed &&
    replay.final.street === "preflop" &&
    replay.final.remainingSeats?.length === 1
      ? 0
      : null);
  const stack = hand.seats.find((s) => s.index === seat)?.startingStack;
  const others =
    dealt
      ?.filter((s) => s !== seat)
      .map(
        (index) => hand.seats.find((s) => s.index === index)?.startingStack,
      ) ?? [];
  const max = others.every((a): a is bigint => a != null)
    ? others.reduce((a, b) => (a > b ? a : b), 0n)
    : null;
  const eff =
    stack != null && max !== null && max > 0n && dealt?.includes(seat)
      ? stack < max
        ? stack
        : max
      : null;
  const blind = hand.bigBlind;
  const depth =
    eff === null || blind === null || blind === 0n
      ? "unknown"
      : eff < 20n * blind
        ? "under20"
        : eff < 40n * blind
          ? "20to39"
          : eff < 80n * blind
            ? "40to79"
            : eff < 120n * blind
              ? "80to119"
              : "120plus";
  const hole = hand.cards.filter(
    (c) => c.location === "hole" && c.seat === seat,
  );
  const cards = startingHand(
    hole.find((c) => c.slot === 1)?.card ?? null,
    hole.find((c) => c.slot === 2)?.card ?? null,
  );
  const firstFlop = valid
    ? replay.actions.find(
        (a) =>
          "seat" in a.event &&
          a.event.seat === seat &&
          a.before.street === "flop" &&
          a.before.activeSeats?.includes(seat),
      )
    : undefined;
  return {
    pot,
    tableSize: dealt?.length ?? null,
    flopPlayers,
    flopCohort:
      flopPlayers === null
        ? "unknown"
        : flopPlayers >= 3
          ? "multiway"
          : flopPlayers === 2
            ? "heads_up"
            : "no_flop",
    flopPosition: firstFlop
      ? relativePosition(hand.buttonSeat, firstFlop.before, seat)
      : "unknown",
    aggressor: !closed
      ? "unknown"
      : replay.lastPreflopAggressor === null
        ? "none"
        : replay.lastPreflopAggressor === seat
          ? "yes"
          : "no",
    depth,
    starting: cards.className,
    cardCoverage: cards.coverage,
  };
}
