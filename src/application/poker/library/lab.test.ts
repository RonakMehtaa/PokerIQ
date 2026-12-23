import { expect, it } from "vitest";
import { assessHand } from "../hand-review/assessment";
import { studyInput } from "./lab";
import { blankBuilder } from "./seed";
import type { BuilderAction, BuilderDraft } from "./model";
function action(
  seat: number,
  kind: BuilderAction["kind"],
  amount = "",
  target = "",
  street: BuilderAction["street"] = "preflop",
): BuilderAction {
  return { seat, kind, amount, target, street, allIn: false };
}
const draft: BuilderDraft = {
  ...blankBuilder,
  hero: 1,
  button: 1,
  capacity: 2,
  seats: [1, 2].map((index) => ({
    index,
    start: "100",
    alias: "",
    end: "95",
    cards: index === 1 ? ["Ah", "Kh"] : ["Ad", "Ac"],
  })),
  actions: [
    action(1, "small_blind", "1"),
    action(2, "big_blind", "2"),
    action(1, "raise", "", "6"),
    action(2, "call", "4"),
    action(2, "check", "", "", "flop"),
    action(1, "check", "", "", "flop"),
    action(2, "check", "", "", "turn"),
    action(1, "check", "", "", "turn"),
  ],
  board: ["2s", "3s", "4s", "5s", "6s"],
};
it("isolates a decision, computes raise-to from prior posts and omits hindsight", () => {
  const input = studyInput(draft, "#2");
  expect(input.hand.events).toHaveLength(3);
  expect(input.hand.cards.map((c) => c.card)).toEqual(["Ah", "Kh"]);
  expect(input.hand.seats[0].endingStack).toBeNull();
  expect(assessHand(input).points[0]).toMatchObject({
    totalPot: 300n,
    call: 100n,
    contribution: 500n,
    evidence: "verified",
  });
});
it("rebuilds each street without requiring a result or mutating the source", () => {
  for (const [street, n] of [
    ["preflop", 0],
    ["flop", 3],
    ["turn", 4],
    ["river", 5],
  ] as const) {
    const input = studyInput(draft, street);
    expect(input.hand.cards).toHaveLength(2 + n);
    expect(assessHand(input).net).toBeNull();
  }
  expect(draft.seats[1].cards).toEqual(["Ad", "Ac"]);
  expect(
    studyInput({ ...draft, mode: "tournament", board: [], actions: [] }, "all")
      .hand.unit.kind,
  ).toBe("chips");
});
