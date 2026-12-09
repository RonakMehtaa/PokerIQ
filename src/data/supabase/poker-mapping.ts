import type {
  CardObservation,
  Event,
  Hand,
  Pot,
  SourceLocation,
} from "@/domain/poker/hand";
import { decodeAmount, encodeAmount } from "@/domain/poker/integer";
import { isCard, isPosition, validateHand } from "@/domain/poker/validate";
import type { Tables, TablesInsert } from "./database.types";

type Table = keyof import("./database.types").Database["public"]["Tables"];
type OwnedInsert<T extends Table> = Omit<TablesInsert<T>, "owner_id">;
type ExactInsert<T extends Table, K extends keyof OwnedInsert<T>> = Omit<
  OwnedInsert<T>,
  K
> & { [P in K]: string | null };

const exact = (value: bigint | null) =>
  value === null ? null : encodeAmount(value);
const amount = (value: string | null) =>
  value === null ? null : decodeAmount(value);

function encodeSource(source: SourceLocation | undefined) {
  return {
    source_record_id: source?.sourceRecordId ?? null,
    byte_from: source?.byteFrom ?? null,
    byte_to: source?.byteTo ?? null,
  };
}

function decodeSource(row: {
  source_record_id: string | null;
  byte_from: number | null;
  byte_to: number | null;
}) {
  if (row.source_record_id === null) return undefined;
  return {
    sourceRecordId: row.source_record_id,
    byteFrom: row.byte_from,
    byteTo: row.byte_to,
  };
}

export function encodeEvent(
  revisionId: string,
  event: Event,
): ExactInsert<"hand_events", "contributed" | "raise_to" | "returned"> {
  return {
    revision_id: revisionId,
    sequence: event.sequence,
    street: event.street,
    kind: event.kind,
    seat_index: "seat" in event ? event.seat : null,
    forced_bet: event.kind === "post" ? event.forcedBet : null,
    contributed: "contributed" in event ? exact(event.contributed) : null,
    raise_to: "raiseTo" in event ? exact(event.raiseTo) : null,
    all_in: "allIn" in event ? event.allIn : null,
    returned: event.kind === "return" ? exact(event.amount) : null,
    runout: event.kind === "deal" ? event.runout : null,
    ...encodeSource(event.source),
  };
}

export function decodeEvent(row: Tables<"hand_events_exact">): Event {
  const base = {
    sequence: row.sequence,
    street: row.street,
    source: decodeSource(row),
  };
  if (row.kind === "deal" && row.runout !== null)
    return { ...base, kind: row.kind, runout: row.runout };
  if (row.seat_index === null)
    throw new TypeError("Event has no recorded actor.");
  const actor = { ...base, seat: row.seat_index };
  switch (row.kind) {
    case "post":
      if (row.forced_bet === null)
        throw new TypeError("Post has no recorded forced bet kind.");
      return {
        ...actor,
        kind: row.kind,
        forcedBet: row.forced_bet,
        contributed: amount(row.contributed),
        allIn: row.all_in,
      };
    case "call":
    case "bet":
    case "raise":
    case "all_in":
      return {
        ...actor,
        kind: row.kind,
        contributed: amount(row.contributed),
        raiseTo: amount(row.raise_to),
        allIn: row.all_in,
      };
    case "return":
      return { ...actor, kind: row.kind, amount: amount(row.returned) };
    case "check":
    case "fold":
    case "show":
    case "muck":
      return { ...actor, kind: row.kind };
    case "deal":
      throw new TypeError("Deal has no recorded runout.");
  }
}

function encodeCard(
  revisionId: string,
  card: CardObservation,
): OwnedInsert<"observed_cards"> {
  return {
    revision_id: revisionId,
    seat_index: card.location === "hole" ? card.seat : null,
    runout: card.location === "board" ? card.runout : null,
    slot: card.slot,
    card: card.card,
    visibility: card.visibility,
    first_observed_sequence: card.firstObservedAt,
    ...encodeSource(card.source),
  };
}

export function decodeCard(row: Tables<"observed_cards">): CardObservation {
  if (row.card !== null && !isCard(row.card))
    throw new TypeError("Invalid observed card.");
  const observation = {
    slot: row.slot,
    card: row.card,
    visibility: row.visibility,
    firstObservedAt: row.first_observed_sequence,
    source: decodeSource(row),
  };
  if (row.seat_index !== null)
    return { ...observation, location: "hole", seat: row.seat_index };
  if (row.runout !== null)
    return { ...observation, location: "board", runout: row.runout };
  throw new TypeError("Card has no recorded location.");
}

