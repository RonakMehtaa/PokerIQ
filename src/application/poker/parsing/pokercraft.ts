import { isCard } from "@/domain/poker/validate";
import { derivePositions } from "@/domain/poker/context";
import { Draft } from "./draft";
import { rejected, type HandHistoryAdapter } from "./types";

const forcedBets = {
  "small blind": "small_blind",
  "big blind": "big_blind",
  "the ante": "ante",
  ante: "ante",
  straddle: "straddle",
  "dead blind": "dead_blind",
  "missed blind": "dead_blind",
} as const;
const runoutNumbers = { FIRST: 1, SECOND: 2, THIRD: 3 } as const;
const streetNames = { FLOP: "flop", TURN: "turn", RIVER: "river" } as const;
const cards = (value: string) => value.trim().split(/ +/);
const boardLine =
  /^\*\*\* (?:(FIRST|SECOND|THIRD) )?(FLOP|TURN|RIVER) \*\*\* \[([^\]]*)\](?: \[([^\]]*)\])?$/;

export const pokerCraftAdapter: HandHistoryAdapter = {
  name: "pokercraft-nlhe",
  version: "1.5.0",
  identifies: (line) => /^Poker Hand #/.test(line),
  parse(record) {
    const [header, ...lines] = record.lines;
    const match = /^Poker Hand #([\w-]+): (.*)$/.exec(header.text);
    if (!match)
      return rejected(
        "invalid",
        "invalid_header",
        "Expected a PokerCraft hand identifier.",
      );
    const [, id, description] = match;
    if (!/\bHold'em No Limit\b/.test(description))
      return rejected(
        "unsupported",
        "unsupported_variant",
        "Expected a PokerCraft No-Limit Hold’em hand.",
      );
    const meta =
      /^(?:(Tournament #[\w-]+), .*?\s)?Hold'em No Limit \(([^()]*(?:\([^()]+\))?)\)(?: -\s*(.*))?$/.exec(
        description,
      );
    if (!meta)
      return rejected(
        "invalid",
        "invalid_header",
        "The stakes, tournament or timestamp header is malformed.",
      );
    const [, tournament, level, timestamp] = meta;
    const stakes =
      /^(?:Level [\w-]+ - )?([^()\s]+)\s*\/\s*([^()\s]+)(?:\(([^()\s]+)\)|\s+ante\s+([^()\s]+))?(?:\s+([A-Z]{3}))?$/.exec(
        level,
      );
    if (!stakes)
      return rejected(
        "invalid",
        "invalid_stakes",
        "Expected small and big blinds in the header.",
      );
    const [, sb, bb, inlineAnte, writtenAnte, currency] = stakes;
    const draft = new Draft(record, "pokercraft", id);
    if (tournament) {
      draft.tournamentId = tournament.slice("Tournament #".length);
      draft.unit = { kind: "chips", tournamentId: draft.tournamentId };
    } else {
      const symbols: Readonly<Record<string, string>> = {
        $: "USD",
        "€": "EUR",
        "£": "GBP",
      };
      const code = currency ?? symbols[sb[0]] ?? symbols[bb[0]];
      if (code) draft.unit = { kind: "currency", currency: code, scale: 2 };
      else
        draft.issue(
          header,
          "unknown_currency",
          "Cash stakes have no supported currency marker.",
          "warning",
        );
    }
    if (draft.unit) {
      draft.smallBlind = draft.amount(sb, header);
      draft.bigBlind = draft.amount(bb, header);
      draft.ante = draft.amount(inlineAnte ?? writtenAnte, header);
    }
    draft.time(timestamp, header);

    let holeSection = false;
    const lastBoard = lines.findLast((line) =>
      boardLine.test(line.text.trim()),
    );
    for (const line of lines) {
      const text = line.text.trim();
      if (!text) continue;
      const table =
        /^Table '(.+)' (\d{1,2})-max(?: Seat #(\d{1,2}) is the button)?$/.exec(
          text,
        );
      const seatLine =
        /^Seat (\d{1,2}): (.+) \(([^()]*) in chips\)(?: (is sitting out|sitting out))?$/.exec(
          text,
        );
      const dealt = /^Dealt to ([^[\]]+?)(?: \[([^\]]*)\])?$/.exec(text);
      const board = boardLine.exec(text);
      const returned = /^Uncalled bet \(([^()]+)\) returned to (.+)$/.exec(
        text,
      );
      const collect =
        /^(.+?) collected (\S+) from (?:(main pot|side pot(?:-\d{1,2})?)|pot)(?: \((FIRST|SECOND|THIRD)\))?$/.exec(
          text,
        );
      const total =
        /^Total pot (\S+)(?: \| Rake (\S+))?(?: \| Fees? (\S+))?$/.exec(text);
      const cashTotal = !tournament
        ? /^Total pot (\S+) \| Rake (\S+) \| Jackpot (\S+) \| Bingo (\S+) \| Fortune (\S+) \| Tax (\S+)$/.exec(
            text,
          )
        : null;
      const settlementTotal = cashTotal ?? total;
      const summaryBoard =
        /^(?:(FIRST|SECOND|THIRD) )?Board \[([^\]]+)\]$/.exec(text);
      const showdown =
        /^\*\*\* (?:(FIRST|SECOND|THIRD) )?(?:SHOW DOWN|SHOWDOWN) \*\*\*$/.exec(
          text,
        );
      if (table) {
        if (draft.capacity !== null)
          draft.issue(
            line,
            "duplicate_table",
            "Table metadata occurs more than once.",
          );
        draft.table = table[1];
        draft.capacity = Number(table[2]);
        draft.button = table[3] ? Number(table[3]) : null;
      } else if (seatLine && !draft.summary) {
        draft.seat(
          Number(seatLine[1]),
          seatLine[2],
          draft.unit ? draft.amount(seatLine[3], line) : null,
          seatLine[4] ? false : null,
          line,
        );
      } else if (
        dealt &&
        !draft.summary &&
        draft.street === "preflop" &&
        (holeSection ||
          (dealt[2] !== undefined &&
            draft.events.every((event) => event.kind === "post")))
      ) {
        const seat = draft.actor(dealt[1], line);
        if (seat !== null) {
          const observed = dealt[2]?.trim();
          const tokens = observed ? cards(observed) : [];
          if (tokens.length === 2 && tokens.some(isCard)) {
            if (draft.hero !== null && draft.hero !== seat)
              draft.issue(
                line,
                "conflicting_hero",
                "More than one dealt-to line reveals hole cards. Check the recorded hero.",
              );
            draft.hero = seat;
          }
          if (tokens.length) draft.hole(seat, tokens, line, null);
          else draft.dealt(seat);
        }
      } else if (board) {
        holeSection = false;
        const [, runout, street, first, second] = board;
        draft.deal(
          streetNames[street as keyof typeof streetNames],
          runoutNumbers[runout as keyof typeof runoutNumbers] ?? 0,
          cards(second ?? first),
          second === undefined ? [] : cards(first),
          line,
        );
      } else if (text === "*** HOLE CARDS ***") {
        holeSection = true;
        if (draft.street !== "preflop")
          draft.issue(
            line,
            "invalid_street_order",
            "Hole-card section starts after preflop.",
          );
      } else if (showdown) {
        holeSection = false;
        // A per-board heading can occur before the next board is dealt.
        if (!showdown[1]) draft.street = "showdown";
      } else if (/^Hand was run (?:2|3|two|three) times\.?$/i.test(text)) {
        // Deal and award lines supply the runout evidence.
      } else if (text === "*** SUMMARY ***") {
        if (draft.summary)
          draft.issue(
            line,
            "duplicate_summary",
            "Summary appears more than once.",
          );
        draft.summary = true;
      } else if (returned) {
        const seat = draft.actor(returned[2], line);
        if (seat !== null)
          draft.event(
            { kind: "return", seat, amount: draft.amount(returned[1], line) },
            line,
          );
      } else if (collect) {
        const [, name, amount, pot, runout] = collect;
        const seat = draft.actor(name, line);
        const index = !pot
          ? null
          : pot === "main pot"
            ? 0
            : Number(pot.split("-")[1] ?? 1);
        if (seat !== null)
          draft.award(
            seat,
            index,
            runoutNumbers[runout as keyof typeof runoutNumbers] ?? 0,
            draft.amount(amount, line),
            line,
          );
      } else if (settlementTotal) {
        if (draft.settlement.total !== null)
          draft.issue(
            line,
            "duplicate_total",
            "Gross pot appears more than once.",
          );
        const [, gross, rake, fees, ...other] = settlementTotal;
        draft.settlement.total = draft.amount(gross, line);
        draft.settlement.rake = draft.amount(rake, line);
        if (
          cashTotal &&
          other.some((amount) => draft.amount(amount, line) !== 0n)
        )
          draft.gap(
            line,
            "Nonzero Bingo, Fortune or Tax requires supported settlement semantics.",
          );
        else draft.settlement.fees = draft.amount(fees, line);
      } else if (summaryBoard && draft.summary) {
        draft.summaryBoard(
          cards(summaryBoard[2]),
          line,
          runoutNumbers[summaryBoard[1] as keyof typeof runoutNumbers] ?? 0,
        );
      } else if (
        draft.summary &&
        /^Seat \d{1,2}: .+ (?:folded|mucked|showed|collected|won|lost|did not bet|sat out)/.test(
          text,
        )
      ) {
        // Repeated summaries stay in the raw record without adding actions or payouts.
      } else {
        holeSection = false;
        parseAction(
          draft,
          line,
          text,
          lastBoard !== undefined && lastBoard.byteFrom > line.byteFrom,
        );
      }
      if (draft.summary && (board || returned || dealt || showdown))
        draft.issue(
          line,
          "invalid_action_phase",
          "A betting or card observation occurs after the summary.",
        );
    }
    const result = draft.finish();
    const extra = result.hand?.events.find(
      (event) => event.kind === "post" && event.forcedBet === "posted_blind",
    );
    if (
      extra &&
      result.hand &&
      result.status !== "invalid" &&
      !derivePositions(result.hand)
    )
      return {
        ...result,
        status: "invalid",
        ledger: null,
        diagnostics: [
          ...result.diagnostics,
          {
            code: "invalid_posted_blind",
            path: extra.source ? "bytes." + extra.source.byteFrom : "hand",
            severity: "error",
            message:
              "The standard blind seats cannot be verified for this extra post.",
          },
        ],
      };
    return result;
  },
};

