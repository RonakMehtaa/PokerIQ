import type { Unit } from "@/domain/poker/hand";
import { replayAction, type buildReplay } from "@/domain/poker/replay";

type ReplayStep = ReturnType<typeof buildReplay>["steps"][number];

export function replayAmount(unit: Unit) {
  if (unit.kind === "chips")
    return (value: bigint) => value.toLocaleString("en-US") + " chips";

  const divisor = 10n ** BigInt(unit.scale);
  const format = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: unit.currency,
    minimumFractionDigits: unit.scale,
    maximumFractionDigits: unit.scale,
  });
  return (value: bigint) => {
    const magnitude = value < 0n ? -value : value;
    const fraction = (magnitude % divisor).toString().padStart(unit.scale, "0");
    const text = format
      .formatToParts(magnitude / divisor)
      .map((part) => (part.type === "fraction" ? fraction : part.value))
      .join("");
    return value < 0n ? "−" + text : text;
  };
}

export function actionDisplay(
  { event, contribution, after }: ReplayStep,
  amount: ReturnType<typeof replayAmount>,
) {
  const name = replayAction(event);
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  if (event.kind === "return") {
    return {
      label: event.amount === null ? label : label + " " + amount(event.amount),
      detail: null,
    };
  }
  if (!("contributed" in event)) return { label, detail: null };

  const added = event.contributed ?? contribution;
  const actor = after.players?.get(event.seat);
  const allIn = event.allIn === true || actor?.allIn === true;
  // Only use a reconstructed raise-to when this action has an exact ledger
  // contribution. An incomplete prefix cannot establish the street total.
  const raiseTo =
    "raiseTo" in event
      ? (event.raiseTo ??
        (event.kind === "raise" && contribution !== null
          ? (actor?.street ?? null)
          : null))
      : null;
  if (event.kind === "raise" || (event.kind === "all_in" && raiseTo !== null)) {
    const action = allIn || event.kind === "all_in" ? "All-in raise" : "Raise";
    return {
      label: raiseTo === null ? action : action + " to " + amount(raiseTo),
      detail: added === null ? null : "Added " + amount(added),
    };
  }

  const action =
    allIn && event.kind !== "all_in" ? "All-in " + name.toLowerCase() : label;
  return {
    label: added === null ? action : action + " " + amount(added),
    detail: null,
  };
}
