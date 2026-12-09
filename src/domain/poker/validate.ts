import {
  positions,
  type Card,
  type Hand,
  type Position,
  type SourceLocation,
  type ValidationIssue,
} from "./hand";

export function isPosition(value: unknown): value is Position {
  return positions.some((position) => position === value);
}
import { isAmount } from "./integer";

export function isCard(value: unknown): value is Card {
  return typeof value === "string" && /^[2-9TJQKA][cdhs]$/.test(value);
}

export function validateHand(hand: Hand): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  function fail(path: string, code: string, message: string) {
    issues.push({ severity: "error", path, code, message });
  }

  function amount(path: string, value: bigint | null) {
    if (value !== null && !isAmount(value))
      fail(path, "invalid_amount", "Expected a nonnegative bigint amount.");
  }

  function source(path: string, value: SourceLocation | null | undefined) {
    if (!value) return;
    const { byteFrom, byteTo } = value;
    if (
      !value.sourceRecordId ||
      (byteFrom === null) !== (byteTo === null) ||
      (byteFrom !== null &&
        byteTo !== null &&
        (!Number.isSafeInteger(byteFrom) ||
          !Number.isSafeInteger(byteTo) ||
          byteFrom < 0 ||
          byteTo <= byteFrom))
    ) {
      fail(
        path,
        "invalid_source",
        "Expected an ordered half-open byte span or an unknown span.",
      );
    }
  }

  function inBounds(seat: number) {
    return Number.isInteger(seat) && seat > 0 && seat <= hand.capacity;
  }

  function runoutValid(runout: number, minimum: number) {
    return (
      Number.isSafeInteger(runout) &&
      runout >= minimum &&
      (hand.runouts === null || runout <= hand.runouts)
    );
  }

  if (
    !Number.isInteger(hand.capacity) ||
    hand.capacity < 2 ||
    hand.capacity > 10
  )
    fail("capacity", "invalid_capacity", "Expected a table for 2 to 10 seats.");
  if (hand.buttonSeat !== null && !inBounds(hand.buttonSeat))
    fail("buttonSeat", "invalid_seat", "Button seat is outside the table.");
  if (hand.runouts !== null && !runoutValid(hand.runouts, 1))
    fail("runouts", "invalid_runout", "Expected a positive runout count.");
  if (
    hand.unit.kind === "currency" &&
    (!/^[A-Z]{3}$/.test(hand.unit.currency) ||
      !Number.isInteger(hand.unit.scale) ||
      hand.unit.scale < 0 ||
      hand.unit.scale > 6)
  )
    fail(
      "unit",
      "invalid_unit",
      "Expected a currency code and an integer scale from 0 through 6.",
    );
  if (hand.unit.kind === "chips" && !hand.unit.tournamentId)
    fail("unit", "invalid_unit", "Chip units must identify the tournament.");
  if (
    hand.occurredAt !== null &&
    (!/Z$/.test(hand.occurredAt) ||
      !Number.isFinite(Date.parse(hand.occurredAt)))
  )
    fail("occurredAt", "invalid_timestamp", "Expected a UTC timestamp.");
  if (
    hand.sourceOffsetMinutes !== null &&
    (!Number.isInteger(hand.sourceOffsetMinutes) ||
      Math.abs(hand.sourceOffsetMinutes) > 840)
  )
    fail(
      "sourceOffsetMinutes",
      "invalid_offset",
      "Expected an offset between −14 and +14 hours.",
    );
  if (hand.provenance.origin === "import" && !hand.provenance.source)
    fail(
      "provenance",
      "missing_source",
      "An imported revision needs a source record.",
    );
  source("provenance.source", hand.provenance.source);
  for (const field of ["smallBlind", "bigBlind", "ante"] as const)
    amount(field, hand[field]);

  const seats = new Set<number>();
  for (const [i, seat] of hand.seats.entries()) {
    if (!inBounds(seat.index) || seats.has(seat.index))
      fail(
        `seats.${i}`,
        "invalid_seat",
        "Seat is out of bounds or duplicated.",
      );
    seats.add(seat.index);
    if (seat.position !== null && !isPosition(seat.position))
      fail(
        `seats.${i}.position`,
        "invalid_position",
        "Unknown table position.",
      );
    amount(`seats.${i}.startingStack`, seat.startingStack);
    amount(`seats.${i}.endingStack`, seat.endingStack);
  }
  if (hand.heroSeat !== null && !seats.has(hand.heroSeat))
    fail("heroSeat", "invalid_seat", "Hero seat must be present.");

  let lastSequence = -1;
  const sequences = new Set<number>();
  for (const [i, event] of hand.events.entries()) {
    const path = `events.${i}`;
    if (
      !Number.isSafeInteger(event.sequence) ||
      event.sequence < 0 ||
      event.sequence <= lastSequence
    )
      fail(
        path,
        "invalid_sequence",
        "Event sequences must be nonnegative and strictly increasing.",
      );
    lastSequence = event.sequence;
    sequences.add(event.sequence);
    if ("seat" in event && !seats.has(event.seat))
      fail(path, "invalid_seat", "Event actor must be a recorded seat.");
    if ("contributed" in event)
      amount(path + ".contributed", event.contributed);
    if ("raiseTo" in event) {
      amount(path + ".raiseTo", event.raiseTo);
      if (
        event.raiseTo !== null &&
        event.kind !== "raise" &&
        event.kind !== "all_in"
      )
        fail(
          path,
          "unexpected_raise_to",
          "Only a raise or an unspecified all-in may give a raise-to amount.",
        );
    }
    if (event.kind === "all_in" && event.allIn === false)
      fail(
        path,
        "invalid_all_in",
        "An all-in event cannot be marked as not all-in.",
      );
    if (event.kind === "return") amount(path + ".amount", event.amount);
    if (event.kind === "deal" && !runoutValid(event.runout, 0))
      fail(path, "invalid_runout", "Invalid board runout.");
    source(path + ".source", event.source);
  }

  const cardSlots = new Set<string>();
  const commonCards = new Set<Card>();
  const runoutCards = new Map<number, Set<Card>>();
  for (const [i, observation] of hand.cards.entries()) {
    const path = `cards.${i}`;
    const holder =
      observation.location === "hole" ? observation.seat : observation.runout;
    const slot = `${observation.location}/${holder}/${observation.slot}`;
    const maxSlot = observation.location === "hole" ? 2 : 5;
    if (
      !Number.isInteger(observation.slot) ||
      observation.slot < 1 ||
      observation.slot > maxSlot ||
      cardSlots.has(slot)
    )
      fail(path, "invalid_slot", "Card slot is out of bounds or duplicated.");
    cardSlots.add(slot);
    if (
      observation.location === "hole"
        ? !seats.has(holder)
        : !runoutValid(holder, 0)
    )
      fail(path, "invalid_card_location", "Card location does not exist.");
    if (
      observation.firstObservedAt !== null &&
      !sequences.has(observation.firstObservedAt)
    )
      fail(
        path,
        "invalid_observation_event",
        "Observed card references an unknown event.",
      );
    if (
      observation.visibility === "known"
        ? !isCard(observation.card)
        : observation.card !== null
    )
      fail(
        path,
        "invalid_card",
        "Known cards need a valid value and other observations must keep it null.",
      );
    if (isCard(observation.card)) {
      const runout = observation.location === "board" ? observation.runout : 0;
      const group =
        runout === 0
          ? commonCards
          : (runoutCards.get(runout) ?? new Set<Card>());
      if (group.has(observation.card))
        fail(
          path,
          "duplicate_card",
          "A card is repeated in the same deal or runout.",
        );
      group.add(observation.card);
      if (runout !== 0) runoutCards.set(runout, group);
    }
    source(path + ".source", observation.source);
  }
  for (const [runout, cards] of runoutCards) {
    if ([...cards].some((card) => commonCards.has(card)))
      fail(
        "cards",
        "duplicate_card",
        `Runout ${runout} repeats an observed hole card or shared board card.`,
      );
  }
  for (const card of hand.cards) {
    if (
      card.location === "board" &&
      card.runout !== 0 &&
      cardSlots.has(`board/0/${card.slot}`)
    )
      fail(
        "cards",
        "overlapping_board_slot",
        "A runout cannot replace a shared board slot.",
      );
  }

  const potIndexes = new Set<number>();
  for (const [i, pot] of hand.pots.entries()) {
    const path = `pots.${i}`;
    if (
      !Number.isSafeInteger(pot.index) ||
      pot.index < 0 ||
      potIndexes.has(pot.index)
    )
      fail(path, "invalid_pot", "Pot indexes must be nonnegative and unique.");
    potIndexes.add(pot.index);
    if (pot.evidence?.kind === "derived" && !pot.evidence.version.trim())
      fail(
        path,
        "missing_derivation_version",
        "Derived pot evidence must identify its calculation version.",
      );
    for (const key of ["gross", "rake", "fees"] as const)
      amount(path + "." + key, pot[key]);
    const eligible =
      pot.eligibleSeats === null ? null : new Set(pot.eligibleSeats);
    if (
      eligible &&
      (eligible.size !== pot.eligibleSeats?.length ||
        [...eligible].some((seat) => !seats.has(seat)))
    )
      fail(
        path,
        "invalid_eligibility",
        "Pot eligibility must contain unique recorded seats.",
      );
    const recipients = new Set<string>();
    for (const [j, award] of pot.awards.entries()) {
      const key = `${award.seat}/${award.runout}`;
      if (recipients.has(key))
        fail(
          `${path}.awards.${j}`,
          "duplicate_award",
          "Pot already has an award for this seat and runout.",
        );
      recipients.add(key);
      if (!seats.has(award.seat) || (eligible && !eligible.has(award.seat)))
        fail(
          `${path}.awards.${j}`,
          "ineligible_award",
          "Award recipient must be eligible when eligibility is known.",
        );
      if (!runoutValid(award.runout, 0))
        fail(path, "invalid_runout", "Invalid award runout.");
      amount(`${path}.awards.${j}.amount`, award.amount);
    }
    const observedAwards = pot.awards.flatMap((award) =>
      isAmount(award.amount) ? [award.amount] : [],
    );
    if (
      hand.status === "complete" &&
      isAmount(pot.gross) &&
      isAmount(pot.rake) &&
      isAmount(pot.fees) &&
      observedAwards.length > 0 &&
      observedAwards.length === pot.awards.length
    ) {
      const awarded = observedAwards.reduce((sum, value) => sum + value, 0n);
      if (awarded + pot.rake + pot.fees !== pot.gross)
        fail(
          path,
          "unbalanced_pot",
          "Observed awards and fees do not reconcile with the gross pot.",
        );
    }
  }

  return issues;
}
