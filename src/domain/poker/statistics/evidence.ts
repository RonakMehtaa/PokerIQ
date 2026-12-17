import type { ActionContext } from "../ledger";
import { derivePositions } from "../context";
import { validateReplay } from "../replay-validation";
import { validateHand } from "../validate";
import {
  type Evidence,
  type Metric,
  type RevisionInput,
  metricKeys,
  preflopMetrics,
  postflopStreets,
  financeMetrics,
} from "./model";

const voluntary = new Set(["fold", "check", "call", "bet", "raise", "all_in"]);
const forcedExceptions = new Set([
  "posted_blind",
  "straddle",
  "dead_blind",
  "other",
]);
export type Decision = ActionContext & {
  seat: number;
  kind: "call" | "aggressive" | "check" | "fold";
  increase: boolean;
  level: number;
  thirdPrice: bigint | null;
};
type Contribution = Pick<
  Evidence,
  | "qualified"
  | "opportunities"
  | "numerator"
  | "denominator"
  | "reason"
  | "sequences"
>;
const excluded = (reason: string): Contribution => ({
  qualified: false,
  opportunities: 0n,
  numerator: 0n,
  denominator: 0n,
  reason,
  sequences: [],
});
function counted(
  numerator: bigint,
  denominator = 1n,
  opportunities = 1n,
  sequences: number[] = [],
): Contribution {
  return {
    qualified: true,
    numerator,
    denominator,
    opportunities,
    reason: null,
    sequences,
  };
}
const sum = (values: bigint[]) => values.reduce((a, b) => a + b, 0n);

export function classify(actions: ActionContext[]) {
  let level = 1;
  let opener: number | null = null;
  let thirdPrice: bigint | null = null;
  let tookThird = false;
  const decisions: Decision[] = [];
  for (const action of actions) {
    const { event, before, after, contribution } = action;
    if (
      !("seat" in event) ||
      !voluntary.has(event.kind) ||
      before.players === null ||
      after.players === null
    )
      continue;
    const increase =
      before.currentBet !== null &&
      after.currentBet !== null &&
      after.currentBet > before.currentBet;
    const kind =
      event.kind === "fold" || event.kind === "check"
        ? event.kind
        : increase
          ? "aggressive"
          : contribution !== null && contribution > 0n
            ? "call"
            : null;
    if (kind === null) continue;
    const preflop = event.street === "preflop";
    decisions.push({
      ...action,
      seat: event.seat,
      kind,
      increase,
      level,
      thirdPrice,
    });
    if (preflop && increase && action.fullRaise === true) {
      level++;
      if (level === 2) opener = event.seat;
      if (level === 3) {
        thirdPrice = after.currentBet;
        tookThird = true;
      }
    }
  }
  return { decisions, opener, tookThird };
}

export function validatedStatistics(input: RevisionInput) {
  const { hand } = input;
  const position = derivePositions(hand);
  const validation = validateHand(hand);
  // A manually reconstructed partial hand can prove explicitly entered chip
  // movement, but it cannot establish that the sequence starts at the blinds.
  const trustedFrom =
    input.uncertainFrom ??
    (hand.status !== "complete" && hand.provenance.origin === "manual"
      ? 0
      : undefined);
  const replay = validateReplay(hand, input.settlement, {
    uncertainFrom: trustedFrom,
  });
  const structurallyInvalid =
    input.coverage === "invalid" ||
    validation.some((i) => i.severity === "error") ||
    (hand.status === "complete" &&
      replay.issues.some((i) => i.severity === "error"));
  return { hand, position, replay, structurallyInvalid };
}

