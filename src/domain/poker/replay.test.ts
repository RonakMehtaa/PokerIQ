import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { expect, it } from "vitest";
import { parseHistory } from "@/application/poker/parsing";
import { buildReplay } from "./replay";
import type { Event, Hand } from "./hand";

const fixtures = (name: string) => {
  const raw = readFileSync(
    new URL(
      "../../application/poker/parsing/fixtures/" + name + ".txt",
      import.meta.url,
    ),
  );
  const parsed = parseHistory(raw).records[0];
  if (!parsed.hand) throw new Error("Expected a valid synthetic fixture");
  return { hand: parsed.hand, settlement: parsed.settlement ?? undefined };
};
function example(): Hand {
  const { hand } = fixtures("six-max");
  const ordered: Event[] = [
    {
      sequence: 0,
      street: "preflop",
      kind: "post",
      seat: 2,
      forcedBet: "small_blind",
      contributed: 100n,
      allIn: false,
    },
    {
      sequence: 1,
      street: "preflop",
      kind: "post",
      seat: 3,
      forcedBet: "big_blind",
      contributed: 200n,
      allIn: false,
    },
    {
      sequence: 2,
      street: "preflop",
      kind: "raise",
      seat: 1,
      raiseTo: 1200n,
      contributed: 1200n,
      allIn: false,
    },
    {
      sequence: 3,
      street: "preflop",
      kind: "call",
      seat: 2,
      raiseTo: null,
      contributed: 1100n,
      allIn: false,
    },
    {
      sequence: 4,
      street: "preflop",
      kind: "call",
      seat: 3,
      raiseTo: null,
      contributed: 1000n,
      allIn: false,
    },
    { sequence: 5, street: "flop", kind: "deal", runout: 0 },
    { sequence: 6, street: "flop", kind: "check", seat: 2 },
    { sequence: 7, street: "flop", kind: "check", seat: 3 },
    {
      sequence: 8,
      street: "flop",
      kind: "bet",
      seat: 1,
      raiseTo: null,
      contributed: 1500n,
      allIn: false,
    },
    {
      sequence: 9,
      street: "flop",
      kind: "call",
      seat: 2,
      raiseTo: null,
      contributed: 1500n,
      allIn: false,
    },
    { sequence: 10, street: "flop", kind: "fold", seat: 3 },
    { sequence: 11, street: "turn", kind: "deal", runout: 0 },
    { sequence: 12, street: "turn", kind: "check", seat: 2 },
    {
      sequence: 13,
      street: "turn",
      kind: "bet",
      seat: 1,
      raiseTo: null,
      contributed: 2000n,
      allIn: false,
    },
    { sequence: 14, street: "turn", kind: "fold", seat: 2 },
    { sequence: 15, street: "turn", kind: "return", seat: 1, amount: 2000n },
  ];
  return {
    ...hand,
    capacity: 3,
    smallBlind: 100n,
    bigBlind: 200n,
    runouts: 1,
    seats: hand.seats.slice(0, 3).map((s) => ({
      ...s,
      dealtIn: true,
      startingStack: 10000n,
      endingStack: null,
    })),
    events: ordered,
    cards: [
      {
        location: "board",
        runout: 0,
        slot: 1,
        card: "2c",
        visibility: "known",
        firstObservedAt: 5,
      },
      {
        location: "board",
        runout: 0,
        slot: 2,
        card: "7s",
        visibility: "known",
        firstObservedAt: 5,
      },
      {
        location: "board",
        runout: 0,
        slot: 3,
        card: "8d",
        visibility: "known",
        firstObservedAt: 5,
      },
      {
        location: "board",
        runout: 0,
        slot: 4,
        card: "Ah",
        visibility: "known",
        firstObservedAt: 11,
      },
      {
        location: "hole",
        seat: 1,
        slot: 1,
        card: "Ac",
        visibility: "known",
        firstObservedAt: null,
      },
      {
        location: "hole",
        seat: 2,
        slot: 1,
        card: "4s",
        visibility: "known",
        firstObservedAt: null,
      },
    ],
    pots: [
      {
        index: 0,
        gross: 6600n,
        rake: 0n,
        fees: 0n,
        eligibleSeats: [1],
        awards: [{ seat: 1, runout: 0, amount: 6600n }],
      },
    ],
  };
}

