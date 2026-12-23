import { tablePositions } from "@/domain/poker/context";
import {
  bettingStreets,
  unmatched,
  type LedgerSnapshot,
} from "@/domain/poker/ledger";
import { minor } from "../live/model";
import { actionAmountText } from "../live/actions";
import { buildManual } from "./builder";
import { streets, type BuilderAction, type BuilderDraft } from "./model";

export type Round = (typeof bettingStreets)[number];
export const scaleOf = (d: BuilderDraft) => (d.mode === "cash" ? d.scale : 0);
export const stageOf = (s: BuilderAction["street"]) =>
  streets.findIndex((x) => x === s);
export const extent = (street: Round) =>
  street === "preflop" ? 0 : stageOf(street) + 2;
export const forced = (a: BuilderAction) =>
  [
    "ante",
    "small_blind",
    "big_blind",
    "posted_blind",
    "straddle",
    "dead_blind",
  ].includes(a.kind);
export function labelsFor(d: BuilderDraft) {
  const seats = d.seats.map((s) => s.index).sort((a, b) => a - b);
  const offset = seats.indexOf(d.button);
  const labels = tablePositions(seats.length);
  return new Map(
    seats.map((seat, i) => [
      seat,
      offset < 0 || !labels
        ? "Seat " + seat
        : labels[(i - offset + seats.length) % seats.length].replace("_", "/"),
    ]),
  );
}

export function freshTable(
  d: BuilderDraft,
  count: number,
  stack: string,
): BuilderDraft {
  return {
    ...d,
    defaultStack: stack,
    natural: {},
    inferredSuits: {},
    stackGuess: undefined,
    capacity: count,
    button: 1,
    hero: 1,
    seats: Array.from({ length: count }, (_, i) => ({
      index: i + 1,
      alias: "",
      start: stack,
      end: "",
      cards: [null, null],
    })),
    actions: [],
    streetText: {},
    board: Array(5).fill(null),
    runouts: [],
    complete: false,
    pots: [],
  };
}

export function posts(d: BuilderDraft) {
  const seats = d.seats.map((s) => s.index).sort((a, b) => a - b);
  const n = seats.length;
  const first = (seats.indexOf(d.button) + (n === 2 ? 0 : 1)) % n;
  function post(
    seat: number,
    kind: BuilderAction["kind"],
    amount: string,
  ): BuilderAction {
    return { seat, street: "preflop", kind, amount, target: "", allIn: false };
  }
  return [
    ...(Number(d.ante) > 0 ? seats.map((s) => post(s, "ante", d.ante)) : []),
    post(seats[first], "small_blind", d.small),
    post(seats[(first + 1) % n], "big_blind", d.big),
  ];
}

function fail(message: string): never {
  throw new Error(message);
}
export function ledgerFor(d: BuilderDraft) {
  // Aliases have no role in action ordering. Keep parsing independent of player IDs.
  const { ledger } = buildManual(
    { ...d, seats: d.seats.map((s) => ({ ...s, alias: "" })) },
    { id: "text", namespace: "study", nativeId: null },
    "study",
  );
  const issue = ledger.issues.find((i) => i.severity === "error");
  if (issue) fail(issue.message);
  if (!ledger.final.players)
    fail(ledger.issues[0]?.message ?? "Check missing contributions.");
  return ledger.final;
}

export function through(d: BuilderDraft, street: Round): BuilderDraft {
  return {
    ...d,
    complete: false,
    pots: [],
    natural: Object.fromEntries(
      Object.entries(d.natural ?? {}).filter(
        ([s]) => stageOf(s as Round) <= stageOf(street),
      ),
    ),
    inferredSuits: Object.fromEntries(
      Object.entries(d.inferredSuits ?? {}).filter(
        ([s]) => stageOf(s as Round) <= stageOf(street),
      ),
    ),
    board: d.board.map((c, i) => (i < extent(street) ? c : null)),
    runouts: [],
    seats: d.seats.map((s) => ({ ...s, end: "" })),
    actions: d.actions.filter((a) => stageOf(a.street) <= stageOf(street)),
  };
}

