import Link from "next/link";
import type { CSSProperties } from "react";
import type { Hand } from "@/domain/poker/hand";
import type { ReplayCard, ReplayState } from "@/domain/poker/replay";
import { replayAction } from "@/domain/poker/replay";
import { amountText } from "@/components/library/display";

const symbols = { s: "♠", h: "♥", d: "♦", c: "♣" };
const suitNames = { s: "spades", h: "hearts", d: "diamonds", c: "clubs" };
const deck = {
  s: "text-foreground",
  h: "text-red-600 dark:text-red-400",
  d: "text-blue-600 dark:text-blue-400",
  c: "text-green-700 dark:text-green-400",
};

export function ReplayCards({
  cards,
  four,
  label,
}: {
  cards: ReplayCard[];
  four: boolean;
  label: string;
}) {
  return (
    <span aria-label={label} className="inline-flex gap-0.5 sm:gap-1">
      {cards.map(({ card, state }, i) => {
        const suit = card?.[1] as keyof typeof symbols | undefined;
        return (
          <span
            key={i}
            aria-label={
              suit
                ? card![0] + " of " + suitNames[suit]
                : state === "hidden"
                  ? "Hidden card"
                  : "Unknown card"
            }
            className={
              "inline-flex h-6 min-w-5 items-center justify-center rounded border px-0.5 text-[10px] font-bold sm:h-8 sm:min-w-7 sm:text-xs " +
              (suit
                ? "border-border bg-card " +
                  (four
                    ? deck[suit]
                    : suit === "h" || suit === "d"
                      ? deck.h
                      : deck.s)
                : "border-dashed border-border bg-background/70 text-muted-foreground")
            }
          >
            {suit ? card![0] + symbols[suit] : state === "hidden" ? "·" : "?"}
          </span>
        );
      })}
    </span>
  );
}

