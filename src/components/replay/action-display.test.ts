import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parseHistory } from "@/application/poker/parsing";
import { buildReplay } from "@/domain/poker/replay";
import { actionDisplay, replayAmount } from "./action-display";

function actions(name: string) {
  const result = parseHistory(
    readFileSync("src/application/poker/parsing/fixtures/" + name + ".txt"),
  ).records[0];
  expect(result.status).toBe("valid");
  if (!result.hand) throw new Error("Missing hand");
  const input = {
    hand: result.hand,
    settlement: result.settlement ?? undefined,
  };
  return { input, steps: buildReplay(input).steps };
}

it("shows cash calls as contributions and separates the absolute raise-to from the amount added", () => {
  const { input, steps } = actions("six-max");
  const amount = replayAmount(input.hand.unit);
  const labels = steps.map((step) => actionDisplay(step, amount));
  expect(labels).toContainEqual({
    label: "Raise to $3.00",
    detail: "Added $3.00",
  });
  expect(labels).toContainEqual({ label: "Call $2.00", detail: null });
  expect(labels).toContainEqual({ label: "Bet $4.00", detail: null });
  expect(labels).toContainEqual({ label: "Small blind $0.50", detail: null });
  expect(labels).toContainEqual({ label: "Check", detail: null });
});

it("names tournament raises, bets and calls explicitly when they exhaust the stack", () => {
  const { input, steps } = actions("tournament-runouts");
  const labels = steps.map((step) =>
    actionDisplay(step, replayAmount(input.hand.unit)),
  );
  expect(labels).toContainEqual({
    label: "All-in raise to 290 chips",
    detail: "Added 240 chips",
  });
  expect(labels).toContainEqual({
    label: "All-in bet 700 chips",
    detail: null,
  });
  expect(labels).toContainEqual({
    label: "All-in call 700 chips",
    detail: null,
  });
});

it("uses the recorded total on an unsupported prefix and leaves missing contributions and totals unknown", () => {
  const { input, steps } = actions("six-max");
  const amount = replayAmount(input.hand.unit);
  const source = steps.find((step) => step.event.kind === "raise")!;
  if (source.event.kind !== "raise") throw new Error("Expected a raise");
  const partial = {
    ...source,
    contribution: null,
    after: { ...source.after, players: null },
    event: { ...source.event, contributed: null },
  };
  expect(actionDisplay(partial, amount)).toEqual({
    label: "Raise to $3.00",
    detail: null,
  });
  expect(
    actionDisplay(
      { ...partial, event: { ...partial.event, raiseTo: null } },
      amount,
    ),
  ).toEqual({ label: "Raise", detail: null });
  expect(
    actionDisplay(
      {
        ...partial,
        event: {
          ...partial.event,
          kind: "all_in",
          raiseTo: null,
          contributed: 1280n,
        },
      },
      amount,
    ),
  ).toEqual({ label: "All-in $12.80", detail: null });
});

it("formats the exact amount with its currency or chips even beyond Number precision", () => {
  expect(
    replayAmount({ kind: "currency", currency: "EUR", scale: 2 })(
      900719925474099301n,
    ),
  ).toBe("€9,007,199,254,740,993.01");
  expect(
    replayAmount({ kind: "currency", currency: "CAD", scale: 2 })(50n),
  ).toBe("CA$0.50");
  expect(replayAmount({ kind: "chips", tournamentId: "test" })(1200n)).toBe(
    "1,200 chips",
  );
});