function actor(
  ref: string,
  d: BuilderDraft,
  state: LedgerSnapshot,
  labels: Map<number, string>,
) {
  const key = ref
    .toLowerCase()
    .replace(/^(?:the|on the) /, "")
    .replace(/[\s_/-]/g, "");
  if (["i", "my", "me", "hero"].includes(key)) return d.hero;
  if (["villain", "opponent", "villan", "v"].includes(key)) {
    const opponents = state.remainingSeats?.filter((s) => s !== d.hero);
    if (opponents?.length !== 1)
      fail("Which opponent? Use a position instead of villain.");
    return opponents[0];
  }
  const aliases: Record<string, string> = {
    button: "BTN",
    dealer: "BTN",
    bu: "BTN",
    btnsb: "BTN",
    smallblind: "SB",
    bigblind: "BB",
    cutoff: "CO",
    hijack: "HJ",
    lojack: "LJ",
    middleposition: "MP",
    underthegun: "UTG",
    utg1: "UTG+1",
    utg2: "UTG+2",
  };
  const name = Object.hasOwn(aliases, key) ? aliases[key] : key.toUpperCase();
  for (const [seat, label] of labels)
    if (label === name || (label === "BTN/SB" && ["SB", "BTN"].includes(name)))
      return seat;
  return fail(
    "Unknown position “" +
      ref +
      "”. Choose " +
      [...labels.values()].join(", ") +
      ".",
  );
}

function size(raw: string, d: BuilderDraft, pot: bigint) {
  const scale = scaleOf(d);
  if (/\d\s+\d/.test(raw)) fail("Give one amount per action.");
  const value = raw
    .toLowerCase()
    .replace(/^(?:for |of |a )/, "")
    .replace(/^(half|third) (?:the |a )?pot$/, "$1pot")
    .replace(/\s+/g, "")
    .replace(/-?sized?(?:bet)?$/, "");
  const ratio: Record<string, [bigint, bigint]> = {
    halfpot: [1n, 2n],
    "1/2pot": [1n, 2n],
    thirdpot: [1n, 3n],
    "1/3pot": [1n, 3n],
    pot: [1n, 1n],
  };
  // Pot fractions round to the nearest minor unit, ties up.
  if (Object.hasOwn(ratio, value)) {
    const [num, den] = ratio[value];
    return (pot * num + den / 2n) / den;
  }
  const pct = /^(\d+(?:\.\d+)?)%(?:of)?(?:the)?(?:pot)?$/.exec(value);
  if (pct) return (pot * minor(pct[1], 6)! + 50000000n) / 100000000n;
  const m = /^([$€£]?)(\d*\.?\d+)(bbs?|chips?)?$/.exec(value);
  if (
    !m ||
    (m[1] && (d.mode !== "cash" || m[3])) ||
    (m[3]?.startsWith("chip") && d.mode !== "tournament")
  )
    fail("Use a number in table units, BB or a pot percentage.");
  const number = m[2].replace(/^\./, "0.");
  if (m[3]?.startsWith("bb")) {
    const product = minor(number, 6)! * minor(d.big, scale)!;
    if (product % 1000000n)
      fail("That BB size needs a smaller unit. Enter an exact table amount.");
    return product / 1000000n;
  }
  return minor(number, scale)!;
}

const actionPattern =
  /^(.+?)\s+(opens?(?:[ -]raises?)?|raises?|re[ -]?raises?|[34][ -]?bets?|calls?|flats?(?:[ -]calls?)?|limps?|checks?(?: back)?|folds?|bets?|jams?|shoves?|(?:go(?:es)? )?all[ -]?in)\b\s*(.*)$/i;

