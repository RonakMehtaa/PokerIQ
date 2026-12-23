import type { Event, Hand, Street, ValidationIssue } from "./hand";

export const ledgerVersion = "nlhe-1";
export const bettingStreets = ["preflop", "flop", "turn", "river"] as const;
const streets: readonly Street[] = [
  ...bettingStreets,
  "showdown",
  "settlement",
];

type PlayerState = {
  remaining: bigint | null;
  street: bigint;
  total: bigint;
  playing: boolean | null;
  folded: boolean;
  allIn: boolean;
  actedAt: bigint | null;
};
export type LedgerSnapshot = {
  street: Street;
  pot: bigint | null;
  currentBet: bigint | null;
  minimumFullRaise: bigint | null;
  players: ReadonlyMap<number, Readonly<PlayerState>> | null;
  remainingSeats: readonly number[] | null;
  activeSeats: readonly number[] | null;
  nextActor: number | null;
  nextCall: bigint | null;
};
export type ActionContext = {
  event: Event;
  before: LedgerSnapshot;
  after: LedgerSnapshot;
  toCall: bigint | null;
  canRaise: boolean | null;
  contribution: bigint | null;
  fullRaise: boolean | null;
};
export type PotLayer = { gross: bigint; eligibleSeats: number[] };
export type Ledger = {
  actions: ActionContext[];
  initial: LedgerSnapshot;
  final: LedgerSnapshot;
  pots: PotLayer[] | null;
  net: ReadonlyMap<number, bigint> | null;
  lastPreflopAggressor: number | null;
  issues: ValidationIssue[];
};

const min = (a: bigint, b: bigint) => (a < b ? a : b);
const max = (a: bigint, b: bigint) => (a > b ? a : b);

function potLayers(players: ReadonlyMap<number, PlayerState>): PotLayer[] {
  const entries = [...players].sort((a, b) => a[0] - b[0]);
  const levels = [...new Set(entries.map(([, p]) => p.total))]
    .filter((value) => value > 0n)
    .sort((a, b) => (a < b ? -1 : 1));
  let previous = 0n;
  const pots: PotLayer[] = [];
  for (const level of levels) {
    const contributors = entries.filter(([, p]) => p.total >= level);
    const layer = {
      gross: (level - previous) * BigInt(contributors.length),
      eligibleSeats: contributors
        .filter(([, p]) => !p.folded)
        .map(([seat]) => seat),
    };
    const last = pots.at(-1);
    if (last && last.eligibleSeats.join() === layer.eligibleSeats.join())
      last.gross += layer.gross;
    else pots.push(layer);
    previous = level;
  }
  return pots;
}

