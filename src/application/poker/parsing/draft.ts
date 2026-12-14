import type {
  CardObservation,
  Event,
  Hand,
  PlayerIdentity,
  Pot,
  Seat,
  SourceLocation,
  Street,
  Unit,
  ValidationIssue,
} from "@/domain/poker/hand";
import { decodeAmount } from "@/domain/poker/integer";
import { isCard } from "@/domain/poker/validate";
import {
  validateReplay,
  type Settlement,
} from "@/domain/poker/replay-validation";
import type { AdapterResult, SourceLine, SourceRecord } from "./types";

type EventInput = Event extends infer E
  ? E extends Event
    ? Omit<E, "sequence" | "street" | "source">
    : never
  : never;
type ForcedBet = Extract<Event, { kind: "post" }>["forcedBet"];

export function exactAmount(text: string, unit: Unit): bigint {
  const scale = unit.kind === "currency" ? unit.scale : 0;
  const symbol = text[0];
  const currency = { $: "USD", "€": "EUR", "£": "GBP" }[symbol];
  if (currency && (unit.kind !== "currency" || unit.currency !== currency))
    throw new Error("Amount uses a different currency from the hand.");
  const raw = currency ? text.slice(1) : text;
  if (!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]+)?$/.test(raw))
    throw new Error("Expected a nonnegative decimal amount.");
  const [integer, fraction = ""] = raw.replaceAll(",", "").split(".");
  if (fraction.length > scale)
    throw new Error("Amount has more decimal places than its unit permits.");
  const minor = (integer + fraction.padEnd(scale, "0")).replace(
    /^0+(?=\d)/,
    "",
  );
  return decodeAmount(minor);
}

export class Draft {
  capacity: number | null = null;
  table: string | null = null;
  unit: Unit | null = null;
  button: number | null = null;
  hero: number | null = null;
  smallBlind: bigint | null = null;
  bigBlind: bigint | null = null;
  ante: bigint | null = null;
  occurredAt: string | null = null;
  sourceTimestamp: string | null = null;
  sourceOffsetAssertion: string | null = null;
  sourceTimezone: string | null = null;
  sourceOffsetMinutes: number | null = null;
  tournamentId: string | null = null;
  summary = false;
  street: Street = "preflop";
  private uncertainFrom: number | undefined;
  private readonly seats: Seat[] = [];
  private readonly identities = new Map<string, PlayerIdentity>();
  private readonly actors = new Map<string, number | null>();
  private readonly runouts = new Set<number>();
  readonly events: Event[] = [];
  private readonly cards = new Map<string, CardObservation>();
  private readonly pots = new Map<number, Pot>();
  private readonly reportedIncreases = new Map<number, bigint>();
  readonly settlement: Settlement = {
    total: null,
    rake: null,
    fees: null,
    unallocatedAwards: [],
  };
  readonly diagnostics: ValidationIssue[] = [];

  constructor(
    readonly record: SourceRecord,
    readonly namespace: string,
    readonly nativeId: string,
  ) {}

  location(line: SourceLine): SourceLocation {
    return {
      ...this.record.location,
      byteFrom: line.byteFrom,
      byteTo: line.byteTo,
    };
  }

  issue(
    line: SourceLine | null,
    code: string,
    message: string,
    severity: ValidationIssue["severity"] = "error",
  ) {
    this.diagnostics.push({
      code,
      message,
      severity,
      path: line ? "bytes." + line.byteFrom : "hand",
    });
  }

  gap(line: SourceLine, message: string) {
    this.uncertainFrom ??= this.events.length;
    this.issue(line, "unrecognized_line", message, "warning");
  }

