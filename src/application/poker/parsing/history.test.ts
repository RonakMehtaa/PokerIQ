import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  derivePositions,
  effectiveStack,
  effectiveStackAt,
  playersAtStreet,
} from "@/domain/poker/context";
import { exactAmount } from "./draft";
import { acceptanceHistory } from "./fixtures/acceptance";
import { extractEvidence } from "@/domain/poker/statistics/evidence";
import { extractAdvancedEvidence } from "@/domain/poker/statistics/advanced-evidence";
import { historyLimits, parseHistory, serializeHistoryValue } from "./index";

const fixture = (name: string) =>
  readFileSync(new URL("./fixtures/" + name + ".txt", import.meta.url), "utf8");
const encode = (text: string) => new TextEncoder().encode(text);
const parse = (text: string) => parseHistory(encode(text)).records[0];
function valid(text: string) {
  const record = parse(text);
  expect(record.diagnostics).toEqual([]);
  expect(record.status).toBe("valid");
  if (!record.hand || !record.ledger || !record.metadata)
    throw new Error("Expected a canonical record.");
  return {
    ...record,
    hand: record.hand,
    ledger: record.ledger,
    metadata: record.metadata,
  };
}

describe("PokerCraft synthetic regressions", () => {
  it("credits a separate posted blind without moving the standard BB", () => {
    const text = fixture("six-max")
      .replace(
        "Birch: posts big blind $1.00",
        "Birch: posts big blind $1.00\nAsh: posts big blind $1.00",
      )
      .replace("Ash: folds", "Ash: checks")
      .replace("Birch: calls $2.00", "Birch: calls $2.00\nAsh: folds")
      .replace("collected $6.20", "collected $7.20")
      .replace("Total pot $6.50", "Total pot $7.50");
    const { hand, ledger } = valid(text);
    expect(hand.events[2]).toMatchObject({
      kind: "post",
      forcedBet: "posted_blind",
      contributed: 100n,
      seat: 4,
    });
    expect(derivePositions(hand)?.get(3)).toBe("BB");
    expect(derivePositions(hand)?.get(4)).toBe("UTG");
    expect(ledger.net?.get(1)).toBe(420n);
    expect(ledger.net?.get(4)).toBe(-100n);
    const wrongAmount = parse(
      text.replace("Ash: posts big blind $1.00", "Ash: posts big blind $1.50"),
    );
    expect(wrongAmount.status).toBe("invalid");
    const repeatedRegularBlind = parse(
      text.replace("Ash: posts big blind", "Birch: posts big blind"),
    );
    expect(repeatedRegularBlind.status).toBe("invalid");
  });

  it("credits multiple live posts and a separate dead missed blind", () => {
    const text = fixture("six-max")
      .replace(
        "Birch: posts big blind $1.00",
        "Birch: posts big blind $1.00\nAsh: posts missed blind $0.50\nAsh: posts big blind $1.00\nWillow: posts big blind $1.00",
      )
      .replace("collected $6.20", "collected $8.70")
      .replace("Total pot $6.50", "Total pot $9.00");
    const { hand, ledger } = valid(text);
    expect(hand.events.slice(2, 5)).toMatchObject([
      { seat: 4, forcedBet: "dead_blind", contributed: 50n },
      { seat: 4, forcedBet: "posted_blind", contributed: 100n },
      { seat: 5, forcedBet: "posted_blind", contributed: 100n },
    ]);
    expect(derivePositions(hand)?.get(3)).toBe("BB");
    expect(ledger.net?.get(4)).toBe(-150n);
    expect(ledger.net?.get(5)).toBe(-100n);
    expect(
      parse(
        text.replace(
          "Ash: posts missed blind $0.50",
          "Ash: posts missed blind $0.75",
        ),
      ).status,
    ).not.toBe("valid");
    expect(
      parse(text.replace("Willow: posts big blind", "Ash: posts big blind"))
        .status,
    ).toBe("invalid");
  });

  it("recognizes the bare cash straddle and keeps its exact amount", () => {
    const text = fixture("six-max")
      .replace(
        "Birch: posts big blind $1.00",
        "Birch: posts big blind $1.00\nAsh: straddle $2.00",
      )
      .replace("raises $2.00 to $3.00", "raises $1.00 to $3.00")
      .replace("collected $6.20", "collected $8.20")
      .replace("Total pot $6.50", "Total pot $8.50");
    const { hand, ledger } = valid(text);
    expect(hand.events[2]).toMatchObject({
      seat: 4,
      forcedBet: "straddle",
      contributed: 200n,
    });
    expect(ledger.net?.get(4)).toBe(-200n);
  });

  it("subtracts the already posted big blind from that seat's bare straddle", () => {
    const text = fixture("six-max")
      .replace(
        "Birch: posts big blind $1.00",
        "Birch: posts big blind $1.00\nBirch: straddle $2.00",
      )
      .replace("raises $2.00 to $3.00", "raises $1.00 to $3.00")
      .replace("Birch: calls $2.00", "Birch: calls $1.00");
    const { hand, ledger } = valid(text);
    expect(hand.events[2]).toMatchObject({
      seat: 3,
      forcedBet: "straddle",
      contributed: 100n,
    });
    expect(ledger.net?.get(1)).toBe(320n);
  });

  it("keeps numbered showdown headings and the run summary out of the event sequence", () => {
    const text = fixture("tournament-runouts");
    const result = valid(
      text
        .replace(
          "*** SECOND TURN ***",
          "*** FIRST SHOWDOWN ***\n*** SECOND TURN ***",
        )
        .replace(
          "*** SHOW DOWN ***",
          "*** SECOND SHOWDOWN ***\n*** SHOW DOWN ***",
        )
        .replace("*** SUMMARY ***", "Hand was run 2 times\n*** SUMMARY ***"),
    );
    expect(result.hand.events).toEqual(
      valid(text).hand.events.map((event, i) => ({
        ...event,
        source: result.hand.events[i].source,
      })),
    );
    expect(result.ledger.net).toEqual(valid(text).ledger.net);
  });

  it("keeps unresolved cashout settlement partial", () => {
    const result = parse(
      fixture("six-max").replace(
        "Cedar collected",
        "Cedar: Pays Cashout Fee ($0.15)\nCedar collected",
      ),
    );
    expect(result.status).toBe("partial");
    expect(result.ledger?.net).toBeNull();
    expect(
      result.diagnostics.some((issue) =>
        issue.message.includes("cashout affects settlement"),
      ),
    ).toBe(true);
  });

  it("records a preflop all-in reveal without moving the betting ledger to showdown", () => {
    const { hand, ledger } =
      valid(`Poker Hand #SYN-early-reveal: Hold'em No Limit ($0.50/$1.00) - 2026/01/01 00:00:00 UTC
Table 'Practice' 3-max Seat #3 is the button
Seat 1: Iris ($10.00 in chips)
Seat 2: Rowan ($10.00 in chips)
Seat 3: Linden ($10.00 in chips)
Iris: posts small blind $0.50
Rowan: posts big blind $1.00
*** HOLE CARDS ***
Dealt to Iris [As Ah]
Linden: folds
Iris: raises $9.00 to $10.00 and is all-in
Rowan: calls $9.00 and is all-in
Iris: shows [As Ah]
Rowan: shows [Kd Kc]
*** FLOP *** [2c 3d 7h]
*** TURN *** [2c 3d 7h] [8s]
*** RIVER *** [2c 3d 7h 8s] [Jc]
Linden: shows [4c 4h]
*** SHOWDOWN ***
Iris collected $20.00 from pot
*** SUMMARY ***
Total pot $20.00 | Rake $0.00 | Jackpot $0.00 | Bingo $0.00 | Fortune $0.00 | Tax $0.00`);
    expect(
      hand.events
        .filter((event) => event.kind === "deal")
        .map((event) => event.street),
    ).toEqual(["flop", "turn", "river"]);
    expect(
      hand.cards.filter((card) => card.location === "hole" && card.seat === 2),
    ).toMatchObject([
      { card: "Kd", firstObservedAt: 4 },
      { card: "Kc", firstObservedAt: 4 },
    ]);
    expect(
      hand.cards.filter((card) => card.location === "hole" && card.seat === 3),
    ).toMatchObject([{ card: "4c" }, { card: "4h" }]);
    expect(ledger.net?.get(3)).toBe(0n);
    expect(ledger.net?.get(1)).toBe(1000n);
  });

  it("reconciles an undated cash hand with a parenthesized ante and jackpot deduction", () => {
    const text = fixture("six-max")
      .replace(
        "$1.00) - 2026/01/14 19:00:00 -0500",
        "$1.00($0.05)) - 2026/01/14 19:00:00",
      )
      .replace(
        "Maple: posts small blind",
        [
          ...["Cedar", "Maple", "Birch", "Ash", "Willow", "Fir"].map(
            (alias) => `${alias}: posts the ante $0.05`,
          ),
          "Maple: posts small blind",
        ].join("\n"),
      )
      .replace("Cedar collected $6.20", "Cedar collected $6.50")
      .replace(
        "Total pot $6.50 | Rake $0.25 | Fees $0.05",
        "Total pot $6.80 | Rake $0.25 | Jackpot $0.05 | Bingo $0.00 | Fortune $0.00 | Tax $0.00",
      );
    const record = parse(text);
    expect(record.status).toBe("valid");
    expect(record.diagnostics.map((issue) => issue.code)).toEqual([
      "unknown_timezone",
    ]);
    expect(record.hand).toMatchObject({ ante: 5n, occurredAt: null });
    expect(record.hand?.pots[0]).toMatchObject({ gross: 680n, fees: 5n });
    expect(record.ledger?.net?.get(1)).toBe(345n);
    const unsupported = parse(text.replace("Bingo $0.00", "Bingo $0.01"));
    expect(unsupported.status).toBe("partial");
    expect(unsupported.ledger?.net).toBeNull();
  });

  it("preserves six-max metadata, unknown hole cards, exact contributions and a flop return", () => {
    const { hand, ledger, metadata } = valid(fixture("six-max"));
    expect(metadata.table).toBe("Érable");
    expect(hand).toMatchObject({
      nativeId: "SYN-six",
      capacity: 6,
      heroSeat: 1,
      buttonSeat: 1,
      unit: { kind: "currency", currency: "USD", scale: 2 },
      occurredAt: "2026-01-15T00:00:00.000Z",
      sourceTimezone: "-0500",
      sourceOffsetMinutes: -300,
    });
    expect(derivePositions(hand)?.get(4)).toBe("UTG");
    expect(effectiveStack(hand, 1, 3)).toBe(10_000n);
    const raise = ledger.actions.find(
      (action) => action.event.kind === "raise",
    );
    expect(raise).toMatchObject({
      event: { raiseTo: 300n, contributed: null },
      contribution: 300n,
      before: { pot: 150n },
      after: { pot: 450n },
    });
    expect(raise?.after.players?.get(1)?.remaining).toBe(9700n);
    expect(raise && effectiveStackAt(raise.after, 1, 3)).toBe(9700n);
    expect(hand.pots[0]).toMatchObject({
      index: 0,
      gross: 650n,
      rake: 25n,
      fees: 5n,
      awards: [{ seat: 1, amount: 620n, runout: 0 }],
    });
    expect(ledger.lastPreflopAggressor).toBe(1);
    expect(playersAtStreet(hand, ledger, "flop")).toEqual([1, 3]);
    expect(hand.cards.filter((card) => card.location === "hole")).toHaveLength(
      2,
    );
    expect(ledger.final.pot).toBe(650n);
    expect(ledger.net?.get(1)).toBe(320n);
    expect([...(ledger.net?.values() ?? [])].reduce((a, b) => a + b, 0n)).toBe(
      -30n,
    );
  });

  it("reconciles a nine-handed limped multiway hand with a split pot and a muck", () => {
    const { hand, ledger } = valid(fixture("nine-max"));
    expect(derivePositions(hand)?.get(6)).toBe("MP");
    expect(ledger.lastPreflopAggressor).toBeNull();
    expect(playersAtStreet(hand, ledger, "river")).toEqual([1, 2, 3]);
    expect(hand.events.at(-2)).toMatchObject({ kind: "muck", seat: 3 });
    expect(ledger.pots).toEqual([{ gross: 300n, eligibleSeats: [1, 2, 3] }]);
    expect([...(ledger.net ?? [])]).toEqual([
      [1, 50n],
      [2, 50n],
      [3, -100n],
      [4, 0n],
      [5, 0n],
      [6, 0n],
      [7, 0n],
      [8, 0n],
      [9, 0n],
    ]);
  });

  it("keeps antes out of the street price and reconciles separate runouts and pots", () => {
    const { hand, ledger } = valid(fixture("tournament-runouts"));
    expect(hand).toMatchObject({
      ante: 10n,
      runouts: 2,
      unit: { kind: "chips", tournamentId: "SYN-7" },
    });
    expect(hand.seats[3].dealtIn).toBe(false);
    expect(hand.cards.filter((card) => card.location === "board")).toHaveLength(
      7,
    );
    expect(ledger.actions[6]).toMatchObject({
      toCall: 200n,
      fullRaise: false,
      contribution: 240n,
    });
    expect(ledger.actions[8]).toMatchObject({ canRaise: false, toCall: 40n });
    expect(ledger.pots).toEqual([
      { gross: 900n, eligibleSeats: [1, 2, 3] },
      { gross: 1400n, eligibleSeats: [1, 3] },
    ]);
    expect([...(ledger.net ?? [])]).toEqual([
      [1, -300n],
      [2, 600n],
      [3, -300n],
      [4, 0n],
    ]);
    expect(ledger.final.players?.get(2)?.remaining).toBe(0n);
  });
});