/** Projects only the defensible prefix. A caller with a known source gap passes its first affected sequence. */
export function reduceHand(
  hand: Hand,
  options: { uncertainFrom?: number } = {},
): Ledger {
  const players = new Map<number, PlayerState>(
    hand.seats.map((seat) => [
      seat.index,
      {
        remaining: seat.startingStack,
        street: 0n,
        total: 0n,
        folded: false,
        playing: seat.dealtIn,
        allIn: seat.dealtIn !== false && seat.startingStack === 0n,
        actedAt: null,
      },
    ]),
  );
  let street: Street = "preflop";
  let currentBet = 0n;
  let minimum = hand.bigBlind;
  let pot = 0n;
  let trusted = options.uncertainFrom !== 0;
  let standard = true;
  let preflopAggressor: number | null = null;
  let preflopKnown = true;
  const issues: ValidationIssue[] = [];
  const actions: ActionContext[] = [];
  const remaining = () =>
    [...players].filter(([, p]) => p.playing !== false && !p.folded);
  const live = () => remaining().filter(([, p]) => !p.allIn);
  const knownParticipants = () =>
    [...players.values()].every((p) => p.playing !== null);
  let smallPost: number | null = null;
  let bigPost: number | null = null;
  let lastActor: number | null = null;
  const snapshot = (): LedgerSnapshot => {
    const next = nextActor();
    const actor = next === null ? undefined : players.get(next);
    const due = next !== null && actor ? owed(next, actor) : null;
    return {
      street,
      nextActor: next,
      nextCall:
        due === null || actor?.remaining == null
          ? due
          : min(due, actor.remaining),
      pot: trusted ? pot : null,
      currentBet: trusted ? currentBet : null,
      minimumFullRaise: trusted && standard ? minimum : null,
      players: trusted
        ? new Map([...players].map(([seat, p]) => [seat, { ...p }]))
        : null,
      remainingSeats:
        trusted && knownParticipants()
          ? remaining().map(([seat]) => seat)
          : null,
      activeSeats:
        trusted && knownParticipants() ? live().map(([seat]) => seat) : null,
    };
  };
  function loseTrust() {
    trusted = false;
    if (street === "preflop") preflopKnown = false;
  }
  function fail(path: string, code: string, message: string) {
    issues.push({ path, code, message, severity: "error" });
    loseTrust();
  }
  function unresolved(path: string, code: string, message: string) {
    issues.push({ path, code, message, severity: "warning" });
    loseTrust();
  }
  function voluntary(event: Event) {
    return ["check", "fold", "call", "bet", "raise", "all_in"].includes(
      event.kind,
    );
  }

  let lastSequence = -1;
  const loneCallLevel = (seat: number) =>
    remaining().reduce(
      (level, [other, p]) => (other === seat ? level : max(level, p.street)),
      0n,
    );
  function owed(seat: number, p: PlayerState) {
    const level = live().length === 1 ? loneCallLevel(seat) : currentBet;
    return max(0n, level - p.street);
  }
  function pending(seat: number, p: PlayerState) {
    return owed(seat, p) > 0n || (live().length > 1 && p.actedAt === null);
  }
  function nextActor() {
    if (
      !trusted ||
      !standard ||
      !knownParticipants() ||
      streets.indexOf(street) > 3 ||
      remaining().length < 2 ||
      (street === "preflop" && (smallPost === null || bigPost === null))
    )
      return null;
    const anchor =
      lastActor ?? (street === "preflop" ? bigPost : hand.buttonSeat);
    if (anchor === null) return null;
    const pendingSeats = live()
      .filter(([seat, p]) => pending(seat, p))
      .map(([seat]) => seat)
      .sort((a, b) => a - b);
    return (
      pendingSeats.find((seat) => seat > anchor) ?? pendingSeats[0] ?? null
    );
  }
  const initial = snapshot();
  function checkClosed(path: string) {
    if (streets.indexOf(street) > 3) return;
    if (
      trusted &&
      standard &&
      knownParticipants() &&
      remaining().length > 1 &&
      live().some(([seat, p]) => pending(seat, p))
    )
      fail(
        path,
        "open_betting_round",
        "The next phase begins before the betting round closes.",
      );
    if (!trusted || !standard || remaining().length === 0) return;
    const committed = [...players.values()]
      .map((p) => p.street)
      .sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
    if ((committed[0] ?? 0n) > (committed[1] ?? 0n))
      fail(
        path,
        "missing_uncalled_return",
        "An unmatched street contribution was never returned.",
      );
  }

  for (const [index, event] of hand.events.entries()) {
    const path = "events." + index;
    const target = streets.indexOf(event.street);
    const current = streets.indexOf(street);
    if (event.sequence >= (options.uncertainFrom ?? Infinity)) loseTrust();
    if (event.sequence <= lastSequence)
      fail(path, "invalid_sequence", "Event sequence must increase.");
    lastSequence = event.sequence;
    // A second board can start earlier than the end of the first board. Betting stays closed.
    const otherRunout =
      event.kind === "deal" &&
      event.runout > 0 &&
      target >= 1 &&
      target <= 3 &&
      target <= current &&
      live().length <= 1 &&
      remaining().length > 1;
    if (target < 0 || (target < current && !otherRunout))
      fail(
        path,
        "invalid_street_order",
        "Events move backwards through the betting streets.",
      );
    if (target > current) {
      if (trusted && target <= 3 && target !== current + 1)
        unresolved(
          path,
          "street_gap",
          "A betting street is missing from the observed prefix.",
        );
      checkClosed(path);
      street = event.street;
      currentBet = 0n;
      minimum = hand.bigBlind;
      lastActor = null;
      for (const p of players.values()) {
        p.street = 0n;
        p.actedAt = null;
      }
    }

    const before = snapshot();
    const player = "seat" in event ? players.get(event.seat) : undefined;
    let contribution: bigint | null = null;
    let fullRaise: boolean | null = null;
    let canRaise: boolean | null = null;
    let toCall: bigint | null = null;
    if ("seat" in event && !player)
      fail(path, "invalid_seat", "Action references an unrecorded seat.");

    if (trusted && player && "seat" in event) {
      const seat = event.seat;
      const action = voluntary(event);
      if (
        (action || event.kind === "post") &&
        (player.playing === false || player.folded || player.allIn)
      )
        fail(
          path,
          "inactive_actor",
          "An inactive, folded or all-in seat cannot make this action.",
        );
      if (
        (event.kind === "show" || event.kind === "muck") &&
        (event.street !== "showdown" ||
          player.folded ||
          player.playing === false)
      )
        fail(
          path,
          "invalid_showdown",
          "Showdown observations must refer to a player still contesting the hand.",
        );
      if (event.kind === "return" && target > 3)
        fail(
          path,
          "invalid_return",
          "An uncalled return belongs to its betting street.",
        );
      if (action && (target > 3 || remaining().length < 2))
        fail(
          path,
          "invalid_action_phase",
          "Voluntary betting requires an open betting street and an opponent.",
        );
      if (
        action &&
        trusted &&
        street === "preflop" &&
        standard &&
        (bigPost === null || smallPost === null)
      )
        unresolved(
          path,
          "missing_blind_posts",
          "Both standard blind posts are needed for exact preflop replay.",
        );

      if (action && trusted) {
        const next = nextActor();
        if (
          next !== seat &&
          (next !== null ||
            (standard &&
              knownParticipants() &&
              (lastActor ??
                (street === "preflop" ? bigPost : hand.buttonSeat)) !== null))
        )
          fail(
            path,
            "out_of_turn",
            "The action skips or repeats a seat in the standard betting order.",
          );
        const due = owed(seat, player);
        toCall = player.remaining === null ? due : min(due, player.remaining);
        if (standard && minimum !== null && knownParticipants()) {
          canRaise =
            live().some(([other]) => other !== seat) &&
            (player.remaining === null || player.remaining > due) &&
            (player.actedAt === null || currentBet - player.actedAt >= minimum);
          if (canRaise && player.remaining === null) canRaise = null;
        }
        if (event.kind === "check" && due > 0n)
          fail(
            path,
            "check_facing_bet",
            "A player cannot check while facing a wager.",
          );
        if (event.kind === "fold") player.folded = true;
        if (trusted) {
          player.actedAt = currentBet;
          lastActor = seat;
        }
      }

      if (trusted && event.kind === "post") {
        if (street !== "preflop" || lastActor !== null)
          fail(
            path,
            "invalid_forced_bet",
            "Forced bets must precede voluntary betting.",
          );
        if (
          event.forcedBet === "small_blind" ||
          event.forcedBet === "big_blind"
        ) {
          const small = event.forcedBet === "small_blind";
          const previous = small ? smallPost : bigPost;
          const nominal = small ? hand.smallBlind : hand.bigBlind;
          if (previous !== null)
            fail(
              path,
              "duplicate_standard_blind",
              `The source reports a second standard ${small ? "small" : "big"} blind. An additional or dead post needs a distinct label.`,
            );
          else if (small ? bigPost === seat : smallPost === seat)
            fail(
              path,
              "same_seat_standard_blinds",
              "One seat cannot post both standard blinds.",
            );
          else if (small && bigPost !== null)
            fail(
              path,
              "standard_blind_order",
              "The standard small blind is recorded after the big blind.",
            );
          if (small) smallPost = seat;
          else bigPost = seat;
          if (
            event.contributed !== null &&
            nominal !== null &&
            (event.contributed > nominal ||
              (event.contributed < nominal &&
                !event.allIn &&
                event.contributed !== player.remaining))
          )
            fail(
              path,
              "standard_blind_amount",
              "The blind differs from the stated stakes and is not a supported short all-in.",
            );
        }
        if (
          event.forcedBet === "posted_blind" &&
          (hand.unit.kind !== "currency" ||
            smallPost === null ||
            bigPost === null ||
            seat === smallPost ||
            seat === bigPost ||
            player.street !== 0n ||
            hand.bigBlind === null ||
            event.contributed !== hand.bigBlind)
        )
          fail(
            path,
            "invalid_posted_blind",
            "A posted blind needs a separate cash-game seat and the full big-blind amount.",
          );
        if (
          ["posted_blind", "straddle", "dead_blind", "other"].includes(
            event.forcedBet,
          )
        ) {
          standard = false;
          if (event.forcedBet === "other")
            unresolved(
              path,
              "unknown_forced_bet",
              "The forced bet's effect on the live wager is unknown.",
            );
        }
      }

      if (trusted && "contributed" in event) {
        const raiseTo = "raiseTo" in event ? event.raiseTo : null;
        const derived = raiseTo === null ? null : raiseTo - player.street;
        const paid = event.contributed ?? derived;
        if (paid === null)
          unresolved(
            path,
            "unknown_contribution",
            "The contribution cannot be derived from the action.",
          );
        else if (
          paid <= 0n ||
          (derived !== null && paid !== derived) ||
          (player.remaining !== null && paid > player.remaining)
        )
          fail(
            path,
            "invalid_contribution",
            "Contribution disagrees with the wager or exceeds the stack.",
          );
        else {
          const allIn =
            event.allIn === true ||
            event.kind === "all_in" ||
            player.remaining === paid;
          if (
            (event.allIn === true || event.kind === "all_in") &&
            player.remaining !== null &&
            player.remaining !== paid
          )
            fail(
              path,
              "invalid_all_in",
              "An all-in must consume the remaining stack.",
            );
          if (event.allIn === false && allIn)
            fail(
              path,
              "invalid_all_in",
              "The action consumes the stack but was explicitly marked not all-in.",
            );
          const dead =
            event.kind === "post" &&
            ["ante", "dead_blind"].includes(event.forcedBet);
          const wager = player.street + (dead ? 0n : paid);
          const price = currentBet;
          const increase = wager - price;
          if (event.kind === "post") {
            const nominal =
              event.forcedBet === "big_blind" ? hand.bigBlind : null;
            currentBet = max(price, max(wager, nominal ?? 0n));
          } else if (
            (event.kind === "call" &&
              (paid > owed(seat, player) ||
                (paid < owed(seat, player) && !allIn))) ||
            (event.kind === "bet" && (price !== 0n || increase <= 0n)) ||
            (event.kind === "raise" && increase <= 0n)
          )
            fail(
              path,
              "invalid_wager",
              "The wager does not match the action type or current bet.",
            );
          else if (
            increase > 0n &&
            (event.kind !== "all_in" || paid > owed(seat, player))
          ) {
            fullRaise =
              standard && minimum !== null ? increase >= minimum : null;
            if (canRaise === false || (fullRaise === false && !allIn))
              fail(
                path,
                "invalid_raise",
                "The raise is below the minimum or betting has not reopened.",
              );
            if (fullRaise) minimum = increase;
            currentBet = wager;
            player.actedAt = currentBet;
            if (street === "preflop") preflopAggressor = seat;
          } else if (event.kind === "all_in" && paid > owed(seat, player))
            fail(
              path,
              "invalid_wager",
              "All-in contribution exceeds the amount to call without raising.",
            );
          if (trusted) {
            contribution = paid;
            player.street = wager;
            player.total += paid;
            if (player.remaining !== null) player.remaining -= paid;
            if (allIn) {
              player.allIn = true;
              player.remaining = 0n;
            }
            pot += paid;
          }
        }
      }

      if (trusted && event.kind === "return") {
        const excess = unmatched(players, seat);
        const opponents = live().filter(([other]) => other !== seat);
        if (standard && opponents.some(([other, p]) => pending(other, p)))
          fail(
            path,
            "premature_return",
            "An opponent still has a betting decision.",
          );
        else if (event.amount === null)
          unresolved(
            path,
            "unknown_return",
            "The uncalled return has no observed amount.",
          );
        else if (player.folded || event.amount <= 0n || event.amount !== excess)
          fail(
            path,
            "invalid_return",
            "The return must equal the actor's unmatched street contribution.",
          );
        else {
          player.street -= event.amount;
          player.total -= event.amount;
          if (player.remaining !== null) player.remaining += event.amount;
          // A return closes the wager. The all-in player does not acquire another action.
          currentBet = player.street;
          pot -= event.amount;
        }
      }
    }
    actions.push({
      event,
      before,
      after: snapshot(),
      contribution,
      fullRaise,
      toCall,
      canRaise,
    });
  }
  if (options.uncertainFrom !== undefined) loseTrust();
  if (hand.status === "complete") checkClosed("events");
  const final = snapshot();
  const pots =
    trusted && hand.status === "complete" && standard
      ? potLayers(players)
      : null;
  return {
    actions,
    initial,
    final,
    pots,
    net: null,
    lastPreflopAggressor: preflopKnown ? preflopAggressor : null,
    issues,
  };
}

export function unmatched(
  players: NonNullable<LedgerSnapshot["players"]>,
  seat: number,
) {
  const player = players.get(seat);
  if (!player) return 0n;
  return (
    player.street -
    [...players].reduce(
      (largest, [other, p]) =>
        other === seat ? largest : max(largest, p.street),
      0n,
    )
  );
}
