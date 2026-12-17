import {
  advancedKeys,
  streetNames,
  type AdvancedMetric,
} from "./advanced-model";
import type { Coverage, RevisionInput } from "./model";
import { classify, validatedStatistics, type Decision } from "./evidence";
import {
  handDimensions,
  relativePosition,
  roundClosed,
} from "./advanced-context";
import type { Hand, Street } from "../hand";
import type { Ledger } from "../ledger";

type Context = ReturnType<typeof handDimensions>;
export type AdvancedEvidence = {
  metric: AdvancedMetric | "advanced_context";
  seat: number;
  player: string;
  coverage: Coverage;
  position: Hand["seats"][number]["position"];
  opportunities: bigint;
  numerator: bigint;
  denominator: bigint;
  qualified: boolean;
  reason: string | null;
  sequences: number[];
  opportunityKey: string;
  context?:
    Context | { street: Street; relative: string; stealPosition?: string };
};
type Observe = (
  metric: AdvancedMetric,
  success: boolean,
  decision?: Decision,
  options?: {
    denominator?: bigint;
    stealPosition?: string;
    sequences?: number[];
  },
) => void;
type Exclude = (metric: AdvancedMetric, reason: string) => void;
const exceptions = new Set(["posted_blind", "straddle", "dead_blind", "other"]);
const facing = (decision: Decision) =>
  decision.toCall !== null && decision.toCall > 0n;
const raised = (decision: Decision) => decision.increase;
const full = (decision: Decision) =>
  decision.increase && decision.fullRaise === true;
const owed = (decision: Decision) => {
  const p = decision.before.players?.get(decision.seat);
  const bet = decision.before.currentBet;
  return p && bet !== null ? bet - p.street : null;
};
function fullCall(d: Decision) {
  const price = owed(d);
  return (
    d.kind === "call" &&
    price !== null &&
    price > 0n &&
    d.contribution !== null &&
    d.contribution >= price
  );
}
function priorResponse(d: Decision, price: bigint | null) {
  return price !== null && d.before.currentBet === price && facing(d);
}
const order = (a: Decision, b: Decision) => a.event.sequence - b.event.sequence;

