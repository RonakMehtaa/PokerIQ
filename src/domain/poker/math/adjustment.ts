import { buildReplay, type ReplayInput } from "../replay";
import {
  calculateEquity,
  equityVersion,
  type EquityInput,
} from "../equity/calculate";
import { fraction, addFraction, type Fraction } from "../statistics/model";
import type { Card } from "../hand";

export const adjustmentVersion = "all-in-nlhe-1";
export const awardScale = 1_000_000n;
export const simulatedSamples = 100_000;
export const simulatedErrorLimit = 0.002;

export function awardAdjustment(
  net: bigint,
  award: bigint,
  pot: bigint,
  equity: Fraction,
) {
  const expected = fraction(pot * equity.numerator, equity.denominator);
  const delta = addFraction(expected, fraction(-award, 1n));
  return { expected, delta, adjusted: addFraction(fraction(net, 1n), delta) };
}

export function bettingLock(input: ReplayInput) {
  const { hand } = input;
  const explicit = hand.events.some(
    (e) => e.kind === "all_in" || ("allIn" in e && e.allIn === true),
  );
  const replay = buildReplay(input);
  const allIn =
    explicit ||
    replay.steps.some((step) =>
      [...(step.after.players?.values() ?? [])].some((p) => p.allIn),
    );
  if (!allIn) return { status: "ordinary" as const };
  const exclude = (reason: string) => ({ status: "excluded" as const, reason });
  if (hand.unit.kind !== "currency") return exclude("unsupported_game");
  if (hand.status !== "complete") return exclude("incomplete_hand");
  if (
    hand.issues.some((i) =>
      /cash.?out|insur|jackpot|promot/i.test(i.code + " " + i.message),
    )
  )
    return exclude("unsupported_settlement");
  if (
    (hand.runouts ?? 1) > 1 ||
    hand.events.some((e) => e.kind === "deal" && e.runout > 0) ||
    hand.cards.some((c) => c.location === "board" && c.runout > 0)
  )
    return exclude("multiple_runouts");
  const final = replay.at(replay.end);
  const settlement = final.settled;
  if (!settlement || settlement.pots.length !== 1)
    return exclude(settlement?.pots.length ? "side_pots" : "unreconciled");
  const pot = settlement.pots[0];
  if (pot.gross === null) return exclude("unreconciled");
  const rake = input.settlement?.rake ?? pot.rake;
  const fees = input.settlement?.fees ?? pot.fees;
  if (rake === null || fees === null) return exclude("unknown_deductions");
  if (
    !settlement.reconciled ||
    replay.issues.some((i) => i.severity === "error")
  )
    return exclude("unreconciled");
  const seats = final.snapshot.remainingSeats;
  if (!seats || !final.snapshot.players) return exclude("unknown_eligibility");
  if (seats.length < 2) return exclude("uncontested");
  const eligible = pot.eligibleSeats ?? seats;
  const matching = (a: readonly number[], b: readonly number[]) =>
    a.length === b.length && a.every((s) => b.includes(s));
  if (!matching(seats, eligible)) return exclude("unknown_eligibility");
  const awards = [...pot.awards, ...settlement.unallocatedAwards];
  const distributable = pot.gross - rake - fees;
  if (
    distributable <= 0n ||
    awards.some((a) => a.amount === null || !eligible.includes(a.seat)) ||
    awards.reduce((sum, a) => sum + (a.amount ?? 0n), 0n) !== distributable
  )
    return exclude("unreconciled");

  const lock = replay.steps.find((step) => {
    const a = step.after;
    if (
      !("seat" in step.event) ||
      !["post", "call", "bet", "raise", "fold", "check", "all_in"].includes(
        step.event.kind,
      ) ||
      a.minimumFullRaise === null ||
      !a.activeSeats ||
      a.activeSeats.length > 1 ||
      a.nextActor !== null ||
      !a.remainingSeats ||
      !matching(a.remainingSeats, eligible) ||
      !a.players
    )
      return false;
    const live = a.activeSeats[0];
    return (
      live === undefined ||
      a.remainingSeats.every(
        (seat) => a.players!.get(seat)!.street <= a.players!.get(live)!.street,
      )
    );
  });
  if (!lock) return exclude("lock_unknown");
  if (lock.event.street === "river") return exclude("river_complete");
  const street = lock.event.street;
  if (street !== "preflop" && street !== "flop" && street !== "turn")
    return exclude("lock_unknown");
  const checkpoint = replay.at(lock.index);
  const board = checkpoint.boards[0].cards.flatMap((card) =>
    card.card ? [card.card] : [],
  );
  if (board.length !== { preflop: 0, flop: 3, turn: 4 }[street])
    return exclude("unknown_board");
  if (final.boards[0].cards.some((c) => c.card === null))
    return exclude("incomplete_board");
  const full = replay.at(replay.end, true);
  const pocketRows = eligible.map((seat) => {
    const member = full.seats.find((s) => s.index === seat);
    return {
      seat,
      player: member?.playerId,
      position: member?.position ?? null,
      cards:
        member?.cards.flatMap((c) => (c.card ? [c.card] : [])) ??
        ([] as Card[]),
      contribution: final.snapshot.players!.get(seat)?.total,
      award: awards
        .filter((a) => a.seat === seat)
        .reduce((sum, a) => sum + (a.amount ?? 0n), 0n),
    };
  });
  if (pocketRows.some((p) => p.cards.length !== 2))
    return exclude("unknown_hole_cards");
  if (pocketRows.some((p) => p.contribution === undefined || !p.player))
    return exclude("unknown_eligibility");
  const equityInput: EquityInput = {
    board,
    dead: [],
    players: pocketRows.map((p) => ({ kind: "known", cards: p.cards })),
  };
  return {
    status: "eligible" as const,
    street,
    sequence: lock.event.sequence,
    above: pot.index,
    distributable,
    pockets: pocketRows,
    equityInput,
  };
}

