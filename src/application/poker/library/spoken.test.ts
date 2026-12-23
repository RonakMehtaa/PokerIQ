import { it, expect } from "vitest";
import { spokenActions } from "./spoken";
import { freshTable, parseStreet } from "./text-entry";
import { blankBuilder } from "./seed";
const six = freshTable(blankBuilder, 6, "200");
const heads = freshTable(blankBuilder, 2, "200");
const speak = (s: string) => spokenActions(s, false);
it("matches typed contributions, pot, stacks and action order", () => {
  const text =
    "U T G opens to six dollars comma cutoff calls, I three bet to twenty. Everyone else folds.";
  const a = parseStreet(six, "preflop", speak(text));
  const b = parseStreet(
    six,
    "preflop",
    "UTG opens 6, HJ folds, CO calls, BTN 3bets 20, SB folds, BB folds",
  );
  expect(a.actions).toEqual(b.actions);
  expect(a.state).toEqual(b.state);
  expect(a.state.nextActor).toBe(4);
});
it("handles heads up pronouns and sizes", () => {
  const a = parseStreet(heads, "preflop", "I open 6, BB calls");
  const d = { ...a.candidate, board: ["2c", "3d", "4h", null, null] };
  expect(
    parseStreet(d, "flop", speak("Big blind checks, I bet fifteen, he calls"))
      .state.pot,
  ).toBe(4200n);
  expect(
    parseStreet(d, "flop", speak("BB checks, I bet half pot")).actions[1]
      .amount,
  ).toBe("6");
  expect(
    parseStreet(
      freshTable(blankBuilder, 2, "202"),
      "preflop",
      speak("I limp, villain shoves for one hundred big blinds"),
    ).state.currentBet,
  ).toBe(20200n);
  expect(
    speak(
      "Under the gun, high jack, hijack, cut off, button, small blind, four bet, all in, check back",
    ),
  ).toBe("UTG, HJ, HJ, CO, BTN, SB, 4bet, all-in, check");
});
it("requires clarification instead of guessing", () => {
  expect(() => speak("I bet two fifty")).toThrow(/Clarify/);
  expect(() => spokenActions("I bet two fifty big blinds", true)).toThrow(
    /Clarify/,
  );
  expect(spokenActions("I bet two fifty chips", true)).toBe("I bet 250 chips");
  expect(() => parseStreet(six, "preflop", speak("he calls"))).toThrow(
    /Which opponent/,
  );
  expect(() => parseStreet(six, "preflop", speak("you tea gee calls"))).toThrow(
    /Unknown position/,
  );
});