function preflop(
  hand: Hand,
  replay: Ledger,
  pre: Decision[],
  position: Map<number, NonNullable<AdvancedEvidence["position"]>>,
  seat: number,
  observe: Observe,
  exclude: Exclude,
) {
  const paid = new Set<number>(),
    limpers = new Set<number>(),
    limpResponded = new Set<number>(),
    firstIn = new Set<number>(),
    firstLimp = new Set<number>(),
    cold = new Set<number>(),
    squeeze = new Set<number>();
  let unopened = true;
  let initialPrice: bigint | null = null,
    fullPrice: bigint | null = null,
    fourth: bigint | null = null;
  let initialOpener: number | null = null,
    caller = false,
    raisedBefore = false;
  let steal: {
    seat: number;
    price: bigint;
    position: string;
    sequence: number;
  } | null = null;
  let stealFailed = false;
  let sawFour = false,
    answeredFour = false,
    answeredSteal = false;

  for (const d of pre) {
    const own = d.seat === seat;
    const role = position.get(d.seat);
    if (own && unopened && !firstLimp.has(seat) && facing(d)) {
      observe("open_limp", fullCall(d), d);
      firstLimp.add(seat);
    }
    if (unopened && d.canRaise === true && !firstIn.has(d.seat)) {
      firstIn.add(d.seat);
      if (own) observe("rfi", raised(d), d);
      const late =
        role === "CO" || role === "BTN" || role === "SB" || role === "BTN_SB";
      if (late) {
        if (own)
          observe("steal_attempt", raised(d), d, { stealPosition: role });
        if (raised(d) && d.after.currentBet !== null)
          steal = {
            seat: d.seat,
            price: d.after.currentBet,
            position: role,
            sequence: d.event.sequence,
          };
      }
    }
    if (
      own &&
      limpers.has(seat) &&
      raisedBefore &&
      facing(d) &&
      !limpResponded.has(seat)
    ) {
      limpResponded.add(seat);
      observe("limp_fold", d.kind === "fold", d);
      observe("limp_call", d.kind === "call", d);
      observe("limp_raise", raised(d), d);
    }
    if (
      own &&
      !paid.has(seat) &&
      !cold.has(seat) &&
      priorResponse(d, fullPrice)
    ) {
      cold.add(seat);
      observe("cold_call", d.kind === "call", d);
    }
    if (
      own &&
      caller &&
      d.level === 2 &&
      !paid.has(seat) &&
      d.canRaise === true &&
      !squeeze.has(seat) &&
      priorResponse(d, initialPrice)
    ) {
      squeeze.add(seat);
      observe("squeeze", full(d), d);
    }
    if (own && fourth !== null && !answeredFour && priorResponse(d, fourth)) {
      answeredFour = true;
      observe("fold_to_four_bet", d.kind === "fold", d);
    }
    if (steal && d.event.sequence > steal.sequence) {
      if (d.kind === "call" || raised(d)) stealFailed = true;
      if (
        own &&
        !answeredSteal &&
        priorResponse(d, steal.price) &&
        (role === "SB" || role === "BB" || role === "BTN_SB")
      ) {
        answeredSteal = true;
        const blind = role === "BB" ? "bb" : "sb";
        observe(`${blind}_fold_steal`, d.kind === "fold", d, {
          stealPosition: steal.position,
        });
        observe(`${blind}_call_steal`, d.kind === "call", d, {
          stealPosition: steal.position,
        });
        if (d.canRaise === true)
          observe(`${blind}_raise_steal`, raised(d), d, {
            stealPosition: steal.position,
          });
        else exclude(`${blind}_raise_steal`, "no_legal_raise_opportunity");
      }
    }
    if (d.kind === "call" && !raisedBefore && fullCall(d)) limpers.add(d.seat);
    if (
      d.kind === "call" &&
      d.seat !== initialOpener &&
      priorResponse(d, initialPrice)
    )
      caller = true;
    if (raised(d)) {
      raisedBefore = true;
      if (full(d)) {
        fullPrice = d.after.currentBet;
        if (d.level === 1) {
          initialPrice = fullPrice;
          initialOpener = d.seat;
        }
        if (d.level === 3) {
          fourth = fullPrice;
          sawFour = true;
        }
      }
    }
    if (d.contribution !== null && d.contribution > 0n) {
      paid.add(d.seat);
      unopened = false;
    }
  }
  if (steal?.seat === seat) {
    const closed = roundClosed(replay, "preflop", hand.status === "complete");
    const terminal =
      closed &&
      replay.actions.some(
        (a) =>
          a.event.sequence >= steal!.sequence &&
          a.after.remainingSeats?.length === 1,
      );
    const attempt = pre.find((d) => d.event.sequence === steal!.sequence);
    if (stealFailed || terminal)
      observe("steal_success", !stealFailed && terminal, attempt, {
        stealPosition: steal.position,
      });
    else exclude("steal_success", "preflop_indeterminate");
  }
  if (!sawFour) exclude("fold_to_four_bet", "no_four_bet");
  if (!position.has(seat)) exclude("steal_attempt", "position_unknown");
}

