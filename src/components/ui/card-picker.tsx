"use client";
import { useState } from "react";
import { ranks, suits, type Card } from "@/domain/poker/hand";
import { Tap } from "@/components/live/controls";
const suitNames = { s: "Spades", h: "Hearts", d: "Diamonds", c: "Clubs" };
const suitSymbols = { s: "♠", h: "♥", d: "♦", c: "♣" };
const textCard = (card: Card) =>
  card[0] + suitSymbols[card[1] as keyof typeof suitSymbols];

export function CardPicker({
  title,
  cards,
  known,
  onChange,
  labels,
  initialSlot,
  autoThrough,
}: {
  title: string;
  cards: (Card | null)[];
  known: (Card | null)[];
  onChange: (cards: (Card | null)[]) => void;
  labels: string[];
  initialSlot?: number;
  autoThrough?: number;
}) {
  const [slot, setSlot] = useState<number | null>(() => {
    if (initialSlot === undefined) return null;
    const missing = cards.findIndex(
      (value, index) => index >= initialSlot && !value,
    );
    return missing < 0 ? null : missing;
  });
  const [rank, setRank] = useState<(typeof ranks)[number] | null>(null);
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="flex flex-wrap gap-1.5">
        {cards.map((card, i) => (
          <Tap
            key={i}
            selected={slot === i}
            aria-label={labels[i] + (card ? " " + textCard(card) : " unknown")}
            onClick={() => {
              setSlot(slot === i && initialSlot === undefined ? null : i);
              setRank(null);
            }}
            className={
              card && (card[1] === "h" || card[1] === "d")
                ? "text-red-600 dark:text-red-400"
                : ""
            }
          >
            {card ? textCard(card) : labels[i]}
          </Tap>
        ))}
      </div>
      {slot !== null && (
        <div className="rounded-md border border-border p-2">
          <div className="grid grid-cols-5 gap-1 min-[375px]:grid-cols-6 sm:grid-cols-7">
            {[...ranks].reverse().map((r) => (
              <Tap
                key={r}
                className="px-0"
                selected={rank === r}
                onClick={() => setRank(r)}
              >
                {r}
              </Tap>
            ))}
          </div>
          {rank && (
            <div className="mt-2 flex flex-wrap gap-1">
              {suits.map((s) => {
                const card: Card = `${rank}${s}`;
                return (
                  <Tap
                    key={s}
                    aria-label={suitNames[s]}
                    disabled={known.includes(card) && cards[slot] !== card}
                    onClick={() => {
                      const next = [...cards];
                      next[slot] = card;
                      onChange(next);
                      setRank(null);
                      const following = next.findIndex(
                        (value, i) =>
                          i > slot &&
                          (autoThrough === undefined || i <= autoThrough) &&
                          value === null,
                      );
                      setSlot(following < 0 ? null : following);
                    }}
                  >
                    {suitSymbols[s]}
                  </Tap>
                );
              })}
            </div>
          )}
          {cards[slot] && (
            <Tap
              className="mt-2"
              onClick={() => {
                const next = [...cards];
                next[slot] = null;
                onChange(next);
                setSlot(null);
              }}
            >
              Remove card
            </Tap>
          )}
        </div>
      )}
    </div>
  );
}
