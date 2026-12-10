import { describe, expect, it } from "vitest";
import { recordedCallDifference, wagerShortcuts } from "./actions";
import { emptyDraft, emptySettings, type LiveAction } from "./model";
import { canonicalLiveHand, parseDraft } from "./validation";

const raise = (actor: string, amount: string): LiveAction => ({
  actor,
  amount,
  street: "preflop",
  kind: "raise",
  raiseTo: true,
});
describe("recorded action entry", () => {
  it("subtracts exact raise-to totals and rejects unknown or superseded prices", () => {
    const steps = [raise("hero", "15"), raise("opponent-1", "40")];
    expect(recordedCallDifference(steps, "preflop", "hero", 2)).toBe("25");
    expect(
      recordedCallDifference(
        [raise("hero", "15.15"), raise("opponent-1", "40.20")],
        "preflop",
        "hero",
        2,
      ),
    ).toBe("25.05");
    expect(
      recordedCallDifference(
        [steps[0], raise("unknown", "40")],
        "preflop",
        "hero",
        2,
      ),
    ).toBeNull();
    expect(
      recordedCallDifference(
        [steps[0], { ...steps[1], raiseTo: false }],
        "preflop",
        "hero",
        2,
      ),
    ).toBeNull();
    expect(recordedCallDifference(steps, "flop", "hero", 2)).toBeNull();
    expect(wagerShortcuts("200", 0, []).fixed).toContain("400");
  });
  it("preserves unnamed actors with partial evidence and canonical raise-to semantics", () => {
    const draft = parseDraft(
      {
        ...emptyDraft(),
        position: "BTN",
        actions: [
          raise("hero", "15"),
          raise("opponent-1", "40"),
          {
            actor: "hero",
            amount: "25",
            street: "preflop",
            kind: "call",
            raiseTo: false,
          },
          {
            actor: "opponent-2",
            amount: "",
            street: "flop",
            kind: "check",
            raiseTo: false,
          },
        ],
      },
      emptySettings,
      "cash",
    );
    const hand = canonicalLiveHand(draft, emptySettings, {
      id: "quick",
      hero: "hero",
      tournament: null,
      stamp: "2026-12-10T00:00:00Z",
    });
    expect(hand.events).toMatchObject([
      { seat: 1, kind: "raise", raiseTo: 1500n, contributed: null },
      { seat: 2, kind: "raise", raiseTo: 4000n, contributed: null },
      { seat: 1, kind: "call", raiseTo: null, contributed: 2500n },
      { seat: 3, kind: "check" },
    ]);
    expect(hand.seats.filter((s) => s.index !== 1)).toEqual([
      expect.objectContaining({
        position: null,
        playerId: null,
        dealtIn: null,
      }),
      expect.objectContaining({
        position: null,
        playerId: null,
        dealtIn: null,
      }),
    ]);
    expect(hand.status).toBe("partial");
  });
});
