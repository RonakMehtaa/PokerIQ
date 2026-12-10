import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHistory } from "@/application/poker/parsing";
import { extractEvidence } from "./evidence";
import { aggregateReport, tallyEvidence } from "./aggregate";
import type { Evidence, Metric, RevisionInput } from "./model";

export function golden(name: string): RevisionInput {
  const bytes = readFileSync(
    new URL(
      `../../../application/poker/parsing/fixtures/${name}.txt`,
      import.meta.url,
    ),
  );
  const record = parseHistory(bytes).records[0];
  if (record.status !== "valid" || !record.hand)
    throw new Error("Expected a valid synthetic hand " + name);
  return {
    id: name,
    hand: record.hand,
    coverage: "complete_import",
    settlement: record.settlement ?? undefined,
  };
}
const row = (rows: Evidence[], seat: number, metric: Metric) =>
  rows.find((r) => r.seat === seat && r.metric === metric);
function expectCounts(
  rows: Evidence[],
  seat: number,
  metric: Metric,
  n: bigint,
  d: bigint,
  opp = d,
) {
  expect(row(rows, seat, metric)).toMatchObject({
    numerator: n,
    denominator: d,
    opportunities: opp,
  });
}

describe("core statistics golden fixtures", () => {
  it("counts a walk without giving the big blind a voluntary opportunity", () => {
    const rows = extractEvidence(golden("walk"));
    expectCounts(rows, 2, "hands", 1n, 1n);
    expect(row(rows, 2, "vpip")?.reason).toBe("no_voluntary_decision");
    expectCounts(rows, 1, "vpip", 0n, 1n);
    expectCounts(rows, 1, "pfr", 0n, 1n);
    expectCounts(rows, 2, "net", 50n, 1n);
    expectCounts(rows, 2, "returns", 50n, 1n);
    expectCounts(rows, 2, "contributions", 100n, 1n);
    expectCounts(rows, 2, "awards", 100n, 1n);
  });
  it("separates full opening, third and fourth wagers and the fold-to cohort", () => {
    const rows = extractEvidence(golden("four-bet"));
    expectCounts(rows, 1, "pfr", 1n, 1n);
    expectCounts(rows, 2, "three_bet", 1n, 1n);
    expectCounts(rows, 1, "four_bet", 1n, 1n);
    expectCounts(rows, 1, "fold_to_three_bet_opener", 0n, 1n);
    expect(row(rows, 2, "fold_to_three_bet")?.reason).toBe(
      "did_not_face_three_bet",
    );
    expectCounts(rows, 1, "net", 700n, 1n);
  });
  it("distinguishes cold 4-bets and excludes an opener whose faced price was superseded", () => {
    const text = [
      "PokerIQ/1|cold|NLHE|cash|USD|2",
      "TABLE|Original room|3|1",
      "TIME|2026-01-14T20:00:00Z",
      "STAKES|0.50|1.00|?",
      "SEAT|1|Button|100|yes",
      "SEAT|2|Small|100|yes",
      "SEAT|3|Big|100|yes",
      "POST|Small|small_blind|0.50|no",
      "POST|Big|big_blind|1|no",
      "ACT|Button|raise|3|3|no",
      "ACT|Small|raise|7.50|8|no",
      "ACT|Big|raise|19|20|no",
      "ACT|Button|fold",
      "ACT|Small|fold",
      "RETURN|Big|12",
      "AWARD|Big|0|0|19",
      "RESULT|19|0|0",
    ]
      .map((line) => line.replaceAll("|", "\t"))
      .join("\n");
    const [record] = parseHistory(Buffer.from(text)).records;
    expect(record.status).toBe("valid");
    const rows = extractEvidence({
      id: "cold",
      hand: record.hand!,
      coverage: "complete_import",
      settlement: record.settlement ?? undefined,
    });
    expectCounts(rows, 3, "cold_four_bet", 1n, 1n);
    expectCounts(rows, 3, "fold_to_three_bet_other", 0n, 1n);
    expect(row(rows, 1, "fold_to_three_bet_opener")?.reason).toBe(
      "did_not_face_three_bet",
    );
  });
  it("excludes forced straddles from VPIP and rejects unsupported raise rules", () => {
    const walk = golden("walk");
    const events = walk.hand.events.map((e) =>
      e.kind === "post" && e.forcedBet === "big_blind"
        ? { ...e, forcedBet: "straddle" as const }
        : e,
    );
    const rows = extractEvidence({ ...walk, hand: { ...walk.hand, events } });
    expect(row(rows, 2, "vpip")?.numerator).toBe(0n);
    expect(row(rows, 1, "three_bet")?.reason).toBe("unsupported_forced_bet");
  });
  it("counts limpers, excludes checks from aggression and handles a split pot", () => {
    const rows = extractEvidence(golden("nine-max"));
    expectCounts(rows, 1, "vpip", 1n, 1n);
    expectCounts(rows, 2, "vpip", 1n, 1n);
    expectCounts(rows, 3, "vpip", 0n, 1n);
    expect(row(rows, 3, "afq")?.reason).toBe("no_postflop_action");
    expectCounts(rows, 1, "net", 50n, 1n);
    expectCounts(rows, 2, "net", 50n, 1n);
    expectCounts(rows, 3, "net", -100n, 1n);
    expect(
      rows.filter((r) => r.metric === "hands" && r.qualified),
    ).toHaveLength(9);
  });
  it("counts short raises for PFR but not full raise levels and distinguishes all-in calls", () => {
    const rows = extractEvidence(golden("tournament-runouts"));
    expectCounts(rows, 2, "pfr", 1n, 1n);
    expectCounts(rows, 2, "three_bet", 0n, 1n);
    expect(row(rows, 1, "three_bet")?.reason).toBe(
      "no_legal_raise_opportunity",
    );
    expectCounts(rows, 1, "af_flop", 0n, 1n, 1n);
    expectCounts(rows, 3, "af_flop", 1n, 0n, 1n);
    expectCounts(rows, 2, "net", 600n, 1n);
    expect(row(rows, 4, "hands")?.reason).toBe("not_dealt_in");
    expect(row(rows, 2, "bb100")?.reason).toBe("tournament_chip_unit");
  });
  it("recognizes a full re-raise after cumulative short raises reopen betting", () => {
    const rows = extractEvidence(golden("reopened"));
    expectCounts(rows, 4, "three_bet", 1n, 1n);
    expectCounts(rows, 2, "three_bet", 0n, 1n);
    expectCounts(rows, 3, "three_bet", 0n, 1n);
    expectCounts(rows, 1, "fold_to_three_bet_other", 1n, 1n);
  });
  it("keeps a positive partial VPIP without guessing a missing decision", () => {
    const complete = golden("six-max");
    const hand = {
      ...complete.hand,
      status: "partial" as const,
      events: complete.hand.events.slice(0, 7),
      cards: complete.hand.cards.filter(
        (c) => c.firstObservedAt === null || c.firstObservedAt < 7,
      ),
    };
    const rows = extractEvidence({
      ...complete,
      hand,
      coverage: "partial_import",
      uncertainFrom: 2,
    });
    expect(row(rows, 4, "vpip")?.reason).toBe("preflop_indeterminate");
    const decision = complete.hand.events.find((e) => e.kind === "raise")!;
    const paid = { ...decision, contributed: 300n };
    const positive = extractEvidence({
      ...complete,
      hand: { ...hand, events: [paid], cards: [], pots: [] },
      coverage: "partial_import",
      uncertainFrom: 0,
    });
    expectCounts(positive, 1, "vpip", 1n, 1n);
    expect(row(positive, 1, "three_bet")?.reason).toBe("preflop_indeterminate");
  });
  it("reconciles returned wagers and fees without subtracting rake twice", () => {
    const rows = extractEvidence(golden("six-max"));
    expectCounts(rows, 1, "af", 1n, 0n, 1n);
    expectCounts(rows, 3, "afq", 0n, 1n, 1n);
    expectCounts(rows, 1, "contributions", 700n, 1n);
    expectCounts(rows, 1, "returns", 400n, 1n);
    expectCounts(rows, 1, "net", 320n, 1n);
  });
  it("returns the same exact mixed-stake result regardless of aggregation order", () => {
    const input = golden("six-max"),
      cash = extractEvidence(input);
    const rows = [
      ...cash
        .filter((x) => x.metric === "bb100" && x.seat === 1)
        .map((x) => tallyEvidence(x, "USD:2", 100n)),
      ...cash
        .filter((x) => x.metric === "bb100" && x.seat === 1)
        .map((x) => tallyEvidence({ ...x, numerator: -100n }, "USD:2", 300n)),
      ...extractEvidence(golden("walk"))
        .filter((x) => x.metric === "bb100" && x.seat === 2)
        .map((x) => tallyEvidence(x, "CAD:2", 100n)),
    ];
    const sample = {
      recorded: "3",
      selected: "3",
      pending: "0",
      failed: "0",
      coverage: [],
      units: [
        { unit: "USD:2", selected: "2", pending: "0", failed: "0" },
        { unit: "CAD:2", selected: "1", pending: "0", failed: "0" },
      ],
    };
    const results = aggregateReport({ ...sample, tallies: rows });
    expect(results).toEqual(
      aggregateReport({ ...sample, tallies: [...rows].reverse() }),
    );
    expect(
      results.find((r) => r.metric === "bb100" && r.unit === "USD:2")?.value,
    ).toEqual({ numerator: 430n, denominator: 3n });
    expect(
      results.find((r) => r.metric === "bb100" && r.unit === "CAD:2")?.value,
    ).toEqual({ numerator: 50n, denominator: 1n });
    expect(results.find((r) => r.metric === "af")?.value).toBeNull();
  });
});
