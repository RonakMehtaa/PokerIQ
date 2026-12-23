import type { BuilderDraft } from "./model";
import { bettingStreets } from "@/domain/poker/ledger";
import { spokenActions } from "./spoken";
import { streetCards, symbols, withCards } from "./natural-cards";
import {
  labelsFor,
  parseStreet,
  stageOf,
  through,
  forced,
  ledgerFor,
  posts,
  type Round,
} from "./text-entry";

export function studyAssumptions(d: BuilderDraft, checkpoint = "all") {
  const labels = labelsFor(d);
  const index = checkpoint.startsWith("#")
    ? Number(checkpoint.slice(1))
    : d.actions.length;
  const limit = checkpoint.startsWith("#")
    ? d.actions[index]?.street
    : checkpoint;
  const notes: string[] = [];
  const defaults = d.seats
    .filter((s) => s.defaulted)
    .map((s) => labels.get(s.index));
  if (defaults.length)
    notes.push("Default stack used for " + defaults.join(", "));
  if (d.stackGuess)
    notes.push("Stack applied to assumed opponent " + labels.get(d.stackGuess));
  for (const street of bettingStreets) {
    if (limit !== "all" && stageOf(street) > stageOf(limit as Round)) break;
    const cards = d.inferredSuits?.[street]?.filter((c) =>
      streetCards(d, street).includes(c),
    );
    if (cards?.length)
      notes.push(
        (street === "preflop" ? "Hero" : street) +
          " suits assigned · " +
          symbols(cards),
      );
    const actions = d.actions
      .slice(0, index)
      .filter((a) => a.street === street && a.inferred);
    for (const why of new Set(actions.map((a) => a.inferred))) {
      const rows = actions
        .filter((a) => a.inferred === why)
        .map(
          (a) =>
            labels.get(a.seat) +
            " " +
            a.kind.replace("_", " ") +
            (a.target ? " to " + a.target : ""),
        );
      notes.push(street + " · " + why + " · " + rows.join(", "));
    }
  }
  return notes;
}

const group = /\b([1-9]) (?:players? limps?|limpers?)\b/i;
const seatName =
  "(?:utg(?:\\+[12])?|hj|co|lj|mp|btn|sb|bb|hero|i|me|villain|opponent)";
function tidy(input: string, d: BuilderDraft) {
  const text = spokenActions(input, d.mode === "tournament")
    .toLowerCase()
    .replace(/\b(?:a )?couple (?:of )?/g, "2 ")
    .replace(/\b(?:action )?limps? with (\d+) players?/g, "$1 limpers")
    .replace(
      /\b(\d+ (?:limpers?|players? limps?)) to me(?: (?:in|on) (?:the )?([a-z0-9+]+))?/g,
      (_, phrase, pos) => {
        if (pos && labelsFor(d).get(d.hero)?.toLowerCase() !== pos)
          throw new Error("Choose the stated Hero position in setup.");
        return phrase;
      },
    )
    .replace(/\bfolds? around to\b/g, "folds to")
    .replace(/\bmake(?:s)? (?:it|is)\b/g, "raises to")
    .replace(/\bcall(?:l+|ed)\b/g, "call")
    .replace(/\bchecked\b/g, "checks")
    .replace(/\bfolded\b/g, "folds")
    .replace(/\braised\b/g, "raises")
    .replace(/\blimped\b/g, "limp")
    .replace(
      new RegExp(
        "(\\S)\\s+(?=" +
          seatName +
          "(?: villain)?\\s+(?:bets?|raises?|opens?|checks?|folds?|calls?|shoves?|jams?|[34]bets?|limps?|all-in)\\b)",
        "gi",
      ),
      (m, c, offset, s) => {
        if (
          /[,;.!]/.test(c) ||
          (/\b(?:to|and|then|utg|co|btn|hj|mp|lj|sb|bb)$/i.test(
            s.slice(0, offset + 1),
          ) &&
            /^villain\b/i.test(s.slice(offset + m.length))) ||
          /\b(?:to|and|then)$/i.test(s.slice(0, offset + 1))
        )
          return m;
        return c + ", ";
      },
    );
  return text;
}
function position(d: BuilderDraft, ref: string) {
  const name = ref.toUpperCase();
  const seat = [...labelsFor(d)].find(
    ([, label]) =>
      label === name || (label === "BTN/SB" && ["BTN", "SB"].includes(name)),
  )?.[0];
  if (!seat) throw new Error("Choose a position at this table.");
  return seat;
}

function play(d: BuilderDraft, round: Round, line: string) {
  const expanded = line.replace(group, (_, count) =>
    Array(Number(count)).fill("unnamed limps").join(", "),
  );
  return parseStreet(
    { ...d, natural: { ...d.natural, [round]: line } },
    round,
    expanded,
    true,
  );
}
function existing(d: BuilderDraft, street: Round) {
  const part = through(d, street);
  const actions = part.actions.filter((a) => a.street === street);
  const state = ledgerFor(
    part.actions.length ? part : { ...part, actions: posts(d) },
  );
  ledgerFor(d);
  return { candidate: d, trimmed: d, conflict: "", actions, state };
}

