import type { Hand, Pot, ValidationIssue } from "./hand";
import { reduceHand, type Ledger } from "./ledger";
import { validateHand } from "./validate";

export type Settlement = {
  total: bigint | null;
  rake: bigint | null;
  fees: bigint | null;
  unallocatedAwards: Pot["awards"];
};

export function validateReplay(
  hand: Hand,
  settlement?: Settlement,
  options?: Parameters<typeof reduceHand>[1],
): Ledger & { issues: ValidationIssue[] } {
  const issues = validateHand(hand);
  const fail = (code: string, path: string, message: string) =>
    issues.push({ code, path, message, severity: "error" });
  const eventsBySequence = new Map(
    hand.events.map((event) => [event.sequence, event]),
  );
  const slots = new Map<number, Set<number>>();
  const dealt = new Map<number, number>();
  const occupied = new Set<string>();
  let sharedBeforeBranch = 0;
  for (const card of hand.cards) {
    if (card.location !== "board") continue;
    const set = slots.get(card.runout) ?? new Set<number>();
    set.add(card.slot);
    slots.set(card.runout, set);
    if (card.firstObservedAt !== null) {
      const event = eventsBySequence.get(card.firstObservedAt);
      const street =
        card.slot <= 3 ? "flop" : card.slot === 4 ? "turn" : "river";
      if (
        event?.kind !== "deal" ||
        event.runout !== card.runout ||
        event.street !== street
      )
        fail(
          "invalid_board_progression",
          "cards",
          "Board card timing disagrees with the deal event.",
        );
    }
  }
  for (const [runout, set] of slots) {
    const shared = runout === 0 ? [] : [...(slots.get(0) ?? [])];
    const available = new Set([...shared, ...set]);
    const extent = Math.max(...available);
    if (
      extent < 3 ||
      [...Array(extent > 0 && extent <= 5 ? extent : 0)].some(
        (_, i) => !available.has(i + 1),
      )
    ) {
      issues.push({
        code: "board_gap",
        path: "cards",
        message: "A board is missing earlier slots.",
        severity: hand.status === "complete" ? "error" : "warning",
      });
    }
  }
  for (const event of hand.events) {
    if (event.kind !== "deal") continue;
    const extent =
      event.street === "flop"
        ? 3
        : event.street === "turn"
          ? 4
          : event.street === "river"
            ? 5
            : 0;
    const key = event.runout + "/" + event.street;
    if (occupied.has(key) || extent === 0)
      fail(
        "invalid_board_progression",
        "events",
        "A board street was dealt more than once or outside the board streets.",
      );
    occupied.add(key);
    const previous =
      dealt.get(event.runout) ?? (event.runout === 0 ? 0 : sharedBeforeBranch);
    if (extent !== (previous === 0 ? 3 : previous + 1))
      fail(
        "invalid_board_progression",
        "events",
        "The board streets are out of order.",
      );
    const observed = slots.get(event.runout);
    const expected = extent === 3 ? [1, 2, 3] : [extent];
    if (expected.some((slot) => !observed?.has(slot))) {
      issues.push({
        code: "missing_board_cards",
        path: "cards",
        message: "The deal has no observation for every expected card slot.",
        severity: hand.status === "complete" ? "error" : "warning",
      });
    }
    const branchStarted = [...dealt.keys()].some((runout) => runout > 0);
    if (event.runout === 0 && branchStarted)
      fail(
        "invalid_board_progression",
        "events",
        "Shared streets cannot be dealt after a separate runout starts.",
      );
    dealt.set(event.runout, extent);
    if (event.runout === 0 && !branchStarted) sharedBeforeBranch = extent;
  }
  if (
    hand.smallBlind !== null &&
    hand.bigBlind !== null &&
    (hand.bigBlind <= 0n ||
      hand.smallBlind <= 0n ||
      hand.smallBlind > hand.bigBlind)
  )
    fail(
      "invalid_blinds",
      "bigBlind",
      "Expected positive stakes with the small blind at or below the big blind.",
    );

  const ledger = reduceHand(hand, options);
  issues.push(...ledger.issues);
  const final = ledger.final;
  const awards = [
    ...hand.pots.flatMap((pot) => pot.awards),
    ...(settlement?.unallocatedAwards ?? []),
  ];
  const awardsKnown =
    awards.length > 0 && awards.every((award) => award.amount !== null);
  const awarded = awards.reduce((sum, award) => sum + (award.amount ?? 0n), 0n);
  const complete = hand.status === "complete";
  if (complete && (final.remainingSeats?.length ?? 0) > 1) {
    const branches = [...dealt.keys()]
      .filter((runout) => runout > 0)
      .sort((a, b) => a - b);
    const finished =
      branches.length > 0
        ? branches.length === hand.runouts &&
          branches.every(
            (runout, index) => runout === index + 1 && dealt.get(runout) === 5,
          )
        : dealt.get(0) === 5;
    if (!finished)
      fail(
        "incomplete_board",
        "cards",
        "Each runout needs a dealt river for a complete contested hand.",
      );
  }
  if (
    complete &&
    final.pot !== null &&
    settlement?.total != null &&
    final.pot !== settlement.total
  )
    fail(
      "inconsistent_pot_total",
      "settlement.total",
      "Reported gross pot disagrees with net contributions.",
    );

  if (ledger.pots) {
    if (ledger.pots.some((pot) => pot.eligibleSeats.length === 0))
      fail(
        "invalid_eligibility",
        "pots",
        "A contribution layer has no remaining eligible seat.",
      );
    for (const observed of hand.pots) {
      const pot = ledger.pots[observed.index];
      if (!pot || (observed.gross !== null && pot.gross !== observed.gross))
        fail(
          "inconsistent_pot_total",
          "pots." + observed.index,
          "Reported pot does not match the contribution layer.",
        );
      if (
        pot &&
        observed.eligibleSeats !== null &&
        [...observed.eligibleSeats].sort((a, b) => a - b).join() !==
          pot.eligibleSeats.join()
      )
        fail(
          "invalid_eligibility",
          "pots." + observed.index,
          "Reported eligibility disagrees with the contribution layer.",
        );
      for (const award of observed.awards) {
        if (
          !pot?.eligibleSeats.includes(award.seat) ||
          (award.amount !== null && award.amount > pot.gross)
        )
          fail(
            "ineligible_award",
            "pots." + observed.index,
            "The award exceeds the pot or its recipient cannot contest it.",
          );
      }
      if (
        pot &&
        observed.awards.reduce(
          (total, award) => total + (award.amount ?? 0n),
          0n,
        ) > pot.gross
      )
        fail(
          "inconsistent_awards",
          "pots." + observed.index,
          "Known awards exceed this pot.",
        );
    }
  }
  const awardTotals = new Map<number, bigint>();
  for (const award of awards) {
    const p = final.players?.get(award.seat);
    if (
      !Number.isSafeInteger(award.runout) ||
      award.runout < 0 ||
      (award.runout > 0 &&
        (hand.runouts === null || award.runout > hand.runouts))
    )
      fail(
        "invalid_runout",
        "settlement",
        "An award names an unobserved runout.",
      );
    if (
      p?.folded ||
      p?.playing === false ||
      !hand.seats.some((seat) => seat.index === award.seat)
    )
      fail(
        "ineligible_award",
        "settlement",
        "An award references a folded, sitting-out or missing seat.",
      );
    if (award.amount !== null)
      awardTotals.set(
        award.seat,
        (awardTotals.get(award.seat) ?? 0n) + award.amount,
      );
  }
  if (ledger.pots) {
    for (const [seat, total] of awardTotals) {
      const eligible = ledger.pots
        .filter((pot) => pot.eligibleSeats.includes(seat))
        .reduce((sum, pot) => sum + pot.gross, 0n);
      if (total > eligible)
        fail(
          "ineligible_award",
          "settlement",
          "The award exceeds all amounts the seat can contest.",
        );
    }
  }
  const deductions = (key: "rake" | "fees") => {
    const reported = settlement?.[key];
    const allKnown =
      ledger.pots &&
      hand.pots.length === ledger.pots.length &&
      hand.pots.length > 0 &&
      hand.pots.every((pot) => pot[key] !== null);
    const sum = allKnown
      ? hand.pots.reduce((total, pot) => total + (pot[key] ?? 0n), 0n)
      : null;
    if (reported != null && sum !== null && reported !== sum)
      fail(
        "inconsistent_deductions",
        "settlement." + key,
        "Hand and per-pot deductions disagree.",
      );
    return reported ?? sum;
  };
  const rake = deductions("rake"),
    fees = deductions("fees");
  const deductionsKnown = rake !== null && fees !== null;
  if (
    complete &&
    final.pot !== null &&
    (awarded + (rake ?? 0n) + (fees ?? 0n) > final.pot ||
      (awardsKnown && deductionsKnown && awarded + rake + fees !== final.pot))
  )
    fail(
      "inconsistent_awards",
      "settlement",
      "Awards and deductions do not conserve the gross pot.",
    );
  let net: Ledger["net"] = null;
  if (
    complete &&
    final.players &&
    final.pot !== null &&
    awardsKnown &&
    awarded + (rake ?? 0n) + (fees ?? 0n) <= final.pot
  ) {
    // Net is exact with a fully reconciled payout. Unknown deductions remain unknown.
    if (awarded + (rake ?? 0n) + (fees ?? 0n) === final.pot) {
      net = new Map(
        [...final.players].map(([seat, p]) => [
          seat,
          (awardTotals.get(seat) ?? 0n) - p.total,
        ]),
      );
      for (const seat of hand.seats) {
        const result = net.get(seat.index);
        if (
          result !== undefined &&
          seat.startingStack !== null &&
          seat.endingStack !== null &&
          seat.startingStack + result !== seat.endingStack
        )
          fail(
            "inconsistent_ending_stack",
            "seats." + seat.index,
            "The reported ending stack disagrees with the settled ledger.",
          );
      }
    }
  }
  return {
    ...ledger,
    net: issues.some((issue) => issue.severity === "error") ? null : net,
    issues,
  };
}