function parseAction(
  draft: Draft,
  line: Parameters<Draft["gap"]>[0],
  text: string,
  boardToCome: boolean,
) {
  const action = /^(.+?): (.+)$/.exec(text);
  if (!action) {
    draft.gap(
      line,
      "Unsupported PokerCraft line; any affected replay prefix ends here.",
    );
    return;
  }
  const [, name, description] = action;
  const allIn = / and is all-in$/.test(description);
  const verb = description.replace(/ and is all-in$/, "");
  const post =
    /^posts (small blind|big blind|the ante|ante|straddle|dead blind|missed blind) (\S+)$/.exec(
      verb,
    ) ??
    (draft.unit?.kind === "currency" ? /^(straddle) (\S+)$/.exec(verb) : null);
  const raise = /^raises (\S+) to (\S+)$/.exec(verb);
  const pay = /^(calls|bets|is all-in for) (\S+)$/.exec(verb);
  const show = /^shows \[([^\]]+)\](?: \(.+\))?$/.exec(verb);
  const muck = /^(?:mucks(?: hand)?|doesn't show hand)$/.test(verb);
  if (
    !post &&
    !raise &&
    !pay &&
    verb !== "checks" &&
    verb !== "folds" &&
    !show &&
    !muck
  ) {
    draft.gap(
      line,
      /^(?:Chooses to .*? Cashout|Pays Cashout .*)$/i.test(verb)
        ? "PokerCraft cashout affects settlement. This hand stays partial and is excluded from results."
        : "Unsupported PokerCraft action; the affected replay prefix ends here.",
    );
    return;
  }
  if (draft.summary)
    draft.issue(
      line,
      "invalid_action_phase",
      "An action occurs after the summary.",
    );
  const seat = draft.actor(name, line);
  if (seat === null) return;
  if (post) {
    let amount = draft.amount(post[2], line);
    if (verb.startsWith("straddle ")) {
      // The bare PokerCraft straddle gives the live total. A player in the
      // blinds has already posted part of that amount.
      const livePosts = draft.events.filter(
        (event) =>
          event.kind === "post" &&
          event.seat === seat &&
          event.forcedBet !== "ante" &&
          event.forcedBet !== "dead_blind",
      );
      if (
        amount === null ||
        draft.bigBlind === null ||
        amount <= draft.bigBlind ||
        livePosts.some(
          (event) => event.kind !== "post" || event.contributed === null,
        )
      ) {
        draft.gap(
          line,
          "The straddle's incremental contribution could not be verified.",
        );
        return;
      }
      for (const event of livePosts)
        if (event.kind === "post") amount -= event.contributed!;
    }
    if (
      post[1] === "missed blind" &&
      (draft.unit?.kind !== "currency" ||
        amount === null ||
        amount !== draft.smallBlind ||
        allIn)
    ) {
      draft.gap(
        line,
        "The missed blind does not match the supported dead small-blind post.",
      );
      return;
    }
    const blind = forcedBets[post[1] as keyof typeof forcedBets];
    const eligibleExtra =
      blind === "big_blind" &&
      draft.unit?.kind === "currency" &&
      amount !== null &&
      amount === draft.bigBlind &&
      draft.events.some(
        (event) => event.kind === "post" && event.forcedBet === "small_blind",
      ) &&
      draft.events.some(
        (event) => event.kind === "post" && event.forcedBet === "big_blind",
      ) &&
      !draft.events.some(
        (event) =>
          event.kind === "post" &&
          event.seat === seat &&
          event.forcedBet !== "ante" &&
          event.forcedBet !== "dead_blind",
      );
    draft.post(
      seat,
      eligibleExtra ? "posted_blind" : blind,
      amount,
      allIn ? true : null,
      line,
    );
  } else if (raise)
    draft.wager(
      seat,
      "raise",
      null,
      draft.amount(raise[2], line),
      allIn ? true : null,
      line,
      draft.amount(raise[1], line),
    );
  else if (pay)
    draft.wager(
      seat,
      pay[1] === "calls" ? "call" : pay[1] === "bets" ? "bet" : "all_in",
      draft.amount(pay[2], line),
      null,
      allIn || pay[1] === "is all-in for" ? true : null,
      line,
    );
  else if (verb === "checks" || verb === "folds")
    draft.event({ kind: verb === "checks" ? "check" : "fold", seat }, line);
  else if (
    show &&
    !draft.summary &&
    (draft.events.some(
      (event) => event.kind === "fold" && event.seat === seat,
    ) ||
      (boardToCome &&
        draft.street !== "showdown" &&
        draft.events.some((event) => "allIn" in event && event.allIn)))
  ) {
    // Early all-in reveals and cards exposed by a folded player are
    // observations. They do not start showdown or change who contests the pot.
    draft.hole(
      seat,
      cards(show[1]),
      line,
      draft.events.at(-1)?.sequence ?? null,
    );
  } else {
    draft.street = "showdown";
    const sequence = draft.events.length;
    draft.event({ kind: show ? "show" : "muck", seat }, line);
    if (show) draft.hole(seat, cards(show[1]), line, sequence);
  }
}