function postflop(
  hand: Hand,
  replay: Ledger,
  all: Decision[],
  seat: number,
  observe: Observe,
) {
  const complete = hand.status === "complete";
  const preClosed = roundClosed(replay, "preflop", complete);
  const preAggressor = preClosed ? replay.lastPreflopAggressor : null;
  const flop = all.filter((d) => d.event.street === "flop");
  const firstOpen = (ds: Decision[]) => ds.find(raised);
  const openingDecision = (ds: Decision[], actor: number | null) =>
    ds.find(
      (d) =>
        d.seat === actor && d.before.currentBet === 0n && d.canRaise === true,
    );
  let initiative = preAggressor;
  let cbetLine = preAggressor;
  let barrelActor: number | null = null;
  let checkedAnchor: number | null = null;
  const openingFlop = openingDecision(flop, preAggressor);
  const delayed =
    preAggressor !== null &&
    openingFlop?.kind === "check" &&
    !firstOpen(flop) &&
    roundClosed(replay, "flop", complete);

  for (const street of streetNames) {
    const ds = all.filter((d) => d.event.street === street);
    const open = firstOpen(ds);
    const closing = ds.findLast(raised);
    const canCbet = openingDecision(ds, cbetLine);
    const delayedDecision =
      street === "turn" && delayed
        ? openingDecision(ds, preAggressor)
        : undefined;
    const normal = canCbet?.increase === true ? canCbet : undefined;
    const delayedBet =
      delayedDecision?.increase === true ? delayedDecision : undefined;
    const cbet = (normal ?? delayedBet) === open ? open : undefined;
    if (canCbet?.seat === seat)
      observe(`cbet_${street}`, raised(canCbet), canCbet);
    if (delayedDecision?.seat === seat)
      observe("delayed_cbet_turn", raised(delayedDecision), delayedDecision);
    const actorDs = ds.filter((d) => d.seat === seat);
    const afterCheck = new Set<number>();
    const checkRaises: Decision[] = [];
    for (const d of ds) {
      if (d.kind === "check") afterCheck.add(d.seat);
      else if (
        facing(d) &&
        d.canRaise === true &&
        afterCheck.delete(d.seat) &&
        raised(d)
      )
        checkRaises.push(d);
    }
    const donk = actorDs.find(
      (d) =>
        d.before.currentBet === 0n &&
        d.canRaise === true &&
        initiative !== null &&
        initiative !== seat &&
        d.before.activeSeats?.includes(initiative) &&
        !ds.some((other) => other.seat === initiative && order(other, d) < 0),
    );
    if (donk) observe(`donk_${street}`, raised(donk), donk);
    if (street !== "flop") {
      const probe = actorDs.find(
        (d) =>
          d.before.currentBet === 0n &&
          d.canRaise === true &&
          checkedAnchor !== null &&
          checkedAnchor !== seat &&
          d.before.activeSeats?.includes(checkedAnchor) &&
          !ds.some(
            (other) => other.seat === checkedAnchor && order(other, d) < 0,
          ),
      );
      if (probe)
        observe(
          street === "turn" ? "probe_turn" : "probe_river",
          raised(probe),
          probe,
        );
      const barrel = openingDecision(ds, barrelActor);
      if (barrel?.seat === seat)
        observe(
          street === "turn" ? "double_barrel" : "triple_barrel",
          raised(barrel),
          barrel,
        );
    }
    const checked = actorDs.find((d) => d.kind === "check");
    const checkRaise =
      checked &&
      actorDs.find(
        (d) => order(d, checked) > 0 && facing(d) && d.canRaise === true,
      );
    if (checkRaise)
      observe(`check_raise_${street}`, raised(checkRaise), checkRaise);
    const firstFacing = actorDs.find(facing);
    if (firstFacing) {
      observe(`fold_bet_${street}`, firstFacing.kind === "fold", firstFacing);
      observe(`call_bet_${street}`, firstFacing.kind === "call", firstFacing);
      if (firstFacing.canRaise === true)
        observe(`raise_bet_${street}`, raised(firstFacing), firstFacing);
    }
    const direct = (bet: Decision) =>
      actorDs.find(
        (d) =>
          order(d, bet) > 0 &&
          priorResponse(d, bet.after.currentBet) &&
          !ds.some(
            (other) =>
              order(other, bet) > 0 && order(other, d) < 0 && raised(other),
          ),
      );
    const vs = cbet && direct(cbet);
    if (vs) {
      observe(`fold_cbet_${street}`, vs.kind === "fold", vs);
      observe("call_cbet", vs.kind === "call", vs);
      if (vs.canRaise === true) observe("raise_cbet", raised(vs), vs);
    }
    const vsCheckRaise = checkRaises
      .map(direct)
      .filter((d): d is Decision => d !== undefined)
      .sort(order)[0];
    if (vsCheckRaise)
      observe("fold_check_raise", vsCheckRaise.kind === "fold", vsCheckRaise);
    for (const d of actorDs) {
      if (d.kind === "check") continue;
      observe("position_af", raised(d), d, {
        denominator: d.kind === "call" ? 1n : 0n,
      });
      observe("position_afq", raised(d), d);
    }

    const closed = roundClosed(replay, street, complete);
    const oldInitiative = initiative;
    checkedAnchor =
      closed &&
      !open &&
      oldInitiative !== null &&
      openingDecision(ds, oldInitiative)?.kind === "check"
        ? oldInitiative
        : null;
    initiative = closed ? (closing?.seat ?? null) : null;
    cbetLine = closed && cbet && initiative === cbet.seat ? initiative : null;
    barrelActor =
      closed &&
      open &&
      initiative === open.seat &&
      (street === "flop" || barrelActor === open.seat)
        ? initiative
        : null;
  }
}