describe("PokerIQ interchange and betting replay", () => {
  it("handles heads-up button/small blind and preflop walk accounting", () => {
    const { hand, ledger } = valid(fixture("walk"));
    expect([...(derivePositions(hand) ?? [])]).toEqual([
      [1, "BTN_SB"],
      [2, "BB"],
    ]);
    expect(ledger.final.pot).toBe(100n);
    expect([...(ledger.net ?? [])]).toEqual([
      [1, -50n],
      [2, 50n],
    ]);
  });

  it("tracks chronological full raises and uncapped exact return in a four-bet hand", () => {
    const { ledger } = valid(fixture("four-bet"));
    expect(
      ledger.actions
        .filter((action) => action.fullRaise)
        .map((action) => action.after.minimumFullRaise),
    ).toEqual([200n, 400n, 900n]);
    expect(ledger.actions.at(-1)).toMatchObject({
      event: { kind: "return", amount: 900n },
      before: { pot: 2300n },
      after: { pot: 1400n },
    });
    expect(ledger.lastPreflopAggressor).toBe(1);
  });

  it("reopens on cumulative short all-ins while keeping the last full raise minimum", () => {
    const { ledger } = valid(fixture("reopened"));
    expect(ledger.actions[4]).toMatchObject({ fullRaise: false });
    expect(ledger.actions[5]).toMatchObject({ fullRaise: false });
    expect(ledger.actions[6]).toMatchObject({
      canRaise: true,
      fullRaise: true,
      before: { currentBet: 500n, minimumFullRaise: 200n },
    });
    expect(ledger.pots).toEqual([
      { gross: 1350n, eligibleSeats: [2, 3, 4] },
      { gross: 300n, eligibleSeats: [3, 4] },
    ]);
    expect([...(ledger.net ?? [])]).toEqual([
      [1, -300n],
      [2, 1000n],
      [3, -500n],
      [4, -200n],
    ]);
  });

  it("converts amounts exactly and rejects fractional chips and inconsistent decimal scale", () => {
    expect(
      exactAmount("90,071,992,547,409.93", {
        kind: "currency",
        currency: "USD",
        scale: 2,
      }),
    ).toBe(9_007_199_254_740_993n);
    expect(() =>
      exactAmount("0.001", { kind: "currency", currency: "USD", scale: 2 }),
    ).toThrow();
    expect(() =>
      exactAmount("12.1", { kind: "chips", tournamentId: "t" }),
    ).toThrow();
    expect(() =>
      exactAmount("3,24", { kind: "chips", tournamentId: "t" }),
    ).toThrow();
  });
});

