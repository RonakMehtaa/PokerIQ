import { Draft } from "./draft";
import { rejected, type HandHistoryAdapter } from "./types";

const boardStreets = ["flop", "turn", "river"] as const;
const forced = [
  "small_blind",
  "big_blind",
  "posted_blind",
  "ante",
  "straddle",
  "dead_blind",
  "other",
] as const;
const wagers = ["call", "bet", "raise", "all_in"] as const;
const splitCards = (cards: string) => cards.trim().split(/ +/);

function integer(
  value: string | undefined,
  lowest: number,
  highest: number,
): number {
  if (!value || !/^\d{1,4}$/.test(value))
    throw new Error("Expected an integer field.");
  const number = Number(value);
  if (number < lowest || number > highest)
    throw new Error("Integer field is out of range.");
  return number;
}

function choice<T extends string>(
  value: string | undefined,
  choices: readonly T[],
): T {
  const match = choices.find((choice) => choice === value);
  if (match === undefined)
    throw new Error("Field contains an unsupported value.");
  return match;
}

const yesNo = (value: string | undefined) =>
  value === "?" ? null : choice(value, ["yes", "no"]) === "yes";

export const interchangeAdapter: HandHistoryAdapter = {
  name: "pokeriq-interchange",
  version: "1.1.0",
  identifies: (line) => /^PokerIQ\//.test(line),
  parse(record) {
    const [header, ...lines] = record.lines;
    const [format, id, variant, mode, unit, scale] = header.text.split("\t");
    if (format !== "PokerIQ/1")
      return rejected(
        "unsupported",
        "unsupported_version",
        "Unsupported PokerIQ interchange version.",
      );
    if (!id || !variant || !mode || !unit)
      return rejected(
        "invalid",
        "invalid_header",
        "Missing interchange header fields.",
      );
    if (variant !== "NLHE")
      return rejected(
        "unsupported",
        "unsupported_variant",
        "Only NLHE is supported.",
      );
    const draft = new Draft(record, "pokeriq", id);
    if (
      mode === "cash" &&
      /^[A-Z]{3}$/.test(unit) &&
      /^[0-6]$/.test(scale ?? "")
    )
      draft.unit = { kind: "currency", currency: unit, scale: Number(scale) };
    else if (mode === "tournament" && scale === undefined) {
      draft.tournamentId = unit;
      draft.unit = { kind: "chips", tournamentId: unit };
    } else
      return rejected(
        "invalid",
        "invalid_unit",
        "Expected a cash currency and scale or a tournament identifier.",
      );

    for (const line of lines) {
      if (!line.text.trim()) continue;
      const [tag, a, b, c, d, e] = line.text.split("\t");
      const amount = (value: string | undefined) => draft.amount(value, line);
      if (draft.summary && !["POT", "AWARD", "RESULT"].includes(tag))
        draft.issue(
          line,
          "invalid_action_phase",
          "Only settlement records can follow RESULT.",
        );
      try {
        switch (tag) {
          case "TABLE":
            if (draft.capacity !== null)
              throw new Error("Table metadata already exists.");
            if (!a) throw new Error("Missing table name.");
            draft.table = a;
            draft.capacity = integer(b, 2, 10);
            draft.button = c === "?" ? null : integer(c, 1, 10);
            break;
          case "TIME":
            if (!a || draft.sourceTimestamp !== null)
              throw new Error("Missing or repeated timestamp.");
            draft.time(a, line);
            break;
          case "STAKES":
            if (
              draft.smallBlind !== null ||
              draft.bigBlind !== null ||
              draft.ante !== null
            )
              throw new Error("Repeated stakes.");
            draft.smallBlind = amount(a);
            draft.bigBlind = amount(b);
            draft.ante = amount(c);
            break;
          case "SEAT":
            if (!b) throw new Error("Missing player identifier.");
            draft.seat(
              integer(a, 1, 10),
              b,
              amount(c),
              yesNo(d),
              line,
              amount(e),
            );
            break;
          case "HERO":
          case "HOLE":
          case "SHOW":
          case "MUCK": {
            const seat = draft.actor(a, line);
            if (seat === null) break;
            if (tag === "HERO") {
              if (draft.hero !== null && draft.hero !== seat)
                throw new Error("Conflicting hero identifiers.");
              draft.hero = seat;
            }
            const showing = tag === "SHOW" || tag === "MUCK";
            const sequence = showing ? draft.events.length : null;
            if (showing) {
              draft.street = "showdown";
              draft.event(
                { kind: tag === "SHOW" ? "show" : "muck", seat },
                line,
              );
            }
            if (b && b !== "?") draft.hole(seat, splitCards(b), line, sequence);
            break;
          }
          case "DEAL":
            if (!c) throw new Error("Missing board cards.");
            draft.deal(
              choice(a, boardStreets),
              integer(b, 0, 10),
              splitCards(c),
              [],
              line,
            );
            break;
          case "POST":
          case "ACT":
          case "RETURN": {
            const seat = draft.actor(a, line);
            if (seat === null) break;
            if (tag === "POST")
              draft.post(seat, choice(b, forced), amount(c), yesNo(d), line);
            else if (tag === "RETURN")
              draft.event({ kind: "return", seat, amount: amount(b) }, line);
            else if (b === "check" || b === "fold")
              draft.event({ kind: b, seat }, line);
            else
              draft.wager(
                seat,
                choice(b, wagers),
                amount(c),
                amount(d),
                yesNo(e),
                line,
              );
            break;
          }
          case "POT":
            draft.pot(integer(a, 0, 10), line, {
              gross: amount(b),
              rake: amount(c),
              fees: amount(d),
              eligibleSeats:
                e && e !== "?"
                  ? e.split(",").map((value) => integer(value, 1, 10))
                  : null,
            });
            break;
          case "AWARD": {
            const seat = draft.actor(a, line);
            if (seat !== null)
              draft.award(
                seat,
                b === "?" ? null : integer(b, 0, 10),
                integer(c, 0, 10),
                amount(d),
                line,
              );
            break;
          }
          case "RESULT":
            if (draft.summary) throw new Error("Repeated settlement.");
            draft.summary = true;
            draft.settlement.total = amount(a);
            draft.settlement.rake = amount(b);
            draft.settlement.fees = amount(c);
            break;
          default:
            draft.gap(line, "Unrecognized interchange record.");
        }
      } catch (error) {
        draft.issue(
          line,
          "malformed_line",
          error instanceof Error
            ? error.message
            : "Malformed interchange record.",
        );
      }
    }
    return draft.finish();
  },
};
