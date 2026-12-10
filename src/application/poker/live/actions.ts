import { displayMinor, minor, type LiveAction, type LiveStreet } from "./model";

export function unnamedOpponents(capacity: number) {
  return Array.from({ length: capacity - 1 }, (_, i) => `opponent-${i + 1}`);
}

export function liveActorLabel(actor: string) {
  if (actor === "hero") return "Hero";
  if (actor === "unknown") return "Unknown opponent";
  if (actor === "opponent-1") return "Opponent";
  if (actor.startsWith("opponent-")) return "Opponent " + actor.slice(9);
  return actor === "BTN_SB" ? "BTN/SB" : actor;
}

export function actionAmountText(amount: bigint, scale: number) {
  const text = displayMinor(amount, scale);
  return scale === 0 ? text : text.replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * Two explicit raise-to totals anchor the same street's recorded commitments.
 * This compares observed amounts only. It provides no legal-action or betting
 * reconstruction for missing blinds, unidentified actions or ambiguous totals.
 */
export function recordedCallDifference(
  actions: readonly LiveAction[],
  street: LiveStreet,
  actor: string,
  scale: number,
) {
  if (actor === "unknown" || street === "showdown") return null;
  const history = actions.filter((a) => a.street === street);
  const latest = history.at(-1);
  const previous = history.findLast((a) => a.actor === actor);
  if (
    !latest ||
    !previous ||
    latest.actor === actor ||
    latest.actor === "unknown" ||
    latest.kind !== "raise" ||
    previous.kind !== "raise" ||
    !latest.raiseTo ||
    !previous.raiseTo ||
    !latest.amount ||
    !previous.amount
  )
    return null;
  if (
    history
      .slice(history.lastIndexOf(previous) + 1, -1)
      .some(
        (a) =>
          a.actor === "unknown" ||
          (a.kind !== "fold" && a.kind !== "check" && a.kind !== "call"),
      )
  )
    return null;
  try {
    const wager = minor(latest.amount, scale);
    const committed = minor(previous.amount, scale);
    return wager !== null && committed !== null && wager > committed
      ? actionAmountText(wager - committed, scale)
      : null;
  } catch {
    return null;
  }
}

export function wagerShortcuts(
  big: string,
  scale: number,
  recent: readonly string[],
) {
  const blind = minor(big, scale) ?? 0n;
  const standard = scale > 0 && blind === 2n * 10n ** BigInt(scale);
  const fixed = standard
    ? ["5", "10", "15", "20", "25", "40", "50", "100"]
    : [1n, 2n, 3n, 5n, 7n, 10n, 15n, 20n]
        .filter(() => blind > 0n)
        .map((f) => actionAmountText(f * blind, scale));
  const extra = [
    ...recent.slice(0, 4),
    ...(standard ? ["12", "30", "75"] : []),
  ].filter((x) => x && !fixed.includes(x));
  return { fixed, extra: [...new Set(extra)].slice(0, 6) };
}
