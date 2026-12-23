import { it, expect } from "vitest";
import { blankBuilder } from "./seed";
import { freshTable, parseStreet } from "./text-entry";
import { assessHand } from "../hand-review/assessment";
import { studyInput } from "./lab";
const six = freshTable(blankBuilder, 6, "200");
const heads = freshTable(blankBuilder, 2, "100");
const flop = ["2c", "3d", "4h", null, null];
const first =
  "UTG raises to 6, CO calls, I call, BB calls. Everyone else folds.";
it("expands the stated folds clockwise and follows the four-street example", () => {
  const pre = parseStreet(six, "preflop", first);
  expect(pre.actions.map((a) => [a.seat, a.kind, a.amount])).toEqual([
    [2, "small_blind", "1"],
    [3, "big_blind", "2"],
    [4, "raise", "6"],
    [5, "fold", ""],
    [6, "call", "6"],
    [1, "call", "6"],
    [2, "fold", ""],
    [3, "call", "4"],
  ]);
  expect(pre.state.pot).toBe(2500n);
  expect(pre.state.nextActor).toBeNull();
  const f = parseStreet(
    { ...pre.candidate, board: flop },
    "flop",
    "BB checks, UTG bets 15, CO folds, I call, BB folds.",
  );
  expect(f.state.pot).toBe(5500n);
  expect(f.state.activeSeats).toEqual([1, 4]);
  const t = parseStreet(
    { ...f.candidate, board: [...flop.slice(0, 3), "5s", null] },
    "turn",
    "UTG checks, I bet 30, UTG calls.",
  );
  const r = parseStreet(
    { ...t.candidate, board: [...t.candidate.board.slice(0, 4), "8h"] },
    "river",
    "UTG checks, I check back.",
  );
  expect(r.state.pot).toBe(11500n);
  expect(r.state.players?.get(1)?.remaining).toBe(14900n);
  expect(r.state.players?.get(3)?.folded).toBe(true);
  expect(
    assessHand(studyInput(r.candidate, "flop")).timeline.at(-1)?.boards[0]
      .cards,
  ).toEqual(flop.slice(0, 3));
  const change = parseStreet(
    r.candidate,
    "preflop",
    "UTG raises to 6, everyone folds",
  );
  expect(change.conflict).toMatch(/one player/);
  expect(change.trimmed.board.some(Boolean)).toBe(false);
  expect(r.candidate.actions).toHaveLength(18);
  expect(parseStreet(r.candidate, "preflop", first).conflict).toBe("");
  expect(() => parseStreet(r.candidate, "turn", "CO checks")).toThrow(/folded/);
});
it("handles limps, seats, aliases and an incomplete call", () => {
  const a = parseStreet(
    six,
    "preflop",
    "Folds to the cutoff. CO limps; me flats 2\nSmall blind calls 1",
  );
  expect(a.state.nextActor).toBe(3);
  expect(a.state.pot).toBe(800n);
  expect(
    parseStreet(heads, "preflop", "My limp, villain checks").state.pot,
  ).toBe(400n);
});
it("keeps raises by, raise-to, 3bet and 4bet distinct", () => {
  const a = parseStreet(
    heads,
    "preflop",
    "I open $6. BB 3-bets by 12, Hero 4bets to 20 BB, opponent calls 22",
  );
  expect(a.actions.slice(2).map((x) => x.amount)).toEqual([
    "5",
    "16",
    "34",
    "22",
  ]);
  expect(a.state.pot).toBe(8000n);
  expect(
    parseStreet(heads, "preflop", "button raises 6, BB reraises to 18, I call")
      .state.pot,
  ).toBe(3600n);
});
it("caps calls and returns excess automatically", () => {
  const d = structuredClone(heads);
  d.seats[1].start = "30";
  const a = parseStreet(d, "preflop", "I shove, BB calls");
  expect(a.actions.slice(-2).map((x) => x.amount)).toEqual(["28", "70"]);
  expect(a.state.activeSeats).toEqual([]);
  expect(a.state.players?.get(1)?.remaining).toBe(7000n);
  expect(a.state.pot).toBe(6000n);
  expect(() =>
    parseStreet({ ...a.candidate, board: flop }, "flop", "BB checks"),
  ).toThrow(/all-in/);
  expect(parseStreet(heads, "preflop", "I jam, BB all-in").state.pot).toBe(
    20000n,
  );
});
it.each([
  ["half pot", "6"],
  ["third pot", "4"],
  ["pot-sized", "12"],
  ["75% pot", "9"],
  ["50%", "6"],
])("sizes %s from the ledger", (size, amount) => {
  const a = parseStreet(heads, "preflop", "SB raises to 3bb, BB calls");
  expect(
    parseStreet(
      { ...a.candidate, board: flop },
      "flop",
      "BB bets " + size + ", I call",
    ).actions[0].amount,
  ).toBe(amount);
});
it("supports chip tournaments with antes and exact currency amounts", () => {
  const a = parseStreet(
    { ...heads, mode: "tournament", ante: "1" },
    "preflop",
    "I open to 8 chips. BB calls",
  );
  expect(a.state.pot).toBe(18n);
  expect(
    parseStreet(
      { ...heads, small: "0.25", big: "0.50" },
      "preflop",
      "I raise to $1.25, BB calls .75",
    ).state.pot,
  ).toBe(250n);
  expect(parseStreet(six, "preflop", "Everyone folds").state.pot).toBe(200n);
});
it.each([
  ["villain calls", /Which opponent/],
  ["UTG calls, CO calls", /HJ/],
  ["I call", /UTG/],
  ["UTG opens", /size/],
  ["UTG 3bets 6", /bet number/],
  ["UTG raises to 3", /minimum/],
  ["UTG calls 5", /amount to call/],
  ["UTG checks", /cannot check/],
  ["UTG raises to 300", /exceeds/],
  ["UTG bets 6", /Facing/],
  ["UTG folds, UTG checks", /folded/],
])("rejects %s", (line, reason) => {
  expect(() => parseStreet(six, "preflop", line)).toThrow(reason);
});

it("skips a short all-in blind on the flop while two players continue", () => {
  const d = freshTable(blankBuilder, 3, "200");
  d.seats[1].start = "5";
  const a = parseStreet(d, "preflop", "I raise to 6, SB calls, BB calls");
  expect(a.state.pot).toBe(1700n);
  const b = parseStreet(
    { ...a.candidate, board: flop },
    "flop",
    "BB checks, I bet 10, BB calls",
  );
  expect(b.state.pot).toBe(3700n);
  expect(b.state.activeSeats).toEqual([1, 3]);
  expect(b.state.players?.get(2)?.remaining).toBe(0n);
});
it("reads chip amounts with thousands separators", () => {
  const d = freshTable({ ...blankBuilder, mode: "tournament" }, 2, "5000");
  expect(
    parseStreet(d, "preflop", "I open 1,000 chips, BB calls").state.pot,
  ).toBe(2000n);
});
