import { buildReplay, type ReplayInput } from "../replay";
import { fraction, addFraction, type Fraction } from "../statistics/model";
import type { Card } from "../hand";

export const min = (a: bigint, b: bigint) => (a < b ? a : b);

export function potOdds(pot: bigint, call: bigint) {
  if (pot < 0n || call < 0n || pot + call === 0n) return null;
  return {
    call,
    before: pot,
    after: pot + call,
    required: fraction(call, pot + call),
    odds: call === 0n ? null : fraction(pot, call),
  };
}
export function stackToPot(stack: bigint, pot: bigint) {
  return stack >= 0n && pot > 0n ? fraction(stack, pot) : null;
}
function probability(value: Fraction) {
  return (
    value.denominator > 0n &&
    value.numerator >= 0n &&
    value.numerator <= value.denominator
  );
}
export function callValue(
  pot: bigint,
  call: bigint,
  share: Fraction,
  deductions = 0n,
) {
  const odds = potOdds(pot, call);
  if (
    !odds ||
    !probability(share) ||
    deductions < 0n ||
    deductions > odds.after
  )
    return null;
  const gross = fraction(share.numerator * odds.after, share.denominator);
  const expected = fraction(
    share.numerator * (odds.after - deductions),
    share.denominator,
  );
  return {
    gross,
    expected,
    incremental: addFraction(expected, fraction(-call, 1n)),
    fold: fraction(0n, 1n),
  };
}

export type OutcomeBranch = {
  label: string;
  probability: Fraction;
  share: Fraction;
  opponent: bigint;
  deductions: bigint;
};
export function hypothetical(
  pot: bigint,
  risk: bigint,
  branches: readonly OutcomeBranch[],
) {
  if (pot < 0n || risk < 0n || branches.length < 1 || branches.length > 12)
    return null;
  const names = new Set(branches.map((b) => b.label.trim().toLowerCase()));
  if (names.has("") || names.size !== branches.length) return null;
  let mass = fraction(0n, 1n),
    expected = fraction(0n, 1n);
  const weighted: Fraction[] = [];
  for (const branch of branches) {
    if (!probability(branch.probability) || branch.opponent < 0n) return null;
    const result = callValue(
      pot + branch.opponent,
      risk,
      branch.share,
      branch.deductions,
    );
    if (!result) return null;
    const chance = branch.probability;
    mass = addFraction(mass, chance);
    const value = fraction(
      chance.numerator * result.incremental.numerator,
      chance.denominator * result.incremental.denominator,
    );
    weighted.push(value);
    expected = addFraction(expected, value);
  }
  return mass.numerator === mass.denominator ? { expected, weighted } : null;
}