  time(value: string | undefined, line: SourceLine) {
    this.sourceTimestamp = value?.trim() || null;
    if (!this.sourceTimestamp || this.sourceTimestamp === "?") {
      this.issue(
        line,
        "missing_timestamp",
        "The source does not give a timestamp.",
        "warning",
      );
      return;
    }
    const match =
      /^(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?: ?(Z|UTC|GMT|[+-]\d{2}:?\d{2}))?$/.exec(
        this.sourceTimestamp,
      );
    if (!match) {
      this.issue(
        line,
        "unknown_timestamp",
        "Source timestamp or timezone is unsupported.",
        "warning",
      );
      return;
    }
    const [, year, month, day, hour, minute, second, explicitZone] = match;
    const zone = explicitZone ?? this.record.localOffset;
    const wall =
      year + "-" + month + "-" + day + "T" + hour + ":" + minute + ":" + second;
    const date = new Date(wall + "Z");
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 19) !== wall
    ) {
      this.issue(
        line,
        "invalid_timestamp",
        "Timestamp does not identify a real date and time.",
      );
      return;
    }
    if (!zone) {
      this.issue(
        line,
        "unknown_timezone",
        "Local timestamp has no explicit timezone.",
        "warning",
      );
      return;
    }
    if (!explicitZone && !/^[+-]\d{2}:\d{2}$/.test(zone)) {
      this.issue(
        line,
        "invalid_timezone",
        "Expected a source UTC offset such as -05:00.",
        "warning",
      );
      return;
    }
    const offset =
      zone.length === 1 || zone === "UTC" || zone === "GMT"
        ? 0
        : (zone[0] === "-" ? -1 : 1) *
          (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(-2)));
    if (
      Math.abs(offset) > 840 ||
      (zone.length > 3 && Number(zone.slice(-2)) > 59)
    ) {
      this.issue(
        line,
        "invalid_timezone",
        "Timestamp offset is outside its valid range.",
      );
      return;
    }
    this.sourceTimezone = explicitZone ?? null;
    this.sourceOffsetAssertion = explicitZone ? null : zone;
    this.sourceOffsetMinutes = offset;
    this.occurredAt = new Date(date.getTime() - offset * 60_000).toISOString();
  }

  amount(text: string | undefined, line: SourceLine): bigint | null {
    if (!text || text === "?") return null;
    try {
      if (!this.unit) throw new Error("The hand's amount unit is missing.");
      return exactAmount(text, this.unit);
    } catch (error) {
      this.issue(
        line,
        "invalid_amount",
        error instanceof Error ? error.message : "Invalid amount.",
      );
      return null;
    }
  }

  seat(
    index: number,
    name: string,
    startingStack: bigint | null,
    dealtIn: boolean | null,
    line: SourceLine,
    endingStack: bigint | null = null,
  ) {
    if (this.seats.some((seat) => seat.index === index)) {
      this.issue(line, "duplicate_seat", "Seat appears more than once.");
      return;
    }
    if (this.actors.has(name))
      this.issue(
        line,
        "ambiguous_player",
        "A source player identifier occupies multiple seats.",
      );
    this.actors.set(name, this.actors.has(name) ? null : index);
    const id = this.namespace + ":" + name;
    this.identities.set(name, {
      id,
      namespace: this.namespace,
      sourceKey: name,
      alias: name,
    });
    this.seats.push({
      index,
      playerId: id,
      position: null,
      dealtIn,
      startingStack,
      endingStack,
    });
  }

  actor(name: string, line: SourceLine): number | null {
    const seat = this.actors.get(name);
    if (seat == null)
      this.issue(
        line,
        "invalid_seat",
        "Action or observation does not identify a unique recorded seat.",
      );
    return seat ?? null;
  }

  event(input: EventInput, line: SourceLine) {
    if ("seat" in input) {
      const seat = this.seats.find((seat) => seat.index === input.seat);
      if (seat && seat.dealtIn === null && input.kind !== "return")
        seat.dealtIn = true;
    }
    this.events.push({
      ...input,
      sequence: this.events.length,
      street: this.street,
      source: this.location(line),
    });
  }

  post(
    seat: number,
    forcedBet: ForcedBet,
    contributed: bigint | null,
    allIn: boolean | null,
    line: SourceLine,
  ) {
    this.event({ kind: "post", seat, forcedBet, contributed, allIn }, line);
  }

  wager(
    seat: number,
    kind: "call" | "bet" | "raise" | "all_in",
    contributed: bigint | null,
    raiseTo: bigint | null,
    allIn: boolean | null,
    line: SourceLine,
    reportedIncrease?: bigint | null,
  ) {
    if (reportedIncrease != null)
      this.reportedIncreases.set(this.events.length, reportedIncrease);
    this.event({ kind, seat, contributed, raiseTo, allIn }, line);
  }

  private observe(
    where:
      | { location: "board"; runout: number }
      | { location: "hole"; seat: number },
    slot: number,
    token: string,
    line: SourceLine,
    sequence: number | null,
  ) {
    const key =
      where.location === "hole"
        ? "h/" + where.seat + "/" + slot
        : "b/" + where.runout + "/" + slot;
    if (!isCard(token) && token !== "?" && token !== "??") {
      this.issue(
        line,
        "invalid_card",
        "Card must use a rank and suit or an explicit unknown marker.",
      );
      return;
    }
    const card = isCard(token) ? token : null;
    const existing = this.cards.get(key);
    if (existing?.card && card && existing.card !== card)
      this.issue(
        line,
        "conflicting_card",
        "The source gives different cards for the same slot.",
      );
    if (!existing || (!existing.card && card))
      this.cards.set(key, {
        ...where,
        slot,
        card,
        visibility: card === null ? "unknown" : "known",
        firstObservedAt: sequence,
        source: this.location(line),
      });
  }

  dealt(seat: number) {
    const player = this.seats.find((player) => player.index === seat);
    if (player?.dealtIn === null) player.dealtIn = true;
  }

  hole(
    seat: number,
    tokens: string[],
    line: SourceLine,
    sequence: number | null,
  ) {
    if (tokens.length !== 2)
      this.issue(line, "invalid_hole_cards", "Expected two hole-card slots.");
    tokens.forEach((token, i) =>
      this.observe({ location: "hole", seat }, i + 1, token, line, sequence),
    );
    this.dealt(seat);
  }

  deal(
    street: "flop" | "turn" | "river",
    runout: number,
    tokens: string[],
    prefix: string[],
    line: SourceLine,
  ) {
    this.street = street;
    const target = street === "flop" ? 3 : street === "turn" ? 4 : 5;
    const first = street === "flop" ? 1 : target;
    if (tokens.length !== target - first + 1)
      this.issue(
        line,
        "invalid_board_progression",
        "Street has an invalid number of new cards.",
      );
    if (prefix.length > 0 && prefix.length !== first - 1)
      this.issue(
        line,
        "invalid_board_progression",
        "Repeated board prefix has the wrong length.",
      );
    prefix.forEach((token, i) => {
      const old =
        this.cards.get("b/" + runout + "/" + (i + 1)) ??
        this.cards.get("b/0/" + (i + 1));
      if (!isCard(token) && token !== "?" && token !== "??")
        this.issue(
          line,
          "invalid_card",
          "Invalid card in repeated board prefix.",
        );
      else if (old?.card && isCard(token) && old.card !== token)
        this.issue(
          line,
          "conflicting_card",
          "Repeated board prefix conflicts with an earlier street.",
        );
      else if (!old) {
        this.gap(
          line,
          "Board text repeats a prefix with no corresponding deal event.",
        );
        this.observe({ location: "board", runout }, i + 1, token, line, null);
      }
    });
    const sequence = this.events.length;
    this.event({ kind: "deal", runout }, line);
    this.runouts.add(runout);
    tokens.forEach((token, i) =>
      this.observe(
        { location: "board", runout },
        first + i,
        token,
        line,
        sequence,
      ),
    );
  }

  summaryBoard(tokens: string[], line: SourceLine, runout = 0) {
    tokens.forEach((token, i) => {
      const shared =
        runout === 0 ? undefined : this.cards.get("b/0/" + (i + 1));
      if (shared) {
        if (shared.card !== null && token !== shared.card)
          this.issue(
            line,
            "conflicting_card",
            "Summary board disagrees with a shared card.",
          );
      } else
        this.observe({ location: "board", runout }, i + 1, token, line, null);
    });
  }

  pot(
    index: number,
    line: SourceLine,
    observed?: Pick<Pot, "gross" | "rake" | "fees" | "eligibleSeats">,
  ) {
    const previous = this.pots.get(index);
    if (
      observed &&
      previous &&
      (previous.gross !== null ||
        previous.rake !== null ||
        previous.fees !== null ||
        previous.eligibleSeats !== null)
    )
      this.issue(line, "duplicate_pot", "Pot is reported more than once.");
    this.pots.set(index, {
      index,
      evidence: { kind: "observed" },
      gross: null,
      rake: null,
      fees: null,
      eligibleSeats: null,
      ...previous,
      ...observed,
      awards: previous?.awards ?? [],
    });
  }

  award(
    seat: number,
    index: number | null,
    runout: number,
    amount: bigint | null,
    line: SourceLine,
  ) {
    const award = { seat, runout, amount };
    if (index === null)
      this.settlement.unallocatedAwards = [
        ...this.settlement.unallocatedAwards,
        award,
      ];
    else {
      this.pot(index, line);
      const pot = this.pots.get(index);
      if (pot) pot.awards = [...pot.awards, award];
    }
  }

  finish(): AdapterResult {
    const metadata = {
      table: this.table,
      sourceTimestamp: this.sourceTimestamp,
      sourceOffsetAssertion: this.sourceOffsetAssertion,
      tournamentId: this.tournamentId,
      stakes: {
        smallBlind: this.smallBlind,
        bigBlind: this.bigBlind,
        ante: this.ante,
      },
    };
    if (!this.summary)
      this.issue(
        null,
        "missing_summary",
        "Hand has no closing summary.",
        "warning",
      );
    if (
      this.button === null ||
      !this.table ||
      this.smallBlind === null ||
      this.bigBlind === null
    )
      this.issue(
        null,
        "missing_metadata",
        "Table, button or stakes are missing or unverified.",
        "warning",
      );
    if (this.seats.length < 2 || this.events.length === 0)
      this.issue(
        null,
        "incomplete_hand",
        "Hand has insufficient seats or betting events.",
        "warning",
      );
    if (this.capacity === null || this.unit === null) {
      this.issue(
        null,
        "missing_canonical_metadata",
        "A known capacity and amount unit are needed for a canonical hand.",
        "warning",
      );
      return {
        status: this.diagnostics.some((issue) => issue.severity === "error")
          ? "invalid"
          : "partial",
        hand: null,
        metadata,
        players: [...this.identities.values()],
        settlement: this.settlement,
        ledger: null,
        diagnostics: this.diagnostics,
      };
    }
    if (
      ![
        ...this.settlement.unallocatedAwards,
        ...[...this.pots.values()].flatMap((pot) => pot.awards),
      ].some((award) => award.amount !== null)
    )
      this.issue(null, "missing_awards", "No payout was observed.", "warning");
    const affectsCompleteness = (issue: ValidationIssue) =>
      issue.severity === "warning" &&
      ![
        "missing_timestamp",
        "unknown_timestamp",
        "invalid_timestamp",
        "unknown_timezone",
        "invalid_timezone",
      ].includes(issue.code);
    const hand: Hand = {
      id: this.namespace + ":" + this.nativeId,
      namespace: this.namespace,
      nativeId: this.nativeId,
      variant: "nlhe",
      unit: this.unit,
      status:
        this.summary && !this.diagnostics.some(affectsCompleteness)
          ? "complete"
          : this.summary
            ? "partial"
            : "incomplete",
      occurredAt: this.occurredAt,
      sourceTimezone: this.sourceTimezone,
      sourceOffsetMinutes: this.sourceOffsetMinutes,
      capacity: this.capacity,
      buttonSeat: this.button,
      heroSeat: this.hero,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      ante: this.ante,
      runouts: this.runouts.size > 0 ? Math.max(1, ...this.runouts) : null,
      seats: this.seats,
      events: this.events,
      cards: [...this.cards.values()],
      pots: [...this.pots.values()].sort((a, b) => a.index - b.index),
      provenance: { origin: "import", source: this.record.location },
      issues: [],
    };
    for (const state of hand.seats) {
      if (state.index === this.button && state.dealtIn === false)
        this.issue(
          null,
          "inactive_button",
          "Button refers to a sitting-out seat; position may be unknown.",
          "warning",
        );
      if (state.dealtIn === null && hand.status === "complete")
        this.issue(
          null,
          "unknown_participation",
          "The source does not establish participation for seat " +
            state.index +
            ".",
          "warning",
        );
    }
    if (
      hand.status === "complete" &&
      this.diagnostics.some(affectsCompleteness)
    )
      hand.status = "partial";
    const ledger = validateReplay(hand, this.settlement, {
      uncertainFrom: this.uncertainFrom,
    });
    const implicit = this.settlement.unallocatedAwards;
    if (
      ledger.pots?.length === 1 &&
      !ledger.issues.some((issue) => issue.severity === "error") &&
      implicit.length > 0 &&
      hand.pots.length === 0 &&
      new Set(implicit.map((award) => award.seat + "/" + award.runout)).size ===
        implicit.length
    ) {
      hand.pots = [
        {
          index: 0,
          gross: this.settlement.total,
          rake: this.settlement.rake,
          fees: this.settlement.fees,
          evidence: { kind: "observed" },
          eligibleSeats: null,
          awards: implicit,
        },
      ];
      this.settlement.unallocatedAwards = [];
    }
    for (const [sequence, increase] of this.reportedIncreases) {
      const action = ledger.actions[sequence];
      if (
        action?.before.currentBet != null &&
        "raiseTo" in action.event &&
        action.event.raiseTo !== null &&
        action.event.raiseTo - action.before.currentBet !== increase
      )
        this.issue(
          null,
          "inconsistent_raise_increment",
          "Reported raise increment disagrees with the previous wager.",
        );
    }
    const diagnostics = [
      ...this.diagnostics,
      ...ledger.issues.map((issue) => {
        if (issue.severity !== "error") return issue;
        const index = /^events\.(\d+)$/.exec(issue.path)?.[1];
        const byte =
          index === undefined
            ? null
            : hand.events[Number(index)]?.source?.byteFrom;
        return byte == null
          ? issue
          : {
              ...issue,
              path: "bytes." + byte,
              message: issue.message + " Action " + (Number(index) + 1) + ".",
            };
      }),
    ];
    const status = diagnostics.some((issue) => issue.severity === "error")
      ? "invalid"
      : diagnostics.some(affectsCompleteness) || hand.status !== "complete"
        ? "partial"
        : "valid";
    if (status !== "valid" && hand.status === "complete")
      hand.status = "partial";
    hand.issues = diagnostics;
    return {
      status,
      hand,
      metadata,
      players: [...this.identities.values()],
      settlement: this.settlement,
      ledger: status === "invalid" ? { ...ledger, net: null } : ledger,
      diagnostics,
    };
  }
}
