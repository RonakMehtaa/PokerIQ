import { describe, expect, it } from "vitest";
import type { Hand } from "./hand";
import { decodeAmount, encodeAmount } from "./integer";
import { validateHand } from "./validate";

function partialHand(): Hand {
  return {
    id: "hand",
    namespace: "live",
    nativeId: null,
    variant: "nlhe",
    unit: { kind: "chips", tournamentId: "tournament" },
    status: "partial",
    occurredAt: null,
    sourceTimezone: null,
    sourceOffsetMinutes: null,
    capacity: 6,
    buttonSeat: 1,
    heroSeat: 1,
    smallBlind: 100n,
    bigBlind: 200n,
    ante: null,
    runouts: 2,
    seats: [
      {
        index: 1,
        playerId: "hero",
        position: "BTN",
        dealtIn: true,
        startingStack: 1500n,
        endingStack: null,
      },
    ],
    events: [
      {
        sequence: 2,
        street: "preflop",
        kind: "raise",
        seat: 1,
        contributed: 450n,
        raiseTo: 650n,
        allIn: false,
      },
      { sequence: 8, street: "turn", kind: "deal", runout: 1 },
    ],
    cards: [
      {
        location: "board",
        runout: 0,
        slot: 1,
        card: "As",
        visibility: "known",
        firstObservedAt: null,
      },
      {
        location: "board",
        runout: 1,
        slot: 4,
        card: "Kh",
        visibility: "known",
        firstObservedAt: 8,
      },
      {
        location: "board",
        runout: 2,
        slot: 4,
        card: null,
        visibility: "unknown",
        firstObservedAt: null,
      },
      {
        location: "hole",
        seat: 1,
        slot: 1,
        card: null,
        visibility: "withheld",
        firstObservedAt: null,
      },
    ],
    pots: [
      {
        index: 1,
        gross: null,
        rake: null,
        fees: null,
        eligibleSeats: null,
        awards: [],
      },
    ],
    provenance: { origin: "manual", source: null },
    issues: [],
  };
}

describe("canonical NLHE evidence", () => {
  it("accepts partially observed runouts without filling missing information", () => {
    const hand = partialHand();
    expect(validateHand(hand)).toEqual([]);
    expect(hand.cards[2].card).toBeNull();
    expect(hand.ante).toBeNull();
  });

  it("flags repeated cards, invalid sequences, overlapping slots and bad references", () => {
    const hand = partialHand();
    const invalid = {
      ...hand,
      events: [
        ...hand.events,
        { sequence: 8, kind: "fold", street: "turn", seat: 4 } as const,
      ],
      cards: [
        ...hand.cards,
        {
          location: "board",
          runout: 2,
          slot: 1,
          card: "As",
          visibility: "known",
          firstObservedAt: 99,
        } as const,
      ],
    };
    expect(validateHand(invalid).map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        "invalid_sequence",
        "invalid_seat",
        "invalid_observation_event",
        "duplicate_card",
        "overlapping_board_slot",
      ]),
    );
  });

  it("reconciles observed awards only when the whole pot ledger is available", () => {
    const hand = partialHand();
    const pot = {
      index: 0,
      gross: 100n,
      rake: 5n,
      fees: 2n,
      eligibleSeats: [1],
      awards: [{ seat: 1, runout: 1, amount: 94n }],
    };
    expect(
      validateHand({ ...hand, status: "complete", pots: [pot] }),
    ).toContainEqual(expect.objectContaining({ code: "unbalanced_pot" }));
    expect(
      validateHand({
        ...hand,
        status: "complete",
        pots: [{ ...pot, fees: null }],
      }),
    ).toEqual([]);
  });
});

describe("integer serialization", () => {
  it.each([0n, 9_007_199_254_740_993n, 9_223_372_036_854_775_807n])(
    "round-trips %s",
    (amount) => {
      expect(decodeAmount(encodeAmount(amount))).toBe(amount);
    },
  );

  it.each([2, null, "01", "+1", "-1", "1.0", "1e3", "9223372036854775808"])(
    "rejects %s",
    (amount) => {
      expect(() => decodeAmount(amount)).toThrow();
    },
  );
});