export function encodePot(revisionId: string, potId: string, pot: Pot) {
  const potRow: ExactInsert<"pots", "gross" | "rake" | "fees"> = {
    id: potId,
    revision_id: revisionId,
    pot_index: pot.index,
    eligibility_known: pot.eligibleSeats !== null,
    attribution: pot.evidence?.kind ?? "observed",
    derivation_version:
      pot.evidence?.kind === "derived" ? pot.evidence.version : null,
    gross: exact(pot.gross),
    rake: exact(pot.rake),
    fees: exact(pot.fees),
  };
  const eligibility: OwnedInsert<"pot_eligibility">[] = (
    pot.eligibleSeats ?? []
  ).map((seat) => ({
    revision_id: revisionId,
    pot_id: potId,
    seat_index: seat,
  }));
  const awards: ExactInsert<"pot_awards", "amount">[] = pot.awards.map(
    (award) => ({
      revision_id: revisionId,
      pot_id: potId,
      seat_index: award.seat,
      runout: award.runout,
      amount: exact(award.amount),
    }),
  );
  return { pot: potRow, eligibility, awards };
}

export function encodeRevision(
  hand: Hand,
  options: {
    revisionId: string;
    revisionNumber: number;
    previousRevisionId: string | null;
    idempotencyKey: string;
    potIds: ReadonlyMap<number, string>;
    confirmedPositions?: boolean;
  },
) {
  const issues = validateHand(hand);
  if (issues.length)
    throw new TypeError(`Invalid hand: ${issues[0].path} (${issues[0].code})`);
  const { revisionId } = options;
  const mode = hand.unit.kind === "currency" ? "cash" : "tournament";
  const handRow: OwnedInsert<"hands"> = {
    id: hand.id,
    namespace: hand.namespace,
    native_hand_id: hand.nativeId,
    idempotency_key: options.idempotencyKey,
    mode,
  };
  const revision: ExactInsert<
    "hand_revisions",
    "small_blind" | "big_blind" | "ante"
  > = {
    id: revisionId,
    hand_id: hand.id,
    namespace: hand.namespace,
    mode,
    revision_no: options.revisionNumber,
    previous_revision_id: options.previousRevisionId,
    status: hand.status,
    occurred_at: hand.occurredAt,
    capacity: hand.capacity,
    button_seat: hand.buttonSeat,
    hero_seat: hand.heroSeat,
    runout_count: hand.runouts,
    origin: hand.provenance.origin,
    source_record_id: hand.provenance.source?.sourceRecordId ?? null,
    source_timezone: hand.sourceTimezone,
    source_offset_minutes: hand.sourceOffsetMinutes,
    small_blind: exact(hand.smallBlind),
    big_blind: exact(hand.bigBlind),
    ante: exact(hand.ante),
    currency: hand.unit.kind === "currency" ? hand.unit.currency : null,
    minor_scale: hand.unit.kind === "currency" ? hand.unit.scale : null,
    tournament_id: hand.unit.kind === "chips" ? hand.unit.tournamentId : null,
  };
  const seats: ExactInsert<"hand_seats", "starting_stack" | "ending_stack">[] =
    hand.seats.map((seat) => ({
      revision_id: revisionId,
      capacity: hand.capacity,
      seat_index: seat.index,
      player_id: seat.playerId,
      position: seat.position,
      position_version:
        options.confirmedPositions && seat.position ? "seat-order-1" : null,
      dealt_in: seat.dealtIn,
      starting_stack: exact(seat.startingStack),
      ending_stack: exact(seat.endingStack),
    }));
  const diagnostics: OwnedInsert<"import_diagnostics">[] = hand.issues.map(
    (issue) => ({
      revision_id: revisionId,
      code: issue.code,
      path: issue.path,
      message: issue.message,
      severity: issue.severity,
    }),
  );
  const pots = hand.pots.map((pot) => {
    const id = options.potIds.get(pot.index);
    if (!id) throw new TypeError("Each pot needs a persistence ID.");
    return encodePot(revisionId, id, pot);
  });

  return {
    hand: handRow,
    revision,
    seats,
    events: hand.events.map((event) => encodeEvent(revisionId, event)),
    cards: hand.cards.map((card) => encodeCard(revisionId, card)),
    pots,
    diagnostics,
  };
}

export type RevisionEvidenceRows = {
  hand: Tables<"hands">;
  revision: Tables<"hand_revisions_exact">;
  sourceRecord: Tables<"source_records"> | null;
  seats: readonly Tables<"hand_seats_exact">[];
  events: readonly Tables<"hand_events_exact">[];
  cards: readonly Tables<"observed_cards">[];
  pots: readonly Tables<"pots_exact">[];
  eligibility: readonly Tables<"pot_eligibility">[];
  awards: readonly Tables<"pot_awards_exact">[];
  diagnostics: readonly Tables<"import_diagnostics">[];
};