export function ReplayTable({
  hand,
  state,
  four,
  names,
}: {
  hand: Hand;
  state: ReplayState;
  four: boolean;
  names: Record<number, string>;
}) {
  const scale = hand.unit.kind === "currency" ? hand.unit.scale : 0;
  const unit = hand.unit.kind === "currency" ? hand.unit.currency : "chips";
  const amount = (n: bigint | null) => amountText(n, scale);
  const anchor = hand.heroSeat ?? state.seats[0]?.index ?? 1;
  const boards = state.boards.filter(
    (board) =>
      board.runout === 0 || board.cards.some((card) => card.state !== "hidden"),
  );
  return (
    <div
      aria-label="Poker table"
      className="relative isolate h-[27rem] min-w-0 overflow-hidden rounded-xl border border-border bg-card sm:h-[31rem]"
    >
      <div
        className="absolute inset-x-[9%] inset-y-[11%] rounded-[45%] border border-primary/40 bg-primary/[0.055]"
        aria-hidden="true"
      />
      <div className="absolute top-3 left-3 text-[11px] text-muted-foreground">
        Blinds {amount(hand.smallBlind)} / {amount(hand.bigBlind)} {unit}
      </div>
      <div className="absolute inset-x-[17%] top-1/2 grid -translate-y-1/2 justify-items-center gap-1.5 text-center">
        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          {state.street}
        </p>
        {boards.map((board, i) => (
          <div
            key={board.runout}
            className="flex flex-wrap items-center justify-center gap-1"
          >
            {boards.length > 1 && (
              <span className="text-[10px] text-muted-foreground">
                {board.runout === 0 ? "Shared" : "Board " + i}
              </span>
            )}
            <ReplayCards
              cards={board.cards}
              four={four}
              label={
                board.runout === 0 ? "Community cards" : "Board " + board.runout
              }
            />
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          {state.finished ? "Gross pot" : "Current pot"}
        </p>
        <p
          className="text-base font-semibold tabular-nums sm:text-xl"
          aria-label="Pot"
        >
          {state.pot === null ? "Unavailable" : amount(state.pot) + " " + unit}
        </p>
        {state.event && !state.finished && (
          <p className="max-w-[12rem] truncate text-[11px] text-muted-foreground">
            {"seat" in state.event ? names[state.event.seat] + " · " : ""}
            {replayAction(state.event)}
          </p>
        )}
      </div>
      {state.seats.map((seat) => {
        const step = (seat.index - anchor + hand.capacity) % hand.capacity;
        const angle = (step / hand.capacity) * 2 * Math.PI;
        const style = {
          left: 50 + 38 * Math.sin(angle) + "%",
          top: 50 + 35 * Math.cos(angle) + "%",
        } satisfies CSSProperties;
        const acting = state.acting === seat.index;
        return (
          <div
            key={seat.index}
            style={style}
            data-seat={seat.index}
            className={
              "absolute grid w-[calc(23%-1px)] max-w-28 -translate-x-1/2 -translate-y-1/2 justify-items-center gap-0.5 rounded-lg border bg-background/95 px-0.5 py-1 text-center shadow-sm sm:gap-1 sm:px-1.5 " +
              (acting
                ? "border-primary ring-1 ring-primary/50"
                : seat.awards.length
                  ? "border-primary/50"
                  : "border-border")
            }
          >
            <span
              className="max-w-full truncate text-[10px] font-medium sm:text-xs"
              title={names[seat.index]}
            >
              {names[seat.index]}
            </span>
            <span className="w-full truncate text-[9px] text-muted-foreground sm:text-[11px]">
              {seat.position ?? "Seat " + seat.index}
              {hand.heroSeat === seat.index ? " · Hero" : ""}
              {hand.buttonSeat === seat.index ? " · D" : ""}
            </span>
            <ReplayCards
              cards={seat.cards}
              label={names[seat.index] + " hole cards"}
              four={four}
            />
            <span
              className="max-w-full truncate text-[10px] font-medium tabular-nums sm:text-xs"
              aria-label={names[seat.index] + " stack"}
            >
              {amount(seat.remaining)}
            </span>
            <span className="w-full truncate text-[9px] text-muted-foreground sm:text-[11px]">
              {seat.folded
                ? "Folded"
                : seat.mucked
                  ? "Mucked"
                  : seat.allIn
                    ? "All-in"
                    : acting
                      ? "Acting"
                      : seat.awards.length
                        ? "Awarded"
                        : seat.streetContribution !== null &&
                            seat.streetContribution > 0n
                          ? "In play " + amount(seat.streetContribution)
                          : " "}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function SeatEvidence({
  hand,
  state,
  names,
}: {
  hand: Hand;
  state: ReplayState;
  names: Record<number, string>;
}) {
  const amount = (n: bigint | null) =>
    amountText(n, hand.unit.kind === "currency" ? hand.unit.scale : 0);
  return (
    <details className="rounded-lg border border-border p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        Seat details and historical profiles
      </summary>
      <p className="mt-1 text-xs text-muted-foreground">
        Profiles summarize recorded historical play, including hands played
        after this one.
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr>
              {[
                "Player",
                "Position",
                "Starting stack",
                "Stack",
                "Street contributed",
                "Total contributed",
              ].map((label) => (
                <th key={label} className="px-2 py-1">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {state.seats.map((seat) => (
              <tr key={seat.index} className="border-t border-border">
                <td className="px-2 py-2">
                  {seat.playerId ? (
                    <Link
                      className="text-primary underline"
                      href={"/players/" + seat.playerId}
                    >
                      {names[seat.index]}
                    </Link>
                  ) : (
                    names[seat.index]
                  )}
                </td>
                <td className="px-2">{seat.position ?? "Unknown"}</td>
                <td className="px-2">{amount(seat.startingStack)}</td>
                <td className="px-2">{amount(seat.remaining)}</td>
                <td className="px-2">{amount(seat.streetContribution)}</td>
                <td className="px-2">{amount(seat.contribution)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