function showdown(
  input: RevisionInput,
  replay: Ledger,
  seat: number,
  observe: Observe,
  exclude: Exclude,
) {
  const { hand } = input;
  const complete = hand.status === "complete" && replay.final.players !== null;
  const firstFold = replay.actions.find(
    (a) =>
      a.before.players !== null &&
      a.after.players !== null &&
      a.event.kind === "fold" &&
      a.event.seat === seat,
  );
  function saw(street: "flop" | "turn" | "river") {
    const deal = replay.actions.find(
      (a) =>
        a.event.kind === "deal" &&
        a.before.street === street &&
        a.before.remainingSeats !== null,
    );
    if (deal)
      return {
        seen: deal.before.remainingSeats!.includes(seat),
        sequence: deal.event.sequence,
      };
    const order: readonly Street[] = ["preflop", ...streetNames];
    const foldedBefore =
      firstFold &&
      order.indexOf(firstFold.event.street) < order.indexOf(street);
    return {
      seen: complete || foldedBefore ? false : null,
      sequence: foldedBefore ? firstFold.event.sequence : undefined,
    };
  }
  const flop = saw("flop");
  for (const street of streetNames) {
    const { seen, sequence } = saw(street);
    if (seen !== null)
      observe(`saw_${street}`, seen, undefined, {
        sequences: sequence === undefined ? [] : [sequence],
      });
    else exclude(`saw_${street}`, "street_unknown");
  }
  const final = replay.final.remainingSeats;
  const declared = replay.actions.find(
    (a) =>
      (a.event.kind === "show" || a.event.kind === "muck") &&
      a.event.seat === seat &&
      a.before.remainingSeats?.includes(seat) &&
      a.after.players !== null,
  );
  const contested = declared
    ? true
    : firstFold
      ? false
      : complete && final
        ? final.length > 1 && final.includes(seat)
        : null;
  const awards = [
    ...hand.pots.flatMap((p) => p.awards),
    ...(input.settlement?.unallocatedAwards ?? []),
  ];
  const positive = awards.some(
    (a) => a.seat === seat && a.amount !== null && a.amount > 0n,
  );
  const won = positive ? true : replay.net?.has(seat) ? false : null;
  const showdownSequence = (
    declared ??
    firstFold ??
    (complete ? replay.actions.at(-1) : undefined)
  )?.event.sequence;
  const showdownAnchor = {
    sequences: showdownSequence === undefined ? [] : [showdownSequence],
  };
  const flopAnchor = {
    sequences: flop.sequence === undefined ? [] : [flop.sequence],
  };
  if (contested !== null)
    observe("showdowns", contested, undefined, showdownAnchor);
  else exclude("showdowns", "showdown_unknown");
  if (flop.seen && contested !== null)
    observe("wtsd", contested, undefined, {
      sequences: [
        ...new Set([...flopAnchor.sequences, ...showdownAnchor.sequences]),
      ],
    });
  else
    exclude(
      "wtsd",
      flop.seen === false ? "did_not_see_flop" : "showdown_unknown",
    );
  if (contested === true && won !== null)
    observe("wsd", won, undefined, showdownAnchor);
  else
    exclude(
      "wsd",
      contested === false ? "did_not_showdown" : "settlement_unknown",
    );
  if (flop.seen && won !== null) observe("wwsf", won, undefined, flopAnchor);
  else
    exclude(
      "wwsf",
      flop.seen === false ? "did_not_see_flop" : "settlement_unknown",
    );
  if (contested !== null && won !== null) {
    observe("won_showdown", contested && won, undefined, showdownAnchor);
    observe("won_no_showdown", !contested && won, undefined, showdownAnchor);
  }
}

