import { unnamedOpponents } from "./actions";
import { validateHand, isCard } from "@/domain/poker/validate";
import type { Event, Hand, Seat } from "@/domain/poker/hand";
import { ImportError } from "../imports/model";
import {
  emptyDraft,
  emptySettings,
  liveActions,
  livePositions,
  liveStreets,
  minor,
  type LiveAction,
  type LiveDraft,
  type LiveSession,
  type LiveSettings,
} from "./model";

const bad = (message: string): never => {
  throw new ImportError(400, "invalid_live_input", message);
};
export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : bad("The submitted data is invalid.");
}
export function str(value: unknown, max: number): string {
  return typeof value === "string" && value.length <= max
    ? value.trim()
    : bad("A field is invalid or too long.");
}
function pick<T extends string>(value: unknown, choices: readonly T[]): T {
  return (
    choices.find((choice) => choice === value) ??
    bad("Choose a supported option.")
  );
}
function amount(
  value: unknown,
  scale: number,
  required = false,
  signed = false,
) {
  const text = str(value, 24);
  const exact = minor(text, scale);
  if ((required && exact === null) || (!signed && exact !== null && exact < 0n))
    bad("Enter a nonnegative amount.");
  return text;
}

export function readSettings(
  value: unknown,
  mode: LiveSession["mode"],
  previous: LiveSettings = emptySettings,
): LiveSettings {
  const input = object(value);
  const currency = pick(input.currency ?? previous.currency, [
    "CAD",
    "USD",
    "EUR",
    "GBP",
    "AUD",
    "JPY",
  ]);
  const scale = currency === "JPY" ? 0 : 2;
  const unit = mode === "cash" ? scale : 0;
  const venue = str(input.venue ?? previous.venue, 100);
  if (!venue) bad("Enter a venue or location.");
  const capacity = Number(input.capacity ?? previous.capacity);
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 10)
    bad("Choose a table size between 2 and 10.");
  const small = amount(input.small ?? previous.small, unit, true);
  const big = amount(input.big ?? previous.big, unit, true);
  if (minor(small, unit)! <= 0n || minor(big, unit)! < minor(small, unit)!)
    bad(
      "Enter positive blinds with the big blind at least as large as the small blind.",
    );
  const anteType = pick(input.anteType ?? previous.anteType, [
    "none",
    "per-player",
    "big-blind",
  ]);
  return {
    ...previous,
    venue,
    currency,
    scale,
    capacity,
    small,
    big,
    anteType,
    ante:
      anteType === "none"
        ? ""
        : amount(input.ante ?? previous.ante, unit, true),
    initial: amount(input.initial ?? previous.initial, scale, true),
    startingStack: amount(input.startingStack ?? previous.startingStack, unit),
    notes: str(input.notes ?? previous.notes, 2000),
  };
}

export function updateSettings(
  previous: LiveSession,
  command: Record<string, unknown>,
  now: Date,
): LiveSettings {
  const s = previous.settings;
  const action = pick(command.action, [
    "levels",
    "buy-in",
    "checkpoint",
    "break",
    "end",
    "review",
  ]);
  if (previous.ended && action !== "review")
    bad("This session has already ended.");
  if (action === "review" && !previous.ended)
    bad("End the session before reviewing results.");
  if (action === "levels") {
    const input = object(command.values);
    const updated = readSettings(
      {
        capacity: input.capacity,
        small: input.small,
        big: input.big,
        ante: input.ante,
        anteType: input.anteType,
      },
      previous.mode,
      s,
    );
    return {
      ...updated,
      entries: [
        ...(s.entries ?? []).slice(-119),
        {
          kind: "levels",
          at: now.toISOString(),
          small: updated.small,
          big: updated.big,
        },
      ],
    };
  }
  if (action === "checkpoint") {
    const value = amount(
      command.amount,
      previous.mode === "cash" ? s.scale : 0,
      true,
    );
    return {
      ...s,
      entries: [
        ...(s.entries ?? []).slice(-119),
        { kind: "stack", at: now.toISOString(), amount: value },
      ],
    };
  }
  if (action === "buy-in") {
    if (s.additional.length >= 100)
      bad("This session has reached its buy-in limit.");
    const next = amount(command.amount, s.scale, true);
    if (minor(next, s.scale) === 0n) bad("Enter an amount greater than zero.");
    return {
      ...s,
      additional: [...s.additional, next],
      entries: [
        ...(s.entries ?? []).slice(-119),
        { kind: "buy-in", at: now.toISOString(), amount: next },
      ],
    };
  }
  const seconds = s.breakStarted
    ? Math.max(
        0,
        Math.floor((now.getTime() - Date.parse(s.breakStarted)) / 1000),
      )
    : 0;
  if (action === "break")
    return {
      ...s,
      breakStarted: s.breakStarted ? null : now.toISOString(),
      breakSeconds: s.breakSeconds + seconds,
    };
  const input = object(command.values);
  const finish = str(input.finish ?? s.finish, 8);
  if (finish && !/^[1-9]\d{0,6}$/.test(finish))
    bad("Enter a positive finishing position.");
  const venue = str(input.venue ?? s.venue, 100);
  if (!venue) bad("Enter a venue or location.");
  return {
    ...s,
    venue,
    notes: str(input.notes ?? s.notes, 2000),
    initial: amount(input.initial ?? s.initial, s.scale, true),
    breakStarted: null,
    breakSeconds: s.breakSeconds + seconds,
    cashOut: amount(input.cashOut ?? s.cashOut, s.scale),
    expenses: amount(input.expenses ?? s.expenses, s.scale),
    tips: amount(input.tips ?? s.tips ?? "", s.scale),
    rewards: amount(input.rewards ?? s.rewards ?? "", s.scale),
    fees: amount(input.fees ?? s.fees, s.scale),
    payout: amount(input.payout ?? s.payout, s.scale),
    bounties: amount(input.bounties ?? s.bounties, s.scale),
    refunds: amount(input.refunds ?? s.refunds, s.scale),
    finish,
  };
}