describe("batch isolation and diagnostics", () => {
  it("preserves byte spans across CRLF, UTF-8 and a BOM with deterministic serialization", () => {
    const parts = [
      fixture("six-max").replaceAll("\n", "\r\n"),
      fixture("walk"),
      fixture("four-bet").replace("One\traise\t2.50", "One\traise\t2.00"),
      fixture("nine-max"),
    ];
    const input = encode("\uFEFF" + parts.join(""));
    const run = parseHistory(input);
    expect(run.records.map((record) => record.status)).toEqual([
      "valid",
      "valid",
      "invalid",
      "valid",
    ]);
    expect(run.records[2].diagnostics.map((issue) => issue.code)).toContain(
      "invalid_contribution",
    );
    let offset = 0;
    for (const [index, record] of run.records.entries()) {
      const original = encode((index === 0 ? "\uFEFF" : "") + parts[index]);
      expect(record.source.location).toMatchObject({
        byteFrom: offset,
        byteTo: offset + original.length,
      });
      expect(record.source.raw).toEqual(original);
      offset += original.length;
    }
    expect(serializeHistoryValue(run)).toBe(
      serializeHistoryValue(parseHistory(input)),
    );
    expect(serializeHistoryValue(run.records[0].hand)).toContain(
      '"startingStack":"10000"',
    );
  });

  it("keeps incomplete prefixes and stops exact replay after unrecognized action evidence", () => {
    const missing = parse(fixture("six-max").split("*** SUMMARY ***")[0]);
    expect(missing.status).toBe("partial");
    expect(missing.hand?.status).toBe("incomplete");
    expect(missing.ledger?.net).toBeNull();
    const gap = parse(
      fixture("six-max").replace("Willow: folds", "Willow: mystery action"),
    );
    expect(gap.status).toBe("partial");
    expect(gap.ledger?.actions[2].after.pot).toBe(150n);
    expect(gap.ledger?.final.pot).toBeNull();
  });

  it.each([
    ["invalid_card", "[As Qs]", "[Xs Qs]", "six-max"],
    ["duplicate_card", "[2h 7c Jd]", "[As 7c Jd]", "six-max"],
    ["duplicate_card", "[5d]", "[3c]", "tournament-runouts"],
    ["invalid_seat", "Birch: checks", "Unknown: checks", "six-max"],
    ["duplicate_seat", "Seat 6:", "Seat 5:", "six-max"],
    [
      "out_of_turn",
      "Ash: folds\nWillow: folds",
      "Willow: folds\nAsh: folds",
      "six-max",
    ],
    [
      "invalid_raise",
      "Alder: calls 40",
      "Alder: raises 200 to 490",
      "tournament-runouts",
    ],
    ["inconsistent_pot_total", "Total pot $6.50", "Total pot $6.60", "six-max"],
    ["inconsistent_awards", "collected $6.20", "collected $6.10", "six-max"],
    [
      "invalid_eligibility",
      "1350\t0\t0\t2,3,4",
      "1350\t0\t0\t1,2,3,4",
      "reopened",
    ],
    [
      "invalid_board_progression",
      "FIRST TURN",
      "FIRST RIVER",
      "tournament-runouts",
    ],
  ])("reports %s for a changed %s line", (code, from, to, name) => {
    const record = parse(fixture(name).replace(from, to));
    expect(record.status).toBe("invalid");
    expect(record.diagnostics.map((issue) => issue.code)).toContain(code);
  });

  it("rejects a complete contested hand without a dealt river", () => {
    const missing = fixture("reopened").replace("DEAL\triver\t0\t6d\n", "");
    expect(parse(missing).diagnostics.map((issue) => issue.code)).toContain(
      "incomplete_board",
    );
  });

  it("retains ambiguous local time without inventing a UTC instant", () => {
    const record = parse(fixture("six-max").replace(" -0500", ""));
    expect(record.status).toBe("valid");
    expect(record.hand?.occurredAt).toBeNull();
    expect(record.metadata?.sourceTimestamp).toBe("2026/01/14 19:00:00");
  });

  it("converts explicit offsets and applies a stated fallback without changing the original text", () => {
    const raw = fixture("six-max");
    const local = raw.replace(" -0500", "");
    const offset = parseHistory(encode(local), undefined, 0, "+05:30")
      .records[0];
    expect(offset.hand).toMatchObject({
      occurredAt: "2026-01-14T13:30:00.000Z",
      sourceTimezone: null,
      sourceOffsetMinutes: 330,
    });
    expect(offset.metadata).toMatchObject({
      sourceTimestamp: "2026/01/14 19:00:00",
      sourceOffsetAssertion: "+05:30",
    });
    const observed = parseHistory(encode(raw), undefined, 0, "+05:30")
      .records[0];
    expect(observed.hand?.occurredAt).toBe("2026-01-15T00:00:00.000Z");
    expect(observed.metadata?.sourceOffsetAssertion).toBeNull();
    expect(parse(raw.replace("01/14", "02/30")).diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "invalid_timestamp" }),
      ]),
    );
  });

  it("returns unsupported formats and variants and contains oversized records", () => {
    expect(parse("unknown source\n").status).toBe("unsupported");
    expect(
      parse(fixture("six-max").replace("Hold'em No Limit", "Omaha Pot Limit"))
        .diagnostics[0].code,
    ).toBe("unsupported_variant");
    expect(
      parse(fixture("walk").replace("PokerIQ/1", "PokerIQ/2")).diagnostics[0]
        .code,
    ).toBe("unsupported_version");
    const oversized =
      fixture("walk") + "x".repeat(historyLimits.recordBytes) + "\n";
    const run = parseHistory(encode(oversized + fixture("four-bet")));
    expect(run.records.map((record) => record.status)).toEqual([
      "invalid",
      "valid",
    ]);
    expect(run.records[0].diagnostics[0].code).toBe("record_limit");
    expect(
      parseHistory(new Uint8Array(historyLimits.inputBytes + 1)).diagnostics[0]
        .code,
    ).toBe("input_limit");
    expect(parseHistory(Uint8Array.of(0xc0, 0xaf)).diagnostics[0].code).toBe(
      "invalid_utf8",
    );
    const count = parseHistory(
      encode("PokerIQ/2\n".repeat(historyLimits.records + 1)),
    );
    expect(count.records).toHaveLength(historyLimits.records);
    expect(count.diagnostics[0].code).toBe("record_count_limit");
  });
});