it("reconciles the three-player CAD-equivalent golden in exact minor units", () => {
  const hand = example();
  const replay = buildReplay({ hand });
  expect(replay.issues).toEqual([]);
  expect(replay.at(2).acting).toBe(1);
  expect(replay.at(6)).toMatchObject({ street: "flop", pot: 3600n, acting: 2 });
  expect(replay.at(6).seats.map((s) => s.streetContribution)).toEqual([
    0n,
    0n,
    0n,
  ]);
  expect(replay.at(11)).toMatchObject({ pot: 6600n });
  expect(replay.at(11).seats[2].folded).toBe(true);
  expect(replay.at(14)).toMatchObject({ street: "turn", pot: 8600n });
  expect(replay.at(16)).toMatchObject({ pot: 6600n, lastReturn: 2000n });
  expect(replay.at(16).seats.map((s) => s.contribution)).toEqual([
    2700n,
    2700n,
    1200n,
  ]);
  expect(replay.at(replay.end)).toMatchObject({
    settled: { net: 3900n, reconciled: true },
    pot: 6600n,
  });
  expect(replay.at(replay.end).seats[0]).toMatchObject({
    remaining: 13900n,
    awards: [{ amount: 6600n }],
  });
  const forward = Array.from({ length: replay.end + 1 }, (_, i) =>
    replay.at(i),
  );
  expect(forward.map((_, i) => replay.at(replay.end - i)).reverse()).toEqual(
    forward,
  );
});

it("gates opponents by their recorded reveal, leaving unknown cards and stacks unavailable", () => {
  const hand = example();
  expect(buildReplay({ hand }).at(0).seats[1].cards[0].state).toBe("hidden");
  expect(buildReplay({ hand }).at(0, true).seats[1].cards[0].card).toBe("4s");
  expect(
    buildReplay({ hand })
      .at(5)
      .boards[0].cards.every((c) => c.state === "hidden"),
  ).toBe(true);
  const partial: Hand = {
    ...hand,
    provenance: { origin: "manual", source: null },
    status: "partial",
    seats: hand.seats.map((s) => ({ ...s, startingStack: null })),
    cards: hand.cards.map((c) => ({ ...c, card: null, visibility: "unknown" })),
    events: [
      {
        sequence: 10,
        street: "flop",
        kind: "bet",
        seat: 1,
        contributed: null,
        raiseTo: null,
        allIn: null,
      },
    ],
    pots: [],
  };
  const replay = buildReplay({ hand: partial, reportedHeroNet: 6500n });
  expect(replay.at(0).snapshot).toMatchObject({ pot: null, players: null });
  expect(replay.at(1)).toMatchObject({
    street: "flop",
    pot: null,
    acting: null,
  });
  expect(replay.at(1).seats[0]).toMatchObject({
    remaining: null,
    contribution: null,
    cards: [{ state: "unknown" }, { state: "unknown" }],
  });
  expect(replay.at(replay.end).settled).toMatchObject({
    net: null,
    reported: 6500n,
  });
});

