import { evaluateHand } from "@/domain/poker/equity/evaluate";
import { decisionState, streetSPR } from "@/domain/poker/math/decision";
import {
  buildReplay,
  replayAction,
  type ReplayInput,
} from "@/domain/poker/replay";
import type { Card } from "@/domain/poker/hand";
import { startingHand } from "@/domain/poker/statistics/starting-hand";

const streets = ["preflop", "flop", "turn", "river"] as const;

function known(cards: readonly (Card | null)[]) {
  return cards.filter((card): card is Card => card !== null);
}

export function assessHand(input: ReplayInput) {
  const replay = buildReplay(input);
  const { hand } = input;
  const hero = replay.at(0).seats.find((seat) => seat.index === hand.heroSeat);
  const cards = hero?.cards.map(({ card }) => card) ?? [];
  const openingSPR = streetSPR(input, replay);
  const decisions = replay.steps.flatMap(({ event, contribution }) => {
    if (!hero || !("seat" in event) || event.seat !== hero.index) return [];
    const state = decisionState(input, event.sequence, false, replay);
    if (!state) return [];
    const board = known(state.board);
    const visible = [...known(cards), ...board];
    const strength =
      known(cards).length === 2 &&
      board.length >= 3 &&
      new Set(visible).size === visible.length
        ? evaluateHand(visible).description
        : null;
    // Rank only from information available before the decision and the
    // recorded commitment. Settlement and later revealed cards are excluded.
    const cost = state.evidence === "verified" ? (state.call ?? 0n) : 0n;
    const weight =
      contribution !== null && contribution > cost ? contribution : cost;
    return [{ ...state, board, strength, weight, contribution }];
  });
  const points = decisions
    .filter((item) => item.weight > 0n)
    .toSorted((a, b) =>
      a.weight === b.weight
        ? a.sequence - b.sequence
        : a.weight > b.weight
          ? -1
          : 1,
    )
    .slice(0, 3);
  const final = replay.at(replay.end);
  const timeline = streets.flatMap((street) => {
    const steps = replay.steps.filter(({ event }) => event.street === street);
    if (!steps.length) return [];
    const snap = replay.at(replay.steps.indexOf(steps.at(-1)!) + 1);
    return [
      {
        street,
        actions: steps.map(({ event, contribution }) => ({
          sequence: event.sequence,
          seat: "seat" in event ? event.seat : null,
          label: replayAction(event),
          contribution,
          raiseTo: "raiseTo" in event ? event.raiseTo : null,
        })),
        decisions: decisions.filter((item) => item.street === street),
        boards: snap.boards
          .map((board) => ({
            runout: board.runout,
            cards: known(
              board.cards
                .slice(
                  0,
                  streets.indexOf(street) === 0
                    ? 0
                    : streets.indexOf(street) + 2,
                )
                .map(({ card }) => card),
            ),
          }))
          .filter((board) => board.cards.length),
        opening: openingSPR.find((row) => row.street === street) ?? null,
      },
    ];
  });
  return {
    cards,
    starting: startingHand(cards[0] ?? null, cards[1] ?? null).className,
    position: hero?.position ?? null,
    recordedPosition:
      hand.seats.find((seat) => seat.index === hand.heroSeat)?.position ?? null,
    hero: hero?.index ?? null,
    status: hand.status,
    mode: hand.unit.kind === "currency" ? "cash" : "tournament",
    unit: hand.unit,
    net: final.settled?.net ?? null,
    points,
    timeline,
  };
}

export type Assessment = ReturnType<typeof assessHand>;
export type ReviewDecision = Assessment["points"][number];

export function reviewPoint(decision: ReviewDecision) {
  if (decision.recordedAction === "fold")
    return "Hero faced a recorded wager. A call retains a chance at the pot but risks the call price; folding leaves earlier contributions in the pot.";
  if (
    (decision.recordedAction === "call" || decision.terminal) &&
    decision.potOdds &&
    decision.call &&
    decision.evidence === "verified"
  ) {
    return decision.terminal
      ? "This call can be compared with folding using the verified break-even share. Its merit depends on which hands the opponent could hold."
      : "The price gives a starting point for a call. Later betting can change how much of that equity Hero realizes; folding avoids that exposure.";
  }
  if (["raise", "bet", "all_in"].includes(decision.recordedAction))
    return "Hero committed chips aggressively. Compare the chosen size with a smaller investment where legal. A larger size risks more and can change which hands continue.";
  return "The recorded contribution puts this decision on the review list. Gaps in the betting record limit comparisons between lines.";
}