describe("M12 independent 38-hand acceptance", () => {
  it("keeps explicit concealed deals without assigning the hero to opponents", () => {
    const original = fixture("six-max");
    const history = original.replace(
      "Dealt to Cedar [As Qs]",
      "Dealt to Ash\nDealt to Birch [?? ??]\nDealt to Cedar [As Qs]",
    );
    const result = valid(history);
    expect(result.hand.heroSeat).toBe(1);
    expect(result.ledger.net?.get(1)).toBe(320n);
    expect(
      result.hand.cards.filter(
        (card) => card.location === "hole" && card.card !== null,
      ),
    ).toHaveLength(2);
    expect(
      parse(history.replace("Dealt to Ash", "Dealt to Cedar [Ah Qs]")).status,
    ).toBe("invalid");
  });

  it("matches hand-by-hand results and independently counted hero observations", () => {
    const { records } = parseHistory(encode(acceptanceHistory()));
    expect(records).toHaveLength(38);
    const results = [
      ...Array<bigint | null>(8).fill(320n),
      ...Array<bigint | null>(8).fill(-50n),
      ...Array<bigint | null>(8).fill(-700n),
      ...Array<bigint | null>(6).fill(50n),
      ...Array<bigint | null>(4).fill(-300n),
      null,
      null,
      null,
      null,
    ];
    const count = {
      vpip: [0n, 0n],
      pfr: [0n, 0n],
      three_bet: [0n, 0n],
      cbet_flop: [0n, 0n],
      wtsd: [0n, 0n],
      wsd: [0n, 0n],
    };
    for (const [index, record] of records.entries()) {
      expect(record.status, `record ${index + 1}`).toBe(
        index < 34 ? "valid" : index < 36 ? "partial" : "invalid",
      );
      if (index >= 36) continue;
      const hand = record.hand!;
      const hero = index >= 16 && index < 24 ? 2 : 1;
      expect(hand.heroSeat, `record ${index + 1}`).toBe(hero);
      expect(derivePositions(hand)?.get(hero)).toBe(
        index >= 8 && index < 16
          ? "BTN_SB"
          : index >= 16 && index < 24
            ? "BB"
            : "BTN",
      );
      expect(record.ledger?.net?.get(hero) ?? null).toBe(results[index]);
      const input = {
        id: hand.id,
        hand,
        settlement: record.settlement ?? undefined,
        coverage: (index < 34 ? "complete_import" : "partial_import") as
          "complete_import" | "partial_import",
      };
      for (const row of [
        ...extractEvidence(input),
        ...extractAdvancedEvidence(input),
      ]) {
        if (
          row.seat !== hero ||
          !row.qualified ||
          !Object.hasOwn(count, row.metric)
        )
          continue;
        const metric = count[row.metric as keyof typeof count];
        metric[0] += row.numerator;
        metric[1] += row.denominator;
      }
    }
    expect(
      records.slice(0, 2).map((record) => record.hand?.occurredAt),
    ).toEqual([null, null]);
    expect(records[0].diagnostics.map((issue) => issue.code)).toContain(
      "unknown_timezone",
    );
    expect(records[1].diagnostics.map((issue) => issue.code)).toContain(
      "missing_timestamp",
    );
    expect(count).toEqual({
      vpip: [28n, 36n],
      pfr: [22n, 36n],
      three_bet: [8n, 8n],
      cbet_flop: [8n, 8n],
      wtsd: [10n, 18n],
      wsd: [10n, 10n],
    });
  });

  it.each([
    [
      "duplicate_standard_blind",
      "Maple: posts small blind $0.50\nMaple: posts small blind $0.50\nBirch: posts big blind $1.00",
    ],
    [
      "same_seat_standard_blinds",
      "Maple: posts small blind $0.50\nMaple: posts big blind $1.00",
    ],
    [
      "standard_blind_order",
      "Birch: posts big blind $1.00\nMaple: posts small blind $0.50",
    ],
    [
      "standard_blind_amount",
      "Maple: posts small blind $0.50\nBirch: posts big blind $2.00",
    ],
  ])("reports %s at a source byte offset", (code, posts) => {
    const record = parse(
      fixture("six-max").replace(
        "Maple: posts small blind $0.50\nBirch: posts big blind $1.00",
        posts,
      ),
    );
    expect(record.status).toBe("invalid");
    expect(
      record.diagnostics.find((issue) => issue.code === code)?.path,
    ).toMatch(/^bytes\.\d+$/);
  });
});