export function extractEvidence(input: RevisionInput): Evidence[] {
  const { hand, position, replay, structurallyInvalid } =
    validatedStatistics(input);
  const coverage = structurallyInvalid ? "invalid" : input.coverage;
  const { decisions, opener, tookThird } = classify(replay.actions);
  const closedPreflop =
    (hand.status === "complete" && replay.final.players !== null) ||
    replay.actions.some(
      (a) => a.before.street !== "preflop" && a.before.players !== null,
    );
  const unusual = hand.events.some(
    (e) => e.kind === "post" && forcedExceptions.has(e.forcedBet),
  );
  const identified = new Map<string, number>();
  for (const seat of hand.seats)
    if (seat.playerId)
      identified.set(seat.playerId, (identified.get(seat.playerId) ?? 0) + 1);
  const emitted = new Set<string>();

  return hand.seats.flatMap((seat) => {
    const player = seat.playerId;
    if (!player || emitted.has(player)) return [];
    emitted.add(player);
    const base = {
      player,
      seat: seat.index,
      coverage,
      position: position?.get(seat.index) ?? seat.position,
    };
    const out = (metric: Metric, value: Contribution): Evidence => ({
      ...base,
      metric,
      ...value,
    });
    const hardReason = structurallyInvalid
      ? "invalid_evidence"
      : identified.get(player)! > 1
        ? "ambiguous_identity"
        : seat.dealtIn === false
          ? "not_dealt_in"
          : seat.dealtIn === null
            ? "participation_unknown"
            : null;
    const results = new Map<Metric, Contribution>();
    const own = decisions.filter((d) => d.seat === seat.index);
    const pre = own.filter((d) => d.event.street === "preflop");
    const ended =
      closedPreflop ||
      pre.some(
        (d) =>
          d.kind === "fold" || d.after.players?.get(seat.index)?.allIn === true,
      );
    results.set("hands", counted(1n));
    const observedPaid = hand.events.find(
      (e) =>
        e.street === "preflop" &&
        "seat" in e &&
        e.seat === seat.index &&
        voluntary.has(e.kind) &&
        "contributed" in e &&
        e.contributed !== null &&
        e.contributed > 0n,
    );
    const paid =
      pre.find((d) => d.contribution !== null && d.contribution > 0n)?.event ??
      observedPaid;
    results.set(
      "vpip",
      paid
        ? counted(1n, 1n, 1n, [paid.sequence])
        : pre.length && ended
          ? counted(
              0n,
              1n,
              1n,
              pre.map((d) => d.event.sequence),
            )
          : excluded(ended ? "no_voluntary_decision" : "preflop_indeterminate"),
    );
    function raiseMetric(
      windows: Decision[],
      success: (d: Decision) => boolean,
    ): Contribution {
      if (unusual) return excluded("unsupported_forced_bet");
      const realized = windows.find(success);
      if (realized) return counted(1n, 1n, 1n, [realized.event.sequence]);
      if (!ended) return excluded("preflop_indeterminate");
      return windows.length
        ? counted(
            0n,
            1n,
            1n,
            windows.map((d) => d.event.sequence),
          )
        : excluded("no_legal_raise_opportunity");
    }
    const legal = pre.filter((d) => d.canRaise === true);
    results.set(
      "pfr",
      raiseMetric(legal, (d) => d.increase),
    );
    results.set(
      "three_bet",
      raiseMetric(
        legal.filter((d) => d.level === 2),
        (d) => d.fullRaise === true,
      ),
    );
    const fourth = legal.filter((d) => d.level === 3);
    for (const [metric, cohort] of [
      ["four_bet", opener === seat.index],
      ["cold_four_bet", opener !== null && opener !== seat.index],
    ] as const) {
      results.set(
        metric,
        cohort
          ? raiseMetric(fourth, (d) => d.fullRaise === true)
          : excluded(
              unusual
                ? "unsupported_forced_bet"
                : !closedPreflop && opener === null
                  ? "preflop_indeterminate"
                  : "outside_opener_cohort",
            ),
      );
    }
    const facing = pre.find(
      (d) =>
        d.level === 3 &&
        d.thirdPrice !== null &&
        d.before.currentBet === d.thirdPrice &&
        d.toCall !== null &&
        d.toCall > 0n,
    );
    const fold = unusual
      ? excluded("unsupported_forced_bet")
      : facing
        ? counted(facing.kind === "fold" ? 1n : 0n, 1n, 1n, [
            facing.event.sequence,
          ])
        : excluded(
            !ended
              ? "preflop_indeterminate"
              : tookThird
                ? "did_not_face_three_bet"
                : "no_three_bet",
          );
    results.set("fold_to_three_bet", fold);
    results.set(
      "fold_to_three_bet_opener",
      opener === seat.index ? fold : excluded("outside_opener_cohort"),
    );
    results.set(
      "fold_to_three_bet_other",
      opener !== null && opener !== seat.index
        ? fold
        : excluded("outside_opener_cohort"),
    );

    for (const scope of ["combined", ...postflopStreets] as const) {
      const observed = own.filter(
        (a) =>
          (scope === "combined"
            ? postflopStreets.some((s) => s === a.event.street)
            : a.event.street === scope) && a.kind !== "check",
      );
      const n = BigInt(observed.filter((a) => a.kind === "aggressive").length);
      const calls = BigInt(observed.filter((a) => a.kind === "call").length);
      const total = BigInt(observed.length),
        sequences = observed.map((a) => a.event.sequence);
      const suffix = scope === "combined" ? "" : (`_${scope}` as const);
      const missing = excluded(
        replay.final.players === null
          ? "postflop_indeterminate"
          : "no_postflop_action",
      );
      results.set(
        `af${suffix}`,
        total ? counted(n, calls, total, sequences) : missing,
      );
      results.set(
        `afq${suffix}`,
        total ? counted(n, total, total, sequences) : missing,
      );
    }

    const net = replay.net?.get(seat.index);
    const actions = replay.actions.filter(
      (a) => "seat" in a.event && a.event.seat === seat.index,
    );
    const awards = [
      ...hand.pots.flatMap((p) => p.awards),
      ...(input.settlement?.unallocatedAwards ?? []),
    ];
    if (net !== undefined) {
      results.set("net", counted(net));
      results.set("average_net", counted(net));
      results.set(
        "awards",
        counted(
          sum(
            awards.filter((a) => a.seat === seat.index).map((a) => a.amount!),
          ),
        ),
      );
      results.set(
        "contributions",
        counted(
          sum(
            actions.flatMap((a) =>
              a.contribution === null ? [] : [a.contribution],
            ),
          ),
        ),
      );
      results.set(
        "returns",
        counted(
          sum(
            actions.flatMap((a) =>
              a.event.kind === "return" && a.event.amount !== null
                ? [a.event.amount]
                : [],
            ),
          ),
        ),
      );
      results.set("wins", counted(net > 0n ? 1n : 0n));
      results.set("losses", counted(net < 0n ? 1n : 0n));
      results.set("break_even", counted(net === 0n ? 1n : 0n));
      results.set(
        "bb100",
        hand.unit.kind === "chips"
          ? excluded("tournament_chip_unit")
          : hand.bigBlind && hand.bigBlind > 0n
            ? counted(net)
            : excluded("big_blind_unknown"),
      );
    }
    for (const key of financeMetrics)
      if (!results.has(key))
        results.set(key, excluded("unreconciled_settlement"));
    results.set(
      "reported_net",
      hand.heroSeat === seat.index &&
        input.reportedHeroNet != null &&
        hand.provenance.origin === "manual"
        ? counted(input.reportedHeroNet)
        : excluded("no_reported_result"),
    );
    // A quick log with explicit hero binding can retain its reported result
    // even when it did not assert who participated in the actual deal.
    return metricKeys.map((key) =>
      out(
        key,
        hardReason &&
          !(key === "reported_net" && hardReason === "participation_unknown")
          ? excluded(hardReason)
          : (results.get(key) ?? excluded("insufficient_evidence")),
      ),
    );
  });
}

export { preflopMetrics };