export function parseStreet(
  d: BuilderDraft,
  street: Round,
  source: string,
  infer = false,
) {
  if (
    !d.hero ||
    !d.button ||
    d.seats.length < 2 ||
    !d.seats.some((s) => s.index === d.hero)
  )
    fail("Select Hero and the dealer first.");
  if (d.runouts?.some((r) => r.some(Boolean)))
    fail("Use manual entry for multiple runouts.");
  if (
    !d.small ||
    !d.big ||
    d.seats.some((s) => (minor(s.start, scaleOf(d)) ?? 0n) <= 0n)
  )
    fail("Set blinds and a positive starting stack for each seat.");
  if (
    d.board.slice(0, extent(street)).filter(Boolean).length !== extent(street)
  )
    fail("Pick all board cards through the " + street + " first.");
  if (source.length > 4000) fail("Shorten the street description.");
  const clauses = source
    .toLowerCase()
    .replace(/\b(?:and then|then|and)\b/g, ",")
    .replace(/\b(\w+)\s*:\s*/g, "$1 ")
    .replace(/\b(\w+)\s+(?:makes it)\s+/g, "$1 raises to ")
    .replace(/\b(pot[ -]sized|half pot|third pot) bets?\b/g, "bet $1")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .split(/[,;!\n]|\.(?!\d)/)
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  if (!clauses.length) fail("Enter at least one action.");
  const labels = labelsFor(d);
  const draft = through(d, street);
  const earlier = draft.actions.filter((a) => a.street !== street);
  const actions: BuilderAction[] = street === "preflop" ? posts(d) : [];
  if (
    street === "preflop" &&
    d.actions.some((a) =>
      ["straddle", "posted_blind", "dead_blind"].includes(a.kind),
    )
  )
    fail("Use manual entry to preserve nonstandard posts.");
  const read = () => ledgerFor({ ...draft, actions: [...earlier, ...actions] });
  let state = read();
  if (state.street !== street || state.minimumFullRaise === null)
    fail("Complete earlier streets and post standard blinds first.");
  const format = (n: bigint) => actionAmountText(n, scaleOf(d));
  function add(
    seat: number,
    kind: BuilderAction["kind"],
    amount = "",
    target = "",
  ) {
    actions.push({
      street,
      seat,
      kind,
      amount,
      target,
      allIn: kind === "all_in",
    });
    state = read();
  }
  // Count increases to check explicit 3-bet and 4-bet labels. Legality and
  // contributions still come from the canonical ledger.
  let level = street === "preflop" ? 1 : 0;
  const named = new Set<number>();
  const blanket = /^everyone else folds?$/.test(clauses.at(-1)!);
  if (blanket) clauses.pop();
  function foldUntil(stop: number | null, othersOnly: boolean) {
    while (state.nextActor !== null && state.nextActor !== stop) {
      const seat = state.nextActor;
      if (othersOnly && named.has(seat)) break;
      add(seat, "fold");
    }
    if (stop !== null && state.nextActor !== stop)
      fail(
        "Cannot fold through to " +
          labels.get(stop) +
          ". Check the action order.",
      );
  }
  function resolve(ref: string) {
    if (!infer || !/^(villain|opponent|v)$/.test(ref))
      return actor(ref, d, state, labels);
    const live = state.activeSeats?.filter((s) => s !== d.hero) ?? [];
    const recent = [...earlier, ...actions]
      .reverse()
      .filter((a) => live.includes(a.seat) && !forced(a));
    const known =
      recent.find((a) => a.villain) ??
      recent.find((a) => ["bet", "raise"].includes(a.kind)) ??
      recent[0];
    return (
      known?.seat ??
      (live.includes(state.nextActor!) ? state.nextActor! : live[0]) ??
      fail("No active opponent remains.")
    );
  }
  function gap(seat: number) {
    while (state.nextActor !== null && state.nextActor !== seat) {
      const next = state.nextActor;
      add(next, state.nextCall === 0n ? "check" : "fold");
      actions.at(-1)!.inferred = "omitted action";
    }
  }
  for (const [i, clause] of clauses.entries()) {
    try {
      if (
        infer &&
        /^(both(?: players)? checks?|checks? around|everyone checks?)$/.test(
          clause,
        )
      ) {
        if (
          !state.nextActor ||
          state.nextCall !== 0n ||
          (clause.startsWith("both") && state.activeSeats?.length !== 2)
        )
          fail("Check the number of active players and outstanding wager.");
        while (state.nextActor !== null) add(state.nextActor, "check");
        continue;
      }
      const folds = /^(?:(?:everyone|all|it) )?folds? to (.+)$/.exec(clause);
      if (folds) {
        foldUntil(resolve(folds[1]), false);
        continue;
      }
      if (/^(?:everyone|all) folds?$/.test(clause)) {
        if (!state.nextActor) fail("The round is already closed.");
        const next =
          infer && clauses[i + 1] ? actionPattern.exec(clauses[i + 1]) : null;
        foldUntil(next ? resolve(next[1]) : null, false);
        continue;
      }
      const match = actionPattern.exec(clause);
      if (!match)
        fail("Use position, action and size, for example “CO raises to 6”.");
      const anonymous =
        infer && /^(unnamed|1 player|a player|one player)$/.test(match[1]);
      const explicitVillain = infer && match[1].endsWith(" villain");
      const seat = anonymous
        ? state.nextActor
        : resolve(match[1].replace(/ villain$/, ""));
      if (!seat || (anonymous && seat === d.hero))
        fail("Specify a position for this player before Hero.");
      if (explicitVillain && seat === d.hero)
        fail("Villain and Hero cannot have the same position.");
      if (!state.activeSeats?.includes(seat))
        fail("This player has folded or is all-in.");
      if (blanket && state.nextActor !== seat) foldUntil(seat, true);
      if (infer && state.nextActor !== seat) gap(seat);
      if (state.nextActor === null)
        fail("The betting round is already closed.");
      if (state.nextActor !== seat)
        fail(
          "Missing action for " +
            labels.get(state.nextActor) +
            ". Enter it before " +
            labels.get(seat) +
            ".",
        );
      named.add(seat);
      const verb = match[2],
        raw = match[3];
      const player = state.players!.get(seat)!;
      const call = state.nextCall!,
        price = state.currentBet!;
      if (/^(fold|check)/.test(verb)) {
        if (raw) fail("Checks and folds have no amount.");
        add(seat, verb.startsWith("fold") ? "fold" : "check");
      } else if (/^(call|flat|limp)/.test(verb)) {
        if (!call) fail("There is nothing to call. Check or enter a wager.");
        if (
          verb.startsWith("limp") &&
          (street !== "preflop" || price !== minor(d.big, scaleOf(d)))
        )
          fail("A limp only calls the unraised big blind.");
        if (raw && size(raw, d, state.pot!) !== call)
          fail("The amount to call is " + format(call) + ".");
        add(seat, "call", format(call));
      } else if (/^(jam|shove|go|all)/.test(verb)) {
        const left = player.remaining!;
        if (
          raw &&
          size(raw.replace(/^to /, ""), d, state.pot!) !==
            (raw.startsWith("to ") ? left + player.street : left)
        )
          fail("Check the all-in amount against the stack.");
        add(seat, "all_in", format(left), format(player.street + left));
      } else {
        const bet = verb.startsWith("bet");
        const by = raw.startsWith("by ");
        if (/^[34]/.test(verb) && Number(verb[0]) !== level + 1)
          fail(
            "That bet number does not match the sequence. Check the prior wagers.",
          );
        if (verb.startsWith("open") && level !== 1)
          fail("An open must be the first preflop raise.");
        if (/^re[ -]?raise/.test(verb) && level < 2)
          fail("No previous raise. Check the betting order.");
        if (!raw && !(infer && verb.startsWith("open")))
          fail("Specify a size, for example “raise to 6” or “raise by 4”.");
        if (bet && /^(to|by) /.test(raw)) fail("Give the bet amount directly.");
        if (!bet && price === 0n) fail("No wager yet. Use bet.");
        if (bet && price > 0n)
          fail("Facing a wager. Use raise to or raise by.");
        const amt = !raw
          ? price + state.minimumFullRaise!
          : size(raw.replace(/^(by|to) /, ""), d, state.pot!);
        const target = by ? price + amt : amt;
        if (target <= price) fail("Raise to more than " + format(price) + ".");
        if (target - player.street > player.remaining!)
          fail("That exceeds the stack. Enter a smaller size or shove.");
        add(
          seat,
          bet ? "bet" : "raise",
          format(target - player.street),
          bet ? "" : format(target),
        );
      }
      const action = actions.at(-1)!;
      if (anonymous)
        action.inferred = verb.startsWith("limp")
          ? "unnamed limper"
          : "unnamed player";
      if (explicitVillain) action.villain = true;
      if (infer && /^(opponent|villain|v)$/.test(match[1]))
        action.inferred = "opponent reference";
      if (!raw && verb.startsWith("open"))
        action.inferred = [action.inferred, "minimum open size"]
          .filter(Boolean)
          .join(", ");
      if (state.currentBet !== null && state.currentBet > price) level++;
    } catch (e) {
      fail(
        "“" +
          clause +
          "” — " +
          (e instanceof Error ? e.message : "Check this action."),
      );
    }
  }
  if (blanket) foldUntil(null, true);
  if (state.nextActor === null && state.players) {
    for (const [seat, p] of state.players) {
      const extra = unmatched(state.players, seat);
      if (!p.folded && extra > 0n) {
        add(seat, "return", format(extra));
        break;
      }
    }
  }
  if (!actions.some((a) => !forced(a)))
    fail("No action was described. Enter the first player's action.");
  const candidate = {
    ...d,
    actions: [
      ...earlier,
      ...actions,
      ...d.actions.filter((a) => stageOf(a.street) > stageOf(street)),
    ],
  };
  let conflict = "";
  try {
    if (
      state.remainingSeats?.length === 1 &&
      d.board.slice(extent(street)).some(Boolean)
    )
      fail("Only one player remains.");
    if (
      (state.nextActor !== null || state.remainingSeats?.length === 1) &&
      bettingStreets.some(
        (s) => stageOf(s) > stageOf(street) && d.streetText?.[s] !== undefined,
      )
    )
      fail("There is unfinished text on a later street.");
    ledgerFor(candidate);
  } catch (e) {
    conflict = e instanceof Error ? e.message : "Check later streets.";
  }
  return {
    actions,
    state,
    candidate,
    conflict,
    trimmed: {
      ...draft,
      actions: [...earlier, ...actions],
      streetText: Object.fromEntries(
        bettingStreets
          .filter((s) => stageOf(s) < stageOf(street))
          .map((s) => [s, d.streetText?.[s]]),
      ),
    },
  };
}
