import { describe, expect, it } from "vitest";
import { buildManual } from "./builder";
import { blankBuilder, builderSeed } from "./seed";
const identity = { id: "hand", namespace: "manual", nativeId: null };
const base = {
  ...blankBuilder,
  capacity: 2,
  button: 1,
  hero: 1,
  seats: [
    {
      index: 1,
      alias: "Hero",
      start: "90071992547409.93",
      end: "",
      cards: ["As", "Ks"],
    },
    { index: 2, alias: "Other", start: "100", end: "", cards: [null, null] },
  ],
};
describe("manual hand reconstruction", () => {
  it("keeps exact amounts and derives heads-up positions", () => {
    const built = buildManual(base, identity, null);
    expect(built.hand.seats[0]).toMatchObject({
      startingStack: 9007199254740993n,
      position: "BTN_SB",
    });
    expect(built.hand.provenance.origin).toBe("manual");
    expect(builderSeed(built.hand, []).seats[0].start).toBe(
      "90071992547409.93",
    );
  });
  it("reconciles a complete preflop walk without fabricating extra events", () => {
    const built = buildManual(
      {
        ...base,
        complete: true,
        actions: [
          { street: "preflop", seat: 1, kind: "small_blind", amount: "1" },
          { street: "preflop", seat: 2, kind: "big_blind", amount: "2" },
          { street: "preflop", seat: 1, kind: "fold" },
          { street: "preflop", seat: 2, kind: "return", amount: "1" },
        ].map((a) => ({ target: "", amount: "", ...a, allIn: false })),
        pots: [
          {
            gross: "2",
            rake: "0",
            fees: "0",
            eligible: [2],
            awards: [{ seat: 2, runout: 0, amount: "2" }],
          },
        ],
      },
      identity,
      null,
    );
    expect(built.ledger.net?.get(1)).toBe(-100n);
    expect(built.hand.events).toHaveLength(4);
  });
});
