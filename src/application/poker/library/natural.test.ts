import { it, expect } from "vitest";
import { freshTable } from "./text-entry";
import { reconstruct, studyAssumptions } from "./natural";
import { withCards } from "./natural-cards";
import { blankBuilder } from "./seed";
const d = freshTable(blankBuilder, 6, "400");
const pre =
  "Two limpers, Hero opens to 12, BB villian makes is 36, everyone folds, Hero calls with KQ club club";
function sample() {
  const a = reconstruct(d, "preflop", pre).result;
  const b = reconstruct(
    a.candidate,
    "flop",
    "Flop K 8 4 rainbow. He bets 55, Hero calll",
  ).result;
  const c = reconstruct(
    b.candidate,
    "turn",
    "Turn is 7, he bets 90 I fold",
  ).result;
  return { a, b, c };
}
it("reconstructs inferred seats and returns uncalled chips", () => {
  const { a, b, c } = sample();
  expect(a.state.pot).toBe(7700n);
  expect(b.state.pot).toBe(18700n);
  expect(c.state.pot).toBe(18700n);
  expect(c.state.players?.get(3)?.remaining).toBe(30900n);
  expect(c.candidate.actions.at(-1)?.kind).toBe("return");
  expect(c.candidate.seats[0].cards).toEqual(["Kc", "Qc"]);
  expect(studyAssumptions(c.candidate, "flop").join(" ")).not.toMatch(
    /turn|7♠/,
  );
  expect(studyAssumptions(c.candidate, "#2")).toEqual([]);
});
it("corrects positions, counts, stacks and suits without changing other streets", () => {
  const { c } = sample();
  const p = reconstruct(
    c.candidate,
    "turn",
    "Actually the limpers were UTG and CO.",
  ).result;
  expect(p.state.players?.get(6)?.remaining).toBe(39800n);
  expect(p.state.players?.get(5)?.remaining).toBe(40000n);
  const t = reconstruct(p.candidate, "turn", "The turn was a diamond.").result;
  expect(t.candidate.board[3]).toBe("7d");
  expect(t.candidate.actions).toEqual(p.candidate.actions);
  const f = reconstruct(
    t.candidate,
    "turn",
    "Change the flop to king eight four with two hearts.",
  ).result;
  expect(
    f.candidate.board.slice(0, 3).filter((c) => c?.endsWith("h")),
  ).toHaveLength(2);
  const stack = reconstruct(f.candidate, "turn", "Villain had 900").result;
  expect(stack.state.players?.get(3)?.remaining).toBe(80900n);
  expect(
    reconstruct(c.candidate, "turn", "There were three limpers, not two.")
      .result.state.pot,
  ).toBe(18900n);
  expect(
    reconstruct(c.candidate, "turn", "Hero was in the cutoff").result.candidate
      .hero,
  ).toBe(6);
});
it("handles missing actions, pronouns and group checks", () => {
  const a = reconstruct(
    d,
    "preflop",
    "Folds around to me, I make it 8, BB calls",
  ).result;
  const b = reconstruct(
    a.candidate,
    "flop",
    "Flop king ten five two diamonds, both players check",
  ).result;
  expect(b.state.nextActor).toBeNull();
  expect(b.candidate.board.filter((c) => c?.endsWith("d"))).toHaveLength(2);
  const t = reconstruct(
    b.candidate,
    "turn",
    "Turn is five, checks around",
  ).result;
  expect(
    reconstruct(
      t.candidate,
      "river",
      "River is queen of hearts, he checks, I check back",
    ).result.state.pot,
  ).toBe(1700n);
  expect(
    reconstruct(d, "preflop", "One player opens, I call").result.actions[2]
      .target,
  ).toBe("4");
  expect(
    reconstruct(d, "preflop", "A couple of players limp, I call").result.state
      .pot,
  ).toBe(900n);
});
it("assigns repeatable suits and rejects impossible duplicates", () => {
  for (const s of [
    "KQs",
    "KQ offsuit",
    "pocket sixes",
    "king queen suited hearts",
  ]) {
    const a = withCards(d, "preflop", s);
    expect(a).toEqual(withCards(d, "preflop", s));
    expect(new Set(a.seats[0].cards).size).toBe(2);
  }
  expect(() =>
    withCards(
      withCards(d, "preflop", "KQ heart heart"),
      "flop",
      "K 8 5 monotone hearts",
    ),
  ).toThrow(/conflict/);
  expect(() => withCards(d, "flop", "K K 5 monotone")).toThrow(/conflict/);
});
it("previews both sides of a corrected matched call and preserves the original", () => {
  const { b } = sample();
  const edit = reconstruct(b.candidate, "flop", "I called 65, not 55.");
  expect(edit.result.state.pot).toBe(20700n);
  expect(edit.change).toMatch(/bet and Hero call/);
  expect(b.candidate.actions.at(-1)?.amount).toBe("55");
});
it("recomputes pot fractions and implied calls when limper counts change", () => {
  const a = reconstruct(d, "preflop", pre).result;
  const b = reconstruct(
    a.candidate,
    "flop",
    "Flop K 8 4 rainbow, he bets half pot, I call",
  ).result;
  expect(b.state.pot).toBe(15400n);
  const c = reconstruct(
    b.candidate,
    "flop",
    "There were three limpers, not two",
  ).result;
  expect(c.state.pot).toBe(15800n);
  expect(c.actions[0].amount).toBe("39.5");
});
it("keeps an explicitly named villain and flags invalid corrections", () => {
  const { b } = sample();
  expect(() => reconstruct(b.candidate, "flop", "Villain had 15")).toThrow(
    /preflop/,
  );
  const changed = structuredClone(d);
  changed.seats[2].start = "";
  const a = reconstruct(
    changed,
    "preflop",
    "Folds around to me, I raise 10, BB villain calls",
  ).result;
  expect(studyAssumptions(a.candidate)).toContain("Default stack used for BB");
  expect(
    reconstruct(
      { ...a.candidate, board: ["2c", "3d", "4h", null, null] },
      "flop",
      "Villain jams",
    ).result.actions[0].amount,
  ).toBe("390");
});
it("accepts standalone pockets and boards without spoken commas", () => {
  const pocket = reconstruct(d, "preflop", "pocket sixes").result;
  expect(pocket.candidate.seats[0].cards).toEqual(["6s", "6d"]);
  const { a } = sample();
  const flop = reconstruct(
    a.candidate,
    "flop",
    "Flop ace nine three rainbow villain bets 20 I call",
  ).result;
  expect(flop.state.pot).toBe(11700n);
  expect(
    reconstruct(flop.candidate, "turn", "Turn is five").result.candidate
      .board[3],
  ).toBe("5s");
});