export function decisionState(
  input: ReplayInput,
  sequence: number,
  hindsight = false,
  replay = buildReplay(input),
) {
  const decisionIndex = replay.steps.findIndex(
    ({ event }) => event.sequence === sequence,
  );
  const action = replay.steps[decisionIndex];
  if (
    !action ||
    !("seat" in action.event) ||
    !["check", "fold", "call", "bet", "raise", "all_in"].includes(
      action.event.kind,
    )
  )
    return null;
  const { event, before, after } = action;
  if (!("seat" in event)) return null;
  const actor = before.players?.get(event.seat);
  const observed = replay.at(decisionIndex);
  const visible = hindsight ? replay.at(decisionIndex, true) : observed;
  const stage = visible.seats.filter(
    (s) =>
      before.remainingSeats?.includes(s.index) ??
      (!s.folded && s.dealtIn !== false),
  );
  const board = observed.boards[0].cards.map((c) => c.card);
  const pockets = stage.map((s) => ({
    seat: s.index,
    cards: s.cards.map((c) => c.card),
  }));
  // No canonical field identifies a card as dead at this decision. Folded
  // pockets and later runout cards remain outside the dead-card input.
  const dead: Card[] = [];
  const remaining = before.remainingSeats;
  const live = before.activeSeats;
  const standard =
    before.minimumFullRaise !== null && before.nextActor === event.seat;
  const owed =
    actor && before.currentBet !== null && remaining && live
      ? (live.length === 1
          ? remaining
              .filter((s) => s !== event.seat)
              .reduce((price, s) => {
                const current = before.players?.get(s)?.street ?? 0n;
                return current > price ? current : price;
              }, 0n)
          : before.currentBet) - actor.street
      : null;
  const amountToCall = owed === null ? null : owed > 0n ? owed : 0n;
  const call =
    standard && amountToCall !== null && actor?.remaining != null
      ? min(amountToCall, actor.remaining)
      : null;
  const cap = actor && call !== null ? actor.total + call : null;
  const price =
    cap === null || !before.players
      ? null
      : [...before.players.values()].reduce(
          (sum, p) => sum + min(p.total, cap),
          0n,
        );
  const joinedLayers =
    (cap !== null &&
      remaining?.some((seat) => {
        const p = before.players?.get(seat);
        return seat !== event.seat && p?.allIn && p.total < cap;
      })) ||
    false;
  const prior = replay.steps
    .slice(0, decisionIndex)
    .reverse()
    .find(
      (s) =>
        s.event.street === event.street &&
        "seat" in s.event &&
        s.event.seat !== event.seat &&
        ["bet", "raise", "all_in"].includes(s.event.kind) &&
        s.before.currentBet !== null &&
        s.after.currentBet !== null &&
        s.after.currentBet > s.before.currentBet,
    );
  const effective = stage
    .filter((s) => s.index !== event.seat)
    .map((s) => {
      const opponent = before.players?.get(s.index);
      const stack =
        actor?.remaining != null && opponent?.remaining != null
          ? min(actor.remaining, opponent.remaining)
          : null;
      return {
        seat: s.index,
        stack,
        spr: stack === null || price === null ? null : stackToPot(stack, price),
      };
    });
  const terminal =
    after.activeSeats !== null &&
    after.activeSeats.length <= 1 &&
    after.nextActor === null &&
    (event.kind === "call" || event.kind === "all_in") &&
    call !== null &&
    action.contribution === call;
  return {
    street: event.street,
    actor: event.seat,
    sequence,
    recordedAction: event.kind,
    totalPot: before.pot,
    contributed: actor?.street ?? null,
    stack: actor?.remaining ?? null,
    amountToCall,
    call,
    eligiblePot: price,
    potOdds: price === null || call === null ? null : potOdds(price, call),
    opponentIncrement: prior?.contribution ?? null,
    opponentRaiseTo:
      prior && "raiseTo" in prior.event ? prior.event.raiseTo : null,
    effective,
    terminal,
    joinedLayers,
    board,
    pockets,
    dead,
    hindsight,
    evidence:
      (input.hand.status === "complete" || input.studyPrefix) &&
      standard &&
      price !== null
        ? ("verified" as const)
        : price !== null
          ? ("partial" as const)
          : ("unavailable" as const),
  };
}

export function streetSPR(input: ReplayInput, replay = buildReplay(input)) {
  return (["flop", "turn", "river"] as const).flatMap((street) => {
    const first = replay.steps.find(
      (s) =>
        s.event.kind === "deal" &&
        s.event.runout === 0 &&
        s.event.street === street,
    );
    if (!first) return [];
    const { pot, players, remainingSeats } = first.after;
    return [
      {
        street,
        pot,
        opponents: (remainingSeats ?? []).flatMap((seat) => {
          if (seat === input.hand.heroSeat || input.hand.heroSeat === null)
            return [];
          const ours = players?.get(input.hand.heroSeat),
            theirs = players?.get(seat);
          const stack =
            ours?.remaining != null && theirs?.remaining != null
              ? min(ours.remaining, theirs.remaining)
              : null;
          const eligible =
            ours && ours.remaining !== null && players
              ? [...players.values()].reduce(
                  (sum, p) => sum + min(p.total, ours.total + ours.remaining!),
                  0n,
                )
              : null;
          return [
            {
              seat,
              stack,
              spr:
                stack === null || eligible === null
                  ? null
                  : stackToPot(stack, eligible),
            },
          ];
        }),
      },
    ];
  });
}