export function calculateAdjustment(
  lock: Extract<ReturnType<typeof bettingLock>, { status: "eligible" }>,
  seed: number,
) {
  const equity = calculateEquity(lock.equityInput, {
    seed,
    samples: simulatedSamples,
  });
  if (
    equity.players.some(
      (p) => p.stdError !== null && p.stdError > simulatedErrorLimit,
    )
  )
    throw new RangeError(
      "Simulation did not meet the adjustment precision requirement.",
    );
  const quotas = equity.players.map((p, i) => {
    const n = lock.distributable * p.equity.numerator * awardScale,
      d = p.equity.denominator;
    return { i, floor: n / d, rem: n % d, den: d };
  });
  const remaining =
    lock.distributable * awardScale -
    quotas.reduce((sum, q) => sum + q.floor, 0n);
  const ranked = [...quotas].sort((a, b) => {
    const diff = b.rem * a.den - a.rem * b.den;
    return diff === 0n
      ? lock.pockets[a.i].seat - lock.pockets[b.i].seat
      : diff > 0n
        ? 1
        : -1;
  });
  for (let i = 0; i < Number(remaining); i++) ranked[i].floor++;
  return {
    version: adjustmentVersion,
    engine: equityVersion,
    method: equity.method,
    seed: equity.seed,
    samples: equity.completedSamples,
    outcomes: equity.outcomes,
    street: lock.street,
    sequence: lock.sequence,
    pot: lock.above,
    distributable: lock.distributable,
    players: lock.pockets.map((p, i) => {
      const net = p.award - p.contribution!;
      const delta = quotas[i].floor - p.award * awardScale;
      return {
        seat: p.seat,
        player: p.player!,
        position: p.position,
        cards: p.cards,
        net,
        award: p.award,
        expectedMicro: quotas[i].floor,
        deltaMicro: delta,
        adjustedMicro: net * awardScale + delta,
        equity: equity.players[i].equity,
        error: equity.players[i].stdError,
      };
    }),
  };
}
