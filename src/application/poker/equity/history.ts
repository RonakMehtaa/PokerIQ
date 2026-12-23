import type { Card } from "@/domain/poker/hand";
import { buildReplay, type ReplayInput } from "@/domain/poker/replay";

export type StudyCards = {
  players: { label: string; range?: string; cards: (Card | null)[] }[];
  board: (Card | null)[];
  notice: string;
};

export function historicalCards(
  input: ReplayInput,
  step: number,
  full: boolean,
  runout: number,
  aliases: Record<number, string>,
): StudyCards {
  const replay = buildReplay(input);
  const recorded = replay.at(step);
  const information = full ? replay.at(step, true) : recorded;
  const branch = recorded.boards.find(
    (b) => b.runout === runout && b.cards.some((c) => c.state !== "hidden"),
  );
  const board = (branch ?? recorded.boards[0]).cards.map((c) => c.card);
  const players = information.seats
    .filter((s) => s.dealtIn !== false && !s.folded)
    .sort(
      (a, b) =>
        Number(b.index === input.hand.heroSeat) -
          Number(a.index === input.hand.heroSeat) || a.index - b.index,
    )
    .map((s) => ({
      label: aliases[s.index] ?? "Seat " + s.index,
      cards: s.cards.map((c) => c.card),
    }));
  return {
    board,
    players,
    notice:
      (full
        ? "Historical hindsight · includes recorded hole cards that may have been revealed later."
        : "Recorded perspective · only hole cards available at this event.") +
      ` Board cards are limited to the selected historical ${recorded.street} checkpoint.` +
      (recorded.boards.length > 1
        ? branch && runout > 0
          ? ` Runout ${runout} selected.`
          : " Uses the shared board prefix."
        : "") +
      " Enter any missing pockets explicitly. Dead cards are optional.",
  };
}