// Reapply relative amounts and Hero references to the corrected prefix.
// Manual streets keep their exact actions and still pass through the ledger.
function recalculate(d: BuilderDraft, start = 0) {
  for (const round of bettingStreets.slice(start)) {
    const line = d.natural?.[round];
    try {
      if (line) d = play(d, round, line).candidate;
      if (d.actions.some((a) => a.street === round))
        ledgerFor(through(d, round));
    } catch (e) {
      throw new Error(
        "Correction conflicts with " +
          round +
          ". " +
          (e instanceof Error ? e.message : "") +
          " Edit that street first.",
        { cause: e },
      );
    }
  }
  return d;
}

function fix(d: BuilderDraft, street: Round, raw: string) {
  const text = raw.replace(/^actually[,\s]+/, "").replace(/^the /, "");
  const board =
    /^(?:change (?:the )?)?(flop|turn|river|hero cards) (?:was|were|to) (.+)$/.exec(
      text,
    );
  if (board) {
    const target = board[1] === "hero cards" ? "preflop" : (board[1] as Round);
    if (
      stageOf(target) > stageOf(street) &&
      !streetCards(d, target).some(Boolean)
    )
      throw new Error("Go to that street first.");
    const updated = withCards(d, target, board[2], true);
    return {
      result: existing(updated, street),
      change:
        board[1] + " → " + symbols(streetCards(updated, target) as string[]),
    };
  }
  if (!/\b(?:had|were|was|called|limpers are)\b/.test(text)) return;
  const normalized = spokenActions(text, d.mode === "tournament").toLowerCase();
  const stack =
    /^(villain|opponent|i|hero|[\w+]+) had \$?(\d+(?:\.\d+)?)\$?$/.exec(
      normalized,
    );
  const labels = labelsFor(d);
  if (stack) {
    const other = /^(villain|opponent)$/.test(stack[1]);
    const history = through(d, street)
      .actions.slice()
      .reverse()
      .filter((a) => a.seat !== d.hero && !forced(a) && a.kind !== "fold");
    const actor =
      history.find((a) => a.villain) ??
      history.find((a) => ["raise", "bet", "all_in"].includes(a.kind)) ??
      history[0];
    const seat = other
      ? (actor?.seat ??
        (d.seats.length === 2
          ? d.seats.find((s) => s.index !== d.hero)?.index
          : undefined))
      : /^(hero|i)$/.test(stack[1])
        ? d.hero
        : position(d, stack[1]);
    if (!seat) throw new Error("Which position had this stack?");
    const changed = {
      ...d,
      stackGuess:
        other && !actor?.villain
          ? seat
          : d.stackGuess === seat
            ? undefined
            : d.stackGuess,
      seats: d.seats.map((s) =>
        s.index === seat ? { ...s, start: stack[2], defaulted: false } : s,
      ),
    };
    return {
      result: existing(recalculate(changed), street),
      change: labels.get(seat) + " stack → " + stack[2],
    };
  }
  const positions = /^limpers (?:were|are) (.+)$/.exec(normalized);
  const count = /^(?:there (?:were|are) )?(\d+) limpers?,? not (\d+)$/.exec(
    normalized,
  );
  const hero = /^(?:hero was|i was) (?:in |on )?(?:the )?([\w+]+)$/.exec(
    normalized,
  );
  if (positions || count || hero) {
    let line = d.natural?.preflop;
    if (!line && d.actions.length)
      throw new Error("Edit the original preflop actions in the editor.");
    let change: string;
    if (hero) {
      const seat = position(d, hero[1]);
      const old = d.seats.find((s) => s.index === d.hero)!;
      const target = d.seats.find((s) => s.index === seat)!;
      if (target !== old)
        d = {
          ...d,
          hero: seat,
          seats: d.seats.map((s) =>
            s === target
              ? { ...old, index: seat }
              : s === old
                ? { ...target, index: old.index }
                : s,
          ),
        };
      change = "Hero → " + labels.get(seat);
    } else {
      const original = line?.match(group);
      if (!original || !line)
        throw new Error(
          "No unnamed limpers to correct. Edit preflop directly.",
        );
      let replacement = "";
      if (positions) {
        const seats = positions[1]
          .split(/\s*(?:,|\band\b)\s*/)
          .map((name) => position(d, name));
        if (
          new Set(seats).size !== Number(original[1]) ||
          seats.length !== Number(original[1]) ||
          seats.includes(d.hero)
        )
          throw new Error("Specify each limper once, excluding Hero.");
        const order = posts(d).at(-1)!.seat;
        const distance = (seat: number) =>
          (seat - order + d.capacity - 1) % d.capacity;
        replacement = seats
          .sort((a, b) => distance(a) - distance(b))
          .map((s) => labels.get(s) + " limps")
          .join(", ");
      } else if (count) {
        if (count[2] !== original[1] || !/^[1-9]$/.test(count[1]))
          throw new Error("Check the old and new limper counts.");
        replacement = count[1] + " limpers";
      }
      line = line.replace(group, replacement);
      change = "Preflop → " + replacement;
    }
    const changed = { ...d, natural: { ...d.natural, preflop: line } };
    return { result: existing(recalculate(changed), street), change };
  }
  const call =
    /^(?:i|hero) called \$?(\d+(?:\.\d+)?),? not \$?(\d+(?:\.\d+)?)$/.exec(
      normalized,
    );
  if (call) {
    const index = d.actions.findLastIndex(
      (a) =>
        a.street === street &&
        a.seat === d.hero &&
        a.kind === "call" &&
        Number(a.amount) === Number(call[2]),
    );
    if (index < 0) throw new Error("No matching Hero call on this street.");
    const actions = d.actions.slice();
    const wager = actions[index - 1];
    let change = "Hero call → " + call[1];
    // An explicit amount correction can name both sides of one matched bet.
    // Show that linked change before confirmation. Never rewrite raises or other callers.
    if (
      wager?.street === street &&
      wager.kind === "bet" &&
      Number(wager.amount) === Number(call[2]) &&
      actions.filter(
        (a) =>
          a.street === street &&
          ["bet", "raise", "call", "all_in"].includes(a.kind),
      ).length === 2
    ) {
      actions[index - 1] = {
        ...wager,
        amount: call[1],
        inferred: "linked wager from call correction",
      };
      change =
        labels.get(wager.seat) +
        " bet and Hero call · " +
        call[2] +
        " → " +
        call[1];
    }
    actions[index] = { ...actions[index], amount: call[1] };
    try {
      return {
        result: existing(
          recalculate(
            { ...d, actions, natural: { ...d.natural, [street]: undefined } },
            stageOf(street) + 1,
          ),
          street,
        ),
        change,
      };
    } catch {
      throw new Error(
        "The corrected call conflicts with the recorded wager or stack. Edit the wager or stack first.",
      );
    }
  }
}

