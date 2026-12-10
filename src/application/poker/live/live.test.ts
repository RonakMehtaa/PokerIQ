import { describe, expect, it } from "vitest";
import {
  emptyDraft,
  emptySettings,
  finances,
  livePositions,
  playingSeconds,
  type LiveSession,
} from "./model";
import {
  canonicalLiveHand,
  parseDraft,
  readSettings,
  updateSettings,
} from "./validation";

const settings = readSettings(
  { ...emptySettings, venue: "Practice room", initial: "300.10" },
  "cash",
);
const session: LiveSession = {
  id: "one",
  mode: "cash",
  started: "2026-10-01T00:00:00Z",
  ended: null,
  version: 0,
  settings,
};
describe("live poker evidence", () => {
  it("creates labels from heads-up through ten-handed", () => {
    expect(livePositions(2)).toEqual(["BTN_SB", "BB"]);
    for (let seats = 2; seats <= 10; seats++)
      expect(livePositions(seats)).toHaveLength(seats);
    expect(livePositions(10)).toContain("UTG+2");
  });
  it("keeps duplicate cards out and unspecified actors and amounts unknown", () => {
    const input = {
      ...emptyDraft(),
      position: "BTN",
      hole: ["As", "Kh"],
      actions: [
        {
          street: "preflop",
          actor: "hero",
          kind: "raise",
          amount: "6.25",
          raiseTo: true,
        },
        {
          street: "flop",
          actor: "unknown",
          kind: "call",
          amount: "",
          raiseTo: false,
        },
      ],
    };
    const draft = parseDraft(input, settings, "cash");
    const hand = canonicalLiveHand(draft, settings, {
      id: "one",
      hero: "two",
      tournament: null,
      stamp: "2026-10-01T00:00:00Z",
    });
    expect(hand.events).toEqual([
      {
        sequence: 0,
        street: "preflop",
        seat: 1,
        kind: "raise",
        allIn: null,
        raiseTo: 625n,
        contributed: null,
      },
    ]);
    expect(hand).toMatchObject({
      status: "partial",
      provenance: { origin: "manual" },
      bigBlind: 200n,
      buttonSeat: null,
      pots: [],
    });
    expect(hand.seats[0].startingStack).toBeNull();
    expect(() =>
      parseDraft(
        { ...input, board: ["As", null, null, null, null] },
        settings,
        "cash",
      ),
    ).toThrow("only once");
  });
  it("uses exact separate session finances and excludes breaks", () => {
    const s = updateSettings(
      session,
      { action: "buy-in", amount: "100.20" },
      new Date("2026-10-01T00:10:00Z"),
    );
    const onBreak = updateSettings(
      { ...session, settings: s },
      { action: "break" },
      new Date("2026-10-01T01:00:00Z"),
    );
    const end = "2026-10-01T01:10:00Z";
    const ended = updateSettings(
      { ...session, settings: onBreak },
      { action: "end", values: { cashOut: "500.50", expenses: "10.10" } },
      new Date(end),
    );
    expect(finances({ ...session, settings: ended, ended: end })).toMatchObject(
      {
        invested: 40030n,
        before: 10020n,
        expenses: 1010n,
        net: 9010n,
      },
    );
    expect(
      playingSeconds(
        { ...session, settings: ended, ended: end },
        Date.parse(end),
      ),
    ).toBe(3600);
  });
  it("keeps tournament chips independent of cash denomination", () => {
    const tour = readSettings(
      {
        ...settings,
        small: "50",
        big: "100",
        ante: "100",
        anteType: "big-blind",
      },
      "tournament",
    );
    expect(() =>
      parseDraft({ ...emptyDraft(), stack: "1.2" }, tour, "tournament"),
    ).toThrow();
    expect(
      updateSettings(
        { ...session, mode: "tournament", settings: tour },
        { action: "levels", values: { small: "75", big: "150", ante: "150" } },
        new Date(),
      ).big,
    ).toBe("150");
  });
});
