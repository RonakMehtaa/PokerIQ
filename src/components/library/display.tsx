import { displayMinor } from "@/application/poker/live/model";
import { isCard } from "@/domain/poker/validate";

export function Cards({
  cards,
  label,
}: {
  cards: readonly (string | null)[] | null;
  label: string;
}) {
  if (!cards?.some(isCard))
    return <span className="text-muted-foreground">Unknown</span>;
  const symbols = { s: "♠", h: "♥", d: "♦", c: "♣" };
  return (
    <span aria-label={label} className="inline-flex flex-wrap gap-1">
      {cards.map((card, i) =>
        isCard(card) ? (
          <span
            key={i}
            className={`rounded border border-border bg-card px-1.5 py-0.5 text-xs font-semibold tabular-nums ${/[hd]$/.test(card) ? "text-red-600 dark:text-red-400" : ""}`}
          >
            {card[0]}
            {symbols[card[1] as keyof typeof symbols]}
          </span>
        ) : (
          <span
            key={i}
            className="rounded border border-dashed border-border px-1.5 py-0.5 text-xs text-muted-foreground"
          >
            ?
          </span>
        ),
      )}
    </span>
  );
}
export function amountText(
  value: string | bigint | null | undefined,
  scale = 0,
) {
  if (value == null) return "Unknown";
  try {
    return displayMinor(
      typeof value === "bigint" ? value : BigInt(value.split(".")[0]),
      scale,
    );
  } catch {
    return "Unknown";
  }
}
export const dateText = (date: string | null) =>
  date
    ? new Date(date).toISOString().slice(0, 16).replace("T", " ") + " UTC"
    : "Unknown date";
