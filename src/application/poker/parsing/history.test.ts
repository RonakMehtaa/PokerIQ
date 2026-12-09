import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  derivePositions,
  effectiveStack,
  effectiveStackAt,
  playersAtStreet,
} from "@/domain/poker/context";
import { exactAmount } from "./draft";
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
    expect(record.status).toBe("partial");
    expect(record.hand?.occurredAt).toBeNull();
    expect(record.metadata?.sourceTimestamp).toBe("2026/01/14 19:00:00");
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