export function extractAdvancedEvidence(
  input: RevisionInput,
): AdvancedEvidence[] {
  const { hand, position, replay, structurallyInvalid } =
    validatedStatistics(input);
  const all = classify(replay.actions).decisions.filter(
    (d) => d.before.remainingSeats !== null,
  );
  const pre = all.filter((d) => d.event.street === "preflop");
  const pos = new Map(position ?? []);
  const unusual = hand.events.some(
    (e) => e.kind === "post" && exceptions.has(e.forcedBet),
  );
  const ids = new Map<string, number>();
  for (const s of hand.seats)
    if (s.playerId) ids.set(s.playerId, (ids.get(s.playerId) ?? 0) + 1);
  const emitted = new Set<string>();

  return hand.seats.flatMap((s) => {
    const player = s.playerId;
    if (!player || emitted.has(player)) return [];
    emitted.add(player);
    const coverage = structurallyInvalid ? "invalid" : input.coverage;
    const base = {
      player,
      seat: s.index,
      coverage,
      position: pos.get(s.index) ?? s.position,
    } as const;
    const hard = structurallyInvalid
      ? "invalid_evidence"
      : ids.get(player)! > 1
        ? "ambiguous_identity"
        : s.dealtIn === false
          ? "not_dealt_in"
          : s.dealtIn === null
            ? "participation_unknown"
            : null;
    const rows = new Map<string, AdvancedEvidence>();
    const reasons = new Map<AdvancedMetric, string>();
    const zero = {
      qualified: false,
      opportunities: 0n,
      numerator: 0n,
      denominator: 0n,
      sequences: [],
    };
    const observe: Observe = (metric, success, d, options) => {
      const street = d?.event.street;
      const relative =
        d && street && street !== "preflop"
          ? relativePosition(hand.buttonSeat, d.before, s.index)
          : "unknown";
      const opportunityKey = street ? `${street}:${relative}` : "player-hand";
      const key = metric + "/" + opportunityKey;
      const current = rows.get(key);
      const numerator = success ? 1n : 0n;
      const denominator = options?.denominator ?? 1n;
      if (current) {
        current.numerator += numerator;
        current.denominator += denominator;
        current.opportunities += 1n;
        if (d) current.sequences.push(d.event.sequence);
      } else
        rows.set(key, {
          ...base,
          metric,
          opportunityKey,
          qualified: true,
          reason: null,
          numerator,
          denominator,
          opportunities: 1n,
          sequences: options?.sequences ?? (d ? [d.event.sequence] : []),
          ...(street
            ? {
                context: {
                  street,
                  relative,
                  ...(options?.stealPosition
                    ? { stealPosition: options.stealPosition }
                    : {}),
                },
              }
            : {}),
        });
    };
    const exclude: Exclude = (metric, reason) => {
      reasons.set(metric, reason);
    };
    if (!hard && !unusual) {
      preflop(hand, replay, pre, pos, s.index, observe, exclude);
      postflop(hand, replay, all, s.index, observe);
      showdown(input, replay, s.index, observe, exclude);
    }
    const counted = new Set([...rows.values()].map((r) => r.metric));
    const missing = advancedKeys
      .filter((m) => !counted.has(m))
      .map((metric) => ({
        ...base,
        ...zero,
        metric,
        opportunityKey: "player-hand",
        reason:
          hard ??
          (unusual
            ? "unsupported_forced_bet"
            : (reasons.get(metric) ??
              (replay.final.players === null
                ? "action_prefix_unknown"
                : "no_qualifying_opportunity"))),
      }));
    const context: AdvancedEvidence = {
      ...base,
      ...zero,
      metric: "advanced_context",
      opportunityKey: "player-hand",
      reason: null,
      context: handDimensions(
        hand,
        replay,
        pre,
        s.index,
        unusual,
        structurallyInvalid,
      ),
    };
    return [context, ...rows.values(), ...missing];
  });
}