export function parseDraft(
  value: unknown,
  settings: LiveSettings,
  mode: LiveSession["mode"],
): LiveDraft {
  const x = object(value);
  const scale = mode === "cash" ? settings.scale : 0;
  const positions = livePositions(settings.capacity);
  function cardSlots(value: unknown, slots: number) {
    if (!Array.isArray(value) || value.length !== slots)
      return bad("Invalid card slots.");
    return value.map((card: unknown) =>
      card === null || isCard(card) ? card : bad("Choose a valid card."),
    );
  }
  const hole = cardSlots(x.hole, 2),
    board = cardSlots(x.board, 5);
  const known = [...hole, ...board].filter(Boolean);
  if (new Set(known).size !== known.length)
    bad("Each known card can appear only once.");
  const position = pick(x.position, ["", ...positions]);
  if (!Array.isArray(x.actions) || x.actions.length > 100)
    return bad("A quick log can contain up to 100 actions.");
  let previous = -1;
  const actions: LiveAction[] = x.actions.map((item: unknown) => {
    const a = object(item);
    const street = pick(a.street, liveStreets);
    const order = liveStreets.indexOf(street);
    if (order < previous) bad("Record actions in chronological street order.");
    previous = order;
    const actor = pick(a.actor, [
      "hero",
      "unknown",
      ...unnamedOpponents(settings.capacity),
      ...positions.filter((p) => p !== position),
    ]);
    const kind = pick(a.kind, liveActions);
    const paid =
      kind === "fold" || kind === "check" ? "" : amount(a.amount, scale);
    if (paid && minor(paid, scale) === 0n)
      bad("Enter a positive action amount or leave it unknown.");
    return {
      street,
      actor,
      kind,
      amount: paid,
      raiseTo: (kind === "raise" || kind === "all_in") && a.raiseTo === true,
    };
  });
  const opponents = new Set(
    actions
      .map((action) => action.actor)
      .filter((actor) => actor !== "hero" && actor !== "unknown"),
  );
  if (
    opponents.size >= settings.capacity &&
    [...opponents].some((actor) => actor.startsWith("opponent-"))
  )
    bad("The recorded opponents exceed the table size.");
  if (!Array.isArray(x.tags) || x.tags.length > 16)
    return bad("Choose up to 16 tags.");
  const tags = [
    ...new Set(x.tags.map((tag: unknown) => str(tag, 32)).filter(Boolean)),
  ];
  const stackUnit = pick(x.stackUnit, ["amount", "bb"]);
  const draft = {
    ...emptyDraft(),
    position,
    hole,
    board,
    actions,
    tags,
    stackUnit,
    stack: amount(x.stack, stackUnit === "bb" ? 2 : scale),
    result: pick(x.result, ["unknown", "won", "lost", "split"]),
    net: amount(x.net, scale, false, true),
    notes: str(x.notes, 2000),
    coverage: pick(x.coverage, ["selective_live_hand", "partial_live_note"]),
  };
  if (
    !draft.position &&
    !known.length &&
    !actions.length &&
    !draft.stack &&
    draft.result === "unknown" &&
    !draft.net &&
    !draft.notes &&
    !tags.length
  )
    bad("Add at least one detail about the completed hand.");
  return draft;
}