export function reconstruct(d: BuilderDraft, street: Round, source: string) {
  if (source.length > 4000) throw new Error("Shorten this description.");
  let text = source
    .trim()
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/\bvill(?:ian|an)\b/g, "villain");
  if (d.defaultStack && d.seats.some((s) => !s.start && s.index !== d.hero)) {
    d = {
      ...d,
      seats: d.seats.map((s) =>
        !s.start && s.index !== d.hero
          ? { ...s, start: d.defaultStack!, defaulted: true }
          : s,
      ),
    };
  }
  const correction = fix(d, street, text);
  if (correction) return correction;
  let change = "";
  if (street === "preflop") {
    const hole =
      /(?:\b(?:i have|hero has|with)\s+)(?!(?:a )?couple\b|\d+ players?\b)([^,;.\n]+)(?=[,;.\n]|$)/.exec(
        text,
      );
    if (
      hole ||
      (/^(?:pocket |[2-9tjqka]{2}[so]?\b|(?:ace|queen|king|jack|ten|nine|eight|seven|six|five|four|three|two) )/.test(
        text,
      ) &&
        !/\b(?:limpers?|players?|calls?|checks?|folds?|opens?|bets?|raises?)\b/.test(
          text,
        ))
    ) {
      d = withCards(d, street, hole?.[1] ?? text);
      text = hole ? text.replace(hole[0], "") : "";
      change = "Hero → " + symbols(streetCards(d, street) as string[]);
    }
  } else {
    // Spoken board descriptions often run straight into the first action.
    const boundary = new RegExp(
      "\\s+(?=(?:" +
        seatName +
        "|he|she|they|both players|everyone)\\s+(?:bets?|checks?|jams?|shoves?|folds?|calls?)\\b|checks? around\\b)",
      "i",
    );
    const first = text.split(boundary, 1)[0];
    if (
      first !== text &&
      !/[,;.\n]/.test(first) &&
      (first.startsWith(street + " ") ||
        (!streetCards(d, street).some(Boolean) &&
          /^(?:[2-9tjqka]\b|ace|king|queen|jack|ten|nine|eight|seven|six|five|four|three|two)/.test(
            first,
          )))
    ) {
      text =
        (first.startsWith(street + " ") ? "" : street + " ") +
        first +
        "," +
        text.slice(first.length);
    }
    const cards = new RegExp(
      "^(?:the )?" + street + "(?: is| comes)?\\s*[-:]?\\s*([^,;.\\n]+)",
    ).exec(text);
    if (
      cards ||
      (!streetCards(d, street).some(Boolean) &&
        !/\b(?:check|bet|fold|call|jam|shove)/.test(text))
    ) {
      d = withCards(d, street, cards?.[1] ?? text);
      text = cards ? text.slice(cards[0].length) : "";
      change = street + " → " + symbols(streetCards(d, street) as string[]);
    }
  }
  text = text.replace(/^[,;.\s]+|[,;.\s]+$/g, "");
  if (!text && change) return { result: existing(d, street), change };
  return { result: play(d, street, tidy(text, d)), change };
}
