import { randomUUID } from "node:crypto";
import type {
  CardObservation,
  Event,
  Hand,
  Pot,
  Seat,
} from "@/domain/poker/hand";
import { derivePositions } from "@/domain/poker/context";
import { validateReplay } from "@/domain/poker/replay-validation";
import { isCard } from "@/domain/poker/validate";
import { ImportError } from "../imports/model";
import { object, str } from "../live/validation";
import { minor } from "../live/model";

import { streets, verbs } from "./model";

const invalid = (message: string): never => {
  throw new ImportError(400, "invalid_builder", message);
};
const list = (value: unknown, max: number) =>
  Array.isArray(value) && value.length <= max
    ? (value as unknown[])
    : invalid("A builder section exceeds its limit.");
const integer = (value: unknown, min: number, max: number) =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max
    ? value
    : invalid("Select a valid seat or table size.");

export function buildManual(
  value: unknown,
  identity: { id: string; namespace: string; nativeId: string | null },
  tournamentId: string | null,
) {
  const d = object(value);
  const capacity = integer(d.capacity, 2, 10),
    scale = d.mode === "tournament" ? 0 : integer(d.scale, 0, 6);
  if (d.mode !== "cash" && d.mode !== "tournament")
    invalid("Select a game type.");
  const currency = d.mode === "cash" ? str(d.currency, 3) : null;
  if (currency && !/^[A-Z]{3}$/.test(currency))
    invalid("Enter a three-letter currency code.");
  const money = (value: unknown) => {
    const amount = minor(str(value, 30), scale);
    return amount !== null && amount < 0n
      ? invalid("Amounts must be nonnegative.")
      : amount;
  };
  const pickSeat = (seat: unknown) => integer(seat, 1, capacity);
  const cards: CardObservation[] = [];
  const players: { token: string; source_key: string; alias: string }[] = [];
  function observe(
    values: unknown,
    where:
      | { location: "hole"; seat: number }
      | { location: "board"; runout: number },
    max: number,
    sequence: number | null = null,
    offset = 0,
  ) {
    list(values, max).forEach((card, i) => {
      if (card === null || card === "") return;
      if (!isCard(card)) return invalid("Choose a valid playing card.");
      cards.push({
        ...where,
        slot: i + 1 + offset,
        card,
        visibility: "known",
        firstObservedAt: sequence,
      });
    });
  }
  const seats: Seat[] = list(d.seats, 10).map((v) => {
    const row = object(v),
      index = pickSeat(row.index),
      alias = str(row.alias, 80);
    const playerId = alias ? randomUUID() : null;
    if (playerId)
      players.push({
        token: playerId,
        alias,
        source_key: "manual:" + identity.id + ":" + alias,
      });
    observe(row.cards, { location: "hole", seat: index }, 2);
    return {
      index,
      playerId,
      startingStack: money(row.start),
      endingStack: money(row.end),
      position: null,
      dealtIn: true,
    };
  });
  const board = list(d.board, 5);
  const branches =
    d.runouts === undefined
      ? []
      : list(d.runouts, 6).map((row) => list(row, 5));
  const actions = list(d.actions, 200).map(object);
  let sequence = 0;
  const events: Event[] = [];
  for (const [streetIndex, street] of streets.entries()) {
    const start =
      street === "flop"
        ? 0
        : street === "turn"
          ? 3
          : street === "river"
            ? 4
            : -1;
    const end = street === "flop" ? 3 : start + 1;
    if (start >= 0) {
      const observed = board.slice(start, end);
      if (observed.some(Boolean)) {
        events.push({ kind: "deal", street, sequence, runout: 0 });
        observe(
          observed,
          { location: "board", runout: 0 },
          3,
          sequence++,
          start,
        );
      }
      for (const [index, branch] of branches.entries()) {
        const extra = branch.slice(start, end);
        if (extra.some(Boolean)) {
          events.push({ kind: "deal", street, sequence, runout: index + 1 });
          observe(
            extra,
            { location: "board", runout: index + 1 },
            3,
            sequence++,
            start,
          );
        }
      }
    }
    for (const a of actions.filter((a) => a.street === street)) {
      const seat = pickSeat(a.seat),
        kind = verbs.find((k) => k === a.kind);
      const base = { sequence: sequence++, street, seat };
      if (!kind) invalid("Choose a supported action.");
      if (
        kind === "check" ||
        kind === "fold" ||
        kind === "show" ||
        kind === "muck"
      )
        events.push({ ...base, kind });
      else if (kind === "return")
        events.push({ ...base, kind, amount: money(a.amount) });
      else if (
        kind === "call" ||
        kind === "bet" ||
        kind === "raise" ||
        kind === "all_in"
      )
        events.push({
          ...base,
          kind,
          contributed: money(a.amount),
          raiseTo:
            kind === "raise" || kind === "all_in" ? money(a.target) : null,
          allIn: kind === "all_in" || a.allIn === true ? true : null,
        });
      else if (
        kind === "small_blind" ||
        kind === "big_blind" ||
        kind === "posted_blind" ||
        kind === "ante" ||
        kind === "dead_blind" ||
        kind === "straddle"
      )
        events.push({
          ...base,
          kind: "post",
          forcedBet: kind,
          contributed: money(a.amount),
          allIn: a.allIn === true ? true : null,
        });
    }
    if (
      streetIndex === 0 &&
      actions.some((a) => !streets.some((s) => a.street === s))
    )
      invalid("Choose a valid street.");
  }
  const pots: Pot[] = list(d.pots, 10).map((v, index) => {
    const p = object(v);
    return {
      index,
      gross: money(p.gross),
      rake: money(p.rake),
      fees: money(p.fees),
      evidence: { kind: "asserted" },
      eligibleSeats:
        p.eligible === null ? null : list(p.eligible, 10).map(pickSeat),
      awards: list(p.awards, 40).map((v) => {
        const a = object(v);
        return {
          seat: pickSeat(a.seat),
          runout: integer(a.runout, 0, 6),
          amount: money(a.amount),
        };
      }),
    };
  });
  const occurred = str(d.occurred, 35);
  if (occurred && !Number.isFinite(Date.parse(occurred)))
    invalid("Enter a valid hand date.");
  const heroSeat = d.hero === 0 ? null : pickSeat(d.hero),
    buttonSeat = d.button === 0 ? null : pickSeat(d.button);
  if (buttonSeat !== null && !seats.some((s) => s.index === buttonSeat))
    invalid("The button must reference an occupied seat.");
  if (d.mode === "tournament" && !tournamentId)
    invalid("Select or name a tournament.");
  const hand: Hand = {
    ...identity,
    variant: "nlhe",
    status: d.complete === true ? "complete" : "partial",
    occurredAt: occurred ? new Date(occurred).toISOString() : null,
    sourceTimezone: null,
    sourceOffsetMinutes: null,
    capacity,
    buttonSeat,
    heroSeat,
    smallBlind: money(d.small),
    bigBlind: money(d.big),
    ante: money(d.ante),
    runouts: branches.length || (board.some(Boolean) ? 1 : null),
    unit:
      d.mode === "cash"
        ? { kind: "currency", currency: currency ?? "", scale }
        : { kind: "chips", tournamentId: tournamentId! },
    seats,
    events,
    cards,
    pots,
    provenance: { origin: "manual", source: null },
    issues: [],
  };
  if (
    d.complete === true &&
    (seats.length < 2 ||
      !pots.some((p) => p.awards.length) ||
      !events.length ||
      hand.bigBlind === null ||
      hand.smallBlind === null)
  )
    invalid(
      "A complete reconstruction needs participating seats, blinds, actions and observed awards.",
    );
  const positions = derivePositions(hand);
  hand.seats = seats.map((s) => ({
    ...s,
    position: positions?.get(s.index) ?? null,
  }));
  const ledger = validateReplay(hand);
  // Complete revisions require a defensible replay. Partial revisions preserve
  // gaps and first validate the actual canonical shapes in the existing mapper.
  if (d.complete === true && ledger.issues.length)
    invalid(ledger.issues[0].message);
  if (d.complete !== true) {
    hand.issues = ledger.issues.filter((i) => i.severity === "warning");
  }
  return { hand, players, ledger, positions: positions !== null };
}