export function canonicalLiveHand(
  draft: LiveDraft,
  config: LiveSettings,
  inputs: {
    id: string;
    hero: string;
    tournament: string | null;
    stamp: string;
  },
): Hand {
  const positions = livePositions(config.capacity);
  const scale = inputs.tournament === null ? config.scale : 0;
  const actors = [
    ...new Set(
      draft.actions
        .map((a) => a.actor)
        .filter((a) => a !== "hero" && a !== "unknown"),
    ),
  ];
  // Allocate relative slots for positions first. Numbered opponents are
  // stable within this hand only and retain null identity and position.
  const relative = (label: string) =>
    positions.findIndex((p) => p === label) + 1;
  const actorSeats = new Map(
    actors
      .filter((actor) => relative(actor) > 0)
      .map((actor) => [actor, relative(actor)]),
  );
  const available = positions
    .map((_, i) => i + 1)
    .filter((index) => ![...actorSeats.values()].includes(index));
  const heroSeat = draft.position
    ? relative(draft.position)
    : (available.shift() ?? 0);
  for (const actor of actors) {
    if (actorSeats.has(actor)) continue;
    const index = available.find((slot) => slot !== heroSeat);
    if (index === undefined) continue;
    actorSeats.set(actor, index);
    available.splice(available.indexOf(index), 1);
  }
  const seats: Seat[] = [...actorSeats]
    .filter(([, index]) => index !== heroSeat)
    .map(([actor, index]) => ({
      index,
      position: positions.find((p) => p === actor) ?? null,
      playerId: null,
      dealtIn: null,
      startingStack: null,
      endingStack: null,
    }));
  if (heroSeat)
    seats.push({
      index: heroSeat,
      position: draft.position || null,
      playerId: inputs.hero,
      dealtIn: null,
      startingStack: null,
      endingStack: null,
    });
  const events: Event[] = draft.actions.flatMap((a, sequence): Event[] => {
    if (a.actor === "unknown" || a.street === "showdown") return [];
    const seat = a.actor === "hero" ? heroSeat : actorSeats.get(a.actor);
    if (!seat) return [];
    if (a.kind === "fold" || a.kind === "check")
      return [{ sequence, street: a.street, seat, kind: a.kind }];
    const paid = minor(a.amount, scale);
    return [
      {
        sequence,
        street: a.street,
        seat,
        kind: a.kind,
        contributed: a.raiseTo ? null : paid,
        raiseTo: a.raiseTo ? paid : null,
        allIn: a.kind === "all_in" ? true : null,
      },
    ];
  });
  const observed = (slots: LiveDraft["board"]) =>
    slots.flatMap((card, index) =>
      card
        ? [
            {
              slot: index + 1,
              card,
              visibility: "known" as const,
              firstObservedAt: null,
            },
          ]
        : [],
    );
  const hand: Hand = {
    id: inputs.id,
    namespace: "live-logger",
    nativeId: null,
    variant: "nlhe",
    status: "partial",
    unit: inputs.tournament
      ? { kind: "chips", tournamentId: inputs.tournament }
      : { kind: "currency", currency: config.currency, scale },
    occurredAt: inputs.stamp,
    sourceTimezone: null,
    sourceOffsetMinutes: null,
    capacity: config.capacity,
    buttonSeat: null,
    heroSeat: heroSeat || null,
    smallBlind: minor(config.small, scale),
    bigBlind: minor(config.big, scale),
    ante: minor(config.ante, scale),
    runouts: draft.board.some(Boolean) ? 1 : null,
    seats,
    events,
    cards: [
      ...(heroSeat
        ? observed(draft.hole).map((card) => ({
            ...card,
            location: "hole" as const,
            seat: heroSeat,
          }))
        : []),
      ...observed(draft.board).map((card) => ({
        ...card,
        location: "board" as const,
        runout: 0,
      })),
    ],
    pots: [],
    provenance: { origin: "manual", source: null },
    issues: [],
  };
  const issue = validateHand(hand)[0];
  if (issue) bad(issue.message);
  return hand;
}