export function decodeRevision(rows: RevisionEvidenceRows): Hand {
  const { hand, revision, sourceRecord } = rows;
  if (
    hand.id !== revision.hand_id ||
    hand.owner_id !== revision.owner_id ||
    hand.namespace !== revision.namespace ||
    hand.mode !== revision.mode
  )
    throw new TypeError("Revision does not belong to the requested hand.");
  if (
    revision.source_record_id !== (sourceRecord?.id ?? null) ||
    (sourceRecord && sourceRecord.owner_id !== revision.owner_id)
  )
    throw new TypeError("Revision source record does not match.");
  const evidence = [
    rows.seats,
    rows.events,
    rows.cards,
    rows.pots,
    rows.eligibility,
    rows.awards,
    rows.diagnostics,
  ];
  if (
    evidence.some((group) =>
      group.some(
        (row) =>
          row.revision_id !== revision.id || row.owner_id !== revision.owner_id,
      ),
    )
  )
    throw new TypeError("Revision includes unrelated evidence.");

  let unit: Hand["unit"];
  if (
    revision.mode === "cash" &&
    revision.currency !== null &&
    revision.minor_scale !== null
  ) {
    unit = {
      kind: "currency",
      currency: revision.currency,
      scale: revision.minor_scale,
    };
  } else if (
    revision.mode === "tournament" &&
    revision.tournament_id !== null
  ) {
    unit = { kind: "chips", tournamentId: revision.tournament_id };
  } else {
    throw new TypeError("Revision has no valid monetary unit.");
  }
  if (revision.origin !== "manual" && revision.origin !== "import")
    throw new TypeError("Invalid revision origin.");

  return {
    id: hand.id,
    namespace: hand.namespace,
    nativeId: hand.native_hand_id,
    variant: "nlhe",
    unit,
    status: revision.status,
    occurredAt:
      revision.occurred_at === null
        ? null
        : new Date(revision.occurred_at).toISOString(),
    sourceTimezone: revision.source_timezone,
    sourceOffsetMinutes: revision.source_offset_minutes,
    capacity: revision.capacity,
    buttonSeat: revision.button_seat,
    heroSeat: revision.hero_seat,
    smallBlind: amount(revision.small_blind),
    bigBlind: amount(revision.big_blind),
    ante: amount(revision.ante),
    runouts: revision.runout_count,
    seats: rows.seats
      .map((seat) => {
        if (seat.position !== null && !isPosition(seat.position))
          throw new TypeError("Invalid recorded position.");
        return {
          index: seat.seat_index,
          playerId: seat.player_id,
          position: seat.position,
          dealtIn: seat.dealt_in,
          startingStack: amount(seat.starting_stack),
          endingStack: amount(seat.ending_stack),
        };
      })
      .sort((a, b) => a.index - b.index),
    events: rows.events
      .map(decodeEvent)
      .sort((a, b) => a.sequence - b.sequence),
    cards: rows.cards.map(decodeCard),
    pots: rows.pots
      .map((pot): Pot => {
        let evidence: Pot["evidence"];
        if (pot.attribution === "derived" && pot.derivation_version)
          evidence = { kind: "derived", version: pot.derivation_version };
        else if (
          pot.attribution === "observed" ||
          pot.attribution === "asserted"
        )
          evidence = { kind: pot.attribution };
        else throw new TypeError("Invalid pot attribution.");
        return {
          index: pot.pot_index,
          gross: amount(pot.gross),
          rake: amount(pot.rake),
          fees: amount(pot.fees),
          evidence,
          eligibleSeats: pot.eligibility_known
            ? rows.eligibility
                .filter((row) => row.pot_id === pot.id)
                .map((row) => row.seat_index)
            : null,
          awards: rows.awards
            .filter((row) => row.pot_id === pot.id)
            .map((row) => ({
              seat: row.seat_index,
              runout: row.runout,
              amount: amount(row.amount),
            })),
        };
      })
      .sort((a, b) => a.index - b.index),
    provenance: {
      origin: revision.origin,
      source: sourceRecord
        ? {
            sourceRecordId: sourceRecord.id,
            byteFrom: sourceRecord.byte_from,
            byteTo: sourceRecord.byte_to,
          }
        : null,
    },
    issues: rows.diagnostics.map((row) => {
      if (row.severity !== "warning" && row.severity !== "error")
        throw new TypeError("Invalid issue severity.");
      return {
        severity: row.severity,
        code: row.code,
        path: row.path ?? "",
        message: row.message,
      };
    }),
  };
}
