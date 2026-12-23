import { derivePositions } from "./context";
import type { Card, CardObservation, Event, Hand, Street } from "./hand";
import { ledgerVersion } from "./ledger";
import { validateReplay, type Settlement } from "./replay-validation";

const boardStreet = ["flop", "flop", "flop", "turn", "river"] as const;

export type ReplayCard = {
  card: Card | null;
  state: "hidden" | "unknown" | "known";
};
export type ReplayInput = {
  hand: Hand;
  studyPrefix?: boolean;
  settlement?: Settlement;
  uncertainFrom?: number;
  reportedHeroNet?: bigint | null;
};

function visible(
  card: CardObservation | undefined,
  reveal: boolean,
): ReplayCard {
  if (!reveal) return { state: "hidden", card: null };
  return card?.card && card.visibility === "known"
    ? { state: "known", card: card.card }
    : { state: "unknown", card: null };
}

/** Read-only historical checkpoints. Future mathematical tools can consume the
 * exact ledger snapshot and the recorded-perspective projection at a decision. */
export function buildReplay({
  hand,
  settlement,
  uncertainFrom,
  reportedHeroNet,
}: ReplayInput) {
  const manualGap =
    hand.status !== "complete" && hand.provenance.origin === "manual";
  const ledger = validateReplay(hand, settlement, {
    uncertainFrom: uncertainFrom ?? (manualGap ? 0 : undefined),
  });
  const positions = derivePositions(hand);
  const end = hand.events.length + 1;
  const jumps: Partial<Record<Street, number>> = {
    preflop: 0,
    settlement: end,
  };
  const hands = new Map<number, CardObservation[]>();
  const boards = new Map<number, CardObservation[]>();
  for (const card of hand.cards) {
    const key = card.location === "hole" ? card.seat : card.runout;
    const target = card.location === "hole" ? hands : boards;
    const cards = target.get(key) ?? [];
    cards.push(card);
    target.set(key, cards);
  }
  const steps = ledger.actions.map((context, index) => {
    jumps[context.event.street] ??= index + 1;
    return { index: index + 1, ...context };
  });
  const runouts = [
    ...new Set([
      0,
      ...boards.keys(),
      ...hand.events.flatMap((e) => (e.kind === "deal" ? [e.runout] : [])),
    ]),
  ].sort((a, b) => a - b);
  const pots = hand.pots.length
    ? hand.pots
    : (ledger.pots ?? []).map((pot, index) => ({
        index,
        ...pot,
        evidence: { kind: "derived" as const, version: ledgerVersion },
        rake: null,
        fees: null,
        awards: [],
      }));
  const net =
    hand.heroSeat == null ? null : (ledger.net?.get(hand.heroSeat) ?? null);
  function at(index: number, full = false) {
    const step = Math.min(end, Math.max(0, Math.trunc(index) || 0));
    const finished = step === end;
    const action = steps[step - 1];
    const event = action?.event;
    const snapshot = finished
      ? ledger.final
      : (action?.after ?? ledger.initial);
    const street =
      finished && (pots.length > 0 || settlement?.unallocatedAwards.length)
        ? "settlement"
        : (event?.street ?? snapshot.street);
    const sequence = finished ? Infinity : (event?.sequence ?? -Infinity);
    const folds = new Set<number>();
    const allIns = new Set<number>();
    const mucks = new Set<number>();
    const deals = new Set<string>();
    for (const { event: e } of steps.slice(0, step)) {
      if (e.kind === "deal") deals.add(e.runout + "/" + e.street);
      if ("seat" in e) {
        if (e.kind === "fold") folds.add(e.seat);
        if (e.kind === "muck") mucks.add(e.seat);
        if (e.kind === "all_in" || ("allIn" in e && e.allIn))
          allIns.add(e.seat);
      }
    }
    return {
      step,
      finished,
      street,
      event: event ?? null,
      snapshot,
      pot:
        step === 0 && (manualGap || uncertainFrom === 0) ? null : snapshot.pot,
      acting: finished ? null : snapshot.nextActor,
      boards: runouts.map((runout) => ({
        runout,
        cards: boardStreet.map((phase, i) => {
          const own = boards.get(runout)?.find((card) => card.slot === i + 1);
          const shared =
            runout === 0 || deals.has(runout + "/" + phase)
              ? undefined
              : boards.get(0)?.find((card) => card.slot === i + 1);
          const card = own ?? shared;
          const knownAt = card?.firstObservedAt;
          const reveal =
            knownAt != null
              ? knownAt <= sequence
              : deals.has(runout + "/" + phase) ||
                ("runout" in (card ?? {}) && deals.has("0/" + phase)) ||
                (finished && card !== undefined);
          return visible(card, reveal || (full && card !== undefined));
        }),
      })),
      seats: hand.seats.map((seat) => {
        const p = snapshot.players?.get(seat.index);
        const awards = finished
          ? [
              ...pots.flatMap((pot) => pot.awards),
              ...(settlement?.unallocatedAwards ?? []),
            ].filter((award) => award.seat === seat.index)
          : [];
        const stack = step === 0 ? seat.startingStack : (p?.remaining ?? null);
        const remaining =
          finished && ledger.net?.has(seat.index) && seat.startingStack !== null
            ? seat.startingStack + ledger.net.get(seat.index)!
            : finished
              ? seat.endingStack
              : stack;
        return {
          ...seat,
          position: positions?.get(seat.index) ?? seat.position,
          remaining,
          streetContribution:
            step === 0 && (manualGap || uncertainFrom === 0)
              ? null
              : (p?.street ?? null),
          contribution:
            step === 0 && (manualGap || uncertainFrom === 0)
              ? null
              : (p?.total ?? null),
          folded: p?.folded === true || folds.has(seat.index),
          allIn: p?.allIn === true || allIns.has(seat.index),
          mucked: mucks.has(seat.index),
          awards,
          cards: [1, 2].map((slot) => {
            const card = hands
              .get(seat.index)
              ?.find((card) => card.slot === slot);
            return visible(
              card,
              full ||
                seat.index === hand.heroSeat ||
                (card?.firstObservedAt != null &&
                  card.firstObservedAt <= sequence),
            );
          }),
        };
      }),
      settled: finished
        ? {
            pots,
            unallocatedAwards: settlement?.unallocatedAwards ?? [],
            net,
            reported: reportedHeroNet ?? null,
            reconciled: ledger.net !== null,
            rake: settlement?.rake ?? null,
            fees: settlement?.fees ?? null,
          }
        : null,
      lastReturn: event?.kind === "return" ? event.amount : null,
    };
  }
  return { end, jumps, steps, at, issues: ledger.issues };
}

export type ReplayState = ReturnType<ReturnType<typeof buildReplay>["at"]>;

export function replayAction(event: Event) {
  if (event.kind === "post") return event.forcedBet.replaceAll("_", " ");
  if (event.kind === "deal") return "Deal " + event.street;
  if (event.kind === "return") return "Uncalled wager returned";
  if (event.kind === "all_in") return "All-in";
  return event.kind;
}