it.each([
  "walk",
  "six-max",
  "nine-max",
  "four-bet",
  "reopened",
  "tournament-runouts",
] as const)(
  "reuses settlement and deterministic checkpoints for %s",
  (name) => {
    const input = fixtures(name);
    const replay = buildReplay(input);
    expect(replay.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(replay.at(replay.end).settled?.reconciled).toBe(true);
    expect(replay.at(replay.end).pot).toBeGreaterThan(0n);
    expect(
      replay.at(replay.end).seats.flatMap((seat) => seat.awards).length,
    ).toBeGreaterThan(0);
    if (name === "tournament-runouts") {
      expect(replay.at(replay.end).boards.length).toBeGreaterThan(1);
      expect(replay.at(replay.end).settled!.pots.length).toBeGreaterThan(1);
      expect(
        replay.at(replay.end).seats.filter((s) => s.allIn).length,
      ).toBeGreaterThan(1);
    }
  },
);

it("reveals documented showdown cards at their event and never reveals mucked unknown cards", () => {
  const input = fixtures("tournament-runouts");
  const card = input.hand.cards.find(
    (c) =>
      c.location === "hole" &&
      c.seat !== input.hand.heroSeat &&
      c.firstObservedAt !== null &&
      c.card !== null,
  );
  expect(card).toBeDefined();
  if (card?.location !== "hole")
    throw new Error("Missing opponent reveal fixture");
  const mucked = {
    ...input.hand,
    cards: input.hand.cards.filter(
      (c) =>
        c.location !== "hole" || c.seat !== card.seat || c.slot === card.slot,
    ),
  };
  const replay = buildReplay({ hand: mucked, settlement: input.settlement });
  const showing = replay.steps.find(
    (s) => s.event.sequence === card.firstObservedAt,
  )!.index;
  expect(
    replay.at(showing - 1).seats.find((s) => s.index === card.seat)?.cards[
      card.slot - 1
    ].state,
  ).toBe("hidden");
  expect(
    replay.at(showing).seats.find((s) => s.index === card.seat)?.cards[
      card.slot - 1
    ].card,
  ).toBe(card.card);
  expect(
    replay.at(replay.end, true).seats.find((s) => s.index === card.seat)?.cards[
      2 - card.slot
    ].state,
  ).toBe("unknown");
});

it("tracks a limped pot and distinct three-bet amounts", () => {
  const from = example();
  const limped = buildReplay({
    hand: {
      ...from,
      events: [
        ...from.events.slice(0, 2),
        {
          sequence: 2,
          street: "preflop",
          kind: "call",
          seat: 1,
          contributed: 200n,
          raiseTo: null,
          allIn: false,
        },
        {
          sequence: 3,
          street: "preflop",
          kind: "call",
          seat: 2,
          contributed: 100n,
          raiseTo: null,
          allIn: false,
        },
        { sequence: 4, street: "preflop", kind: "check", seat: 3 },
        from.events[5],
      ],
      cards: from.cards.filter((c) => c.location === "hole" || c.slot < 4),
      pots: [],
      status: "partial",
    },
  });
  expect(limped.at(6).pot).toBe(600n);
  const raised = buildReplay(fixtures("four-bet"));
  expect(raised.at(4).pot).toBe(1000n);
  expect(raised.steps[3]).toMatchObject({
    event: { raiseTo: 700n },
    contribution: 600n,
  });
});

it("keeps split multi-runout awards and board branches independent", () => {
  const replay = buildReplay(fixtures("tournament-runouts"));
  const final = replay.at(replay.end);
  expect(final.pot).toBe(2300n);
  expect(final.settled?.pots.map((p) => p.awards.map((a) => a.amount))).toEqual(
    [
      [450n, 450n],
      [700n, 700n],
    ],
  );
  expect(final.boards[1].cards[3].card).toBe("3c");
  expect(final.boards[2].cards[3].card).toBe("5d");
});
it.skipIf(process.env.POKERIQ_REPLAY_BENCHMARK !== "1")(
  "measures ordinary and complex replay construction and seeks",
  () => {
    for (const name of ["six-max", "tournament-runouts", "reopened"]) {
      const input = fixtures(name);
      const count = 1000;
      const start = performance.now();
      for (let i = 0; i < count; i++) buildReplay(input);
      const built = performance.now();
      const replay = buildReplay(input);
      for (let i = 0; i < count; i++) replay.at(i % (replay.end + 1));
      const end = performance.now();
      console.log(
        name,
        "build ms",
        ((built - start) / count).toFixed(3),
        "seek ms",
        ((end - built) / count).toFixed(3),
      );
    }
  },
);
