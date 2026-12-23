import type { Hand, Position, Street } from "./hand";
import type { Ledger, LedgerSnapshot } from "./ledger";

export function dealtInSeats(hand: Hand): number[] | null {
  return hand.seats.some((seat) => seat.dealtIn === null)
    ? null
    : hand.seats
        .filter((seat) => seat.dealtIn)
        .map((seat) => seat.index)
        .sort((a, b) => a - b);
}

const earlyPositions: Readonly<Record<number, readonly Position[]>> = {
  3: [],
  4: ["CO"],
  5: ["HJ", "CO"],
  6: ["UTG", "HJ", "CO"],
  7: ["UTG", "LJ", "HJ", "CO"],
  8: ["UTG", "UTG+1", "LJ", "HJ", "CO"],
  9: ["UTG", "UTG+1", "MP", "LJ", "HJ", "CO"],
  10: ["UTG", "UTG+1", "UTG+2", "MP", "LJ", "HJ", "CO"],
};

export function derivePositions(
  hand: Hand,
): ReadonlyMap<number, Position> | null {
  const seats = dealtInSeats(hand);
  if (!seats || hand.buttonSeat === null || !seats.includes(hand.buttonSeat))
    return null;
  const index = seats.indexOf(hand.buttonSeat);
  const order = [...seats.slice(index), ...seats.slice(0, index)];
  const labels = tablePositions(order.length);
  if (!labels) return null;
  const result = new Map(order.map((seat, i) => [seat, labels[i]]));
  for (const event of hand.events) {
    if (event.kind !== "post") continue;
    const label = result.get(event.seat);
    if (
      event.forcedBet === "small_blind" &&
      label !== "SB" &&
      label !== "BTN_SB"
    )
      return null;
    if (event.forcedBet === "big_blind" && label !== "BB") return null;
  }
  return result;
}

export function tablePositions(count: number): readonly Position[] | undefined {
  return count === 2
    ? ["BTN_SB", "BB"]
    : earlyPositions[count] && ["BTN", "SB", "BB", ...earlyPositions[count]];
}

export function effectiveStack(
  hand: Hand,
  first: number,
  second: number,
): bigint | null {
  if (first === second) return null;
  const a = hand.seats.find(
    (seat) => seat.index === first && seat.dealtIn === true,
  )?.startingStack;
  const b = hand.seats.find(
    (seat) => seat.index === second && seat.dealtIn === true,
  )?.startingStack;
  return a == null || b == null ? null : a < b ? a : b;
}

export function playersAtStreet(
  hand: Hand,
  ledger: Ledger,
  street: Street,
): readonly number[] | null {
  if (street === "preflop") return dealtInSeats(hand);
  return (
    ledger.actions.find(({ before }) => before.street === street)?.before
      .remainingSeats ?? null
  );
}

export function effectiveStackAt(
  snapshot: LedgerSnapshot,
  first: number,
  second: number,
): bigint | null {
  if (
    first === second ||
    !snapshot.remainingSeats?.includes(first) ||
    !snapshot.remainingSeats.includes(second)
  )
    return null;
  const a = snapshot.players?.get(first)?.remaining;
  const b = snapshot.players?.get(second)?.remaining;
  return a == null || b == null ? null : a < b ? a : b;
}
