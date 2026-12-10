import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseHistory } from "@/application/poker/parsing";
import { ranks, suits, type Card } from "../hand";
import {
  extractAdvancedEvidence,
  type AdvancedEvidence,
} from "./advanced-evidence";
import {
  advancedDefinitions,
  advancedKeys,
  advancedVersion,
  type AdvancedMetric,
} from "./advanced-model";
import { aggregateReport, tallyEvidence } from "./aggregate";
import type { RevisionInput } from "./model";
import { startingHand } from "./starting-hand";

function fixture(name: string) {
  return readFileSync(
    new URL(
      `../../../application/poker/parsing/fixtures/${name}.txt`,
      import.meta.url,
    ),
    "utf8",
  );
}

function input(source: string): RevisionInput {
  const [record] = parseHistory(Buffer.from(source)).records;
  expect(record.status, source).toBe("valid");
  return {
    id: "test",
    hand: record.hand!,
    coverage: "complete_import",
    settlement: record.settlement ?? undefined,
  };
}

function counts(
  rows: AdvancedEvidence[],
  seat: number,
  metric: AdvancedMetric,
  n: bigint,
  d: bigint,
) {
  const evidence = rows.filter((r) => r.seat === seat && r.metric === metric);
  expect(evidence.length).toBeGreaterThan(0);
  expect(
    evidence.reduce((sum, r) => sum + r.numerator, 0n),
    metric,
  ).toBe(n);
  expect(
    evidence.reduce((sum, r) => sum + r.denominator, 0n),
    metric,
  ).toBe(d);
}

function six(post: string, pot: string, extra = "") {
  return (
    fixture("six-max").split("*** FLOP ***")[0] +
    extra +
    post +
    "\n*** SUMMARY ***\nTotal pot $" +
    pot +
    " | Rake $0 | Fees $0\n"
  );
}

test("six-max BTN steal, blind defense, continuation bet, and positional dimensions", () => {
  const rows = extractAdvancedEvidence(input(fixture("six-max")));
  counts(rows, 1, "rfi", 1n, 1n);
  counts(rows, 1, "steal_attempt", 1n, 1n);
  counts(rows, 1, "steal_success", 0n, 1n);
  counts(rows, 2, "sb_fold_steal", 1n, 1n);
  counts(rows, 3, "bb_call_steal", 1n, 1n);
  counts(rows, 3, "cold_call", 1n, 1n);
  counts(rows, 1, "cbet_flop", 1n, 1n);
  counts(rows, 3, "donk_flop", 0n, 1n);
  counts(rows, 3, "fold_cbet_flop", 1n, 1n);
  counts(rows, 1, "wwsf", 1n, 1n);
  counts(rows, 1, "wtsd", 0n, 1n);
  expect(
    rows.find((r) => r.seat === 1 && r.metric === "advanced_context")?.context,
  ).toMatchObject({
    pot: "single_raised",
    tableSize: 6,
    flopPlayers: 2,
    flopPosition: "ip",
    starting: "AQs",
    cardCoverage: "known",
    depth: "80to119",
    aggressor: "yes",
  });
  expect(
    rows.find((r) => r.seat === 1 && r.metric === "cbet_flop"),
  ).toMatchObject({
    context: { street: "flop", relative: "ip" },
    sequences: [10],
  });
});

test("walk gives the heads-up button a failed steal opportunity and the big blind no response", () => {
  const rows = extractAdvancedEvidence(input(fixture("walk")));
  counts(rows, 1, "open_limp", 0n, 1n);
  counts(rows, 1, "steal_attempt", 0n, 1n);
  counts(rows, 2, "bb_fold_steal", 0n, 0n);
  counts(rows, 2, "won_no_showdown", 1n, 1n);
  expect(
    rows.find((r) => r.seat === 1 && r.metric === "steal_attempt")?.context,
  ).toMatchObject({ stealPosition: "BTN_SB" });
});

test("successful steal needs a known uncontested preflop close", () => {
  const source =
    fixture("six-max").split("Birch: calls")[0] +
    "Birch: folds\nUncalled bet ($2.00) returned to Cedar\nCedar collected $2.50 from pot\n" +
    "*** SUMMARY ***\nTotal pot $2.50 | Rake $0 | Fees $0\n";
  const rows = extractAdvancedEvidence(input(source));
  counts(rows, 1, "steal_success", 1n, 1n);
  counts(rows, 3, "bb_fold_steal", 1n, 1n);
  counts(rows, 1, "saw_flop", 0n, 1n);
});

const flop = "*** FLOP *** [2h 7c Jd]";
const turn = "*** TURN *** [2h 7c Jd] [3c]";
const river = "*** RIVER *** [2h 7c Jd 3c] [4c]";

test("checked-through flop supports a delayed continuation bet but no turn barrel", () => {
  const rows = extractAdvancedEvidence(
    input(
      six(
        [
          flop,
          "Birch: checks",
          "Cedar: checks",
          turn,
          "Birch: checks",
          "Cedar: bets $4",
          "Birch: folds",
          "Uncalled bet ($4) returned to Cedar",
          "Cedar collected $6.50 from pot",
        ].join("\n"),
        "6.50",
      ),
    ),
  );
  counts(rows, 1, "cbet_flop", 0n, 1n);
  counts(rows, 1, "cbet_turn", 0n, 0n);
  counts(rows, 1, "delayed_cbet_turn", 1n, 1n);
  counts(rows, 1, "double_barrel", 0n, 0n);
  counts(rows, 3, "probe_turn", 0n, 1n);
  counts(rows, 3, "fold_cbet_turn", 1n, 1n);
});

test("three consecutive opening bets support barrel and continuing c-bet opportunities", () => {
  const rows = extractAdvancedEvidence(
    input(
      six(
        [
          flop,
          "Birch: checks",
          "Cedar: bets $4",
          "Birch: calls $4",
          turn,
          "Birch: checks",
          "Cedar: bets $8",
          "Birch: calls $8",
          river,
          "Birch: checks",
          "Cedar: bets $12",
          "Birch: folds",
          "Uncalled bet ($12) returned to Cedar",
          "Cedar collected $30.50 from pot",
        ].join("\n"),
        "30.50",
      ),
    ),
  );
  counts(rows, 1, "cbet_turn", 1n, 1n);
  counts(rows, 1, "cbet_river", 1n, 1n);
  counts(rows, 1, "double_barrel", 1n, 1n);
  counts(rows, 1, "triple_barrel", 1n, 1n);
  counts(rows, 3, "call_cbet", 2n, 3n);
  counts(rows, 3, "fold_cbet_river", 1n, 1n);
  counts(rows, 3, "position_afq", 0n, 3n);
});

test("donk bets and check-raises use the actual prefix and legal responses", () => {
  const lead = extractAdvancedEvidence(
    input(
      six(
        [
          flop,
          "Birch: bets $4",
          "Cedar: folds",
          "Uncalled bet ($4) returned to Birch",
          "Birch collected $6.50 from pot",
        ].join("\n"),
        "6.50",
      ),
    ),
  );
  counts(lead, 3, "donk_flop", 1n, 1n);
  counts(lead, 1, "cbet_flop", 0n, 0n);
  const raise = extractAdvancedEvidence(
    input(
      six(
        [
          flop,
          "Birch: checks",
          "Cedar: bets $4",
          "Birch: raises $4 to $8",
          "Cedar: folds",
          "Uncalled bet ($4) returned to Birch",
          "Birch collected $14.50 from pot",
        ].join("\n"),
        "14.50",
      ),
    ),
  );
  counts(raise, 3, "check_raise_flop", 1n, 1n);
  counts(raise, 3, "raise_cbet", 1n, 1n);
  counts(raise, 1, "fold_check_raise", 1n, 1n);
  counts(raise, 1, "fold_bet_flop", 1n, 1n);
  counts(raise, 1, "fold_cbet_flop", 0n, 0n);
});

test("full 4-bets, short-stack calls, reopened betting, split pots, and multi-runout awards", () => {
  const four = extractAdvancedEvidence(input(fixture("four-bet")));
  counts(four, 2, "fold_to_four_bet", 1n, 1n);
  const short = extractAdvancedEvidence(input(fixture("tournament-runouts")));
  counts(short, 2, "showdowns", 1n, 1n);
  counts(short, 2, "wsd", 1n, 1n);
  counts(short, 3, "wsd", 1n, 1n);
  counts(short, 1, "wwsf", 1n, 1n);
  counts(short, 2, "saw_river", 1n, 1n);
  counts(short, 2, "cbet_flop", 0n, 0n);
  const reopen = extractAdvancedEvidence(input(fixture("reopened")));
  counts(reopen, 1, "cold_call", 1n, 1n);
  counts(reopen, 3, "wsd", 0n, 1n);
  const split = extractAdvancedEvidence(input(fixture("nine-max")));
  counts(split, 1, "open_limp", 1n, 1n);
  counts(split, 2, "wsd", 1n, 1n);
  counts(split, 3, "wtsd", 1n, 1n);
  counts(split, 3, "wsd", 0n, 1n);
});

test("partial prefixes, unsupported straddles, and selective coverage never invent opportunities", () => {
  const original = input(fixture("six-max"));
  const rows = extractAdvancedEvidence({
    ...original,
    coverage: "partial_import",
    uncertainFrom: 2,
  });
  counts(rows, 1, "rfi", 0n, 0n);
  counts(rows, 1, "cbet_flop", 0n, 0n);
  expect(rows.find((r) => r.seat === 1 && r.metric === "rfi")?.reason).toBe(
    "action_prefix_unknown",
  );
  const events = original.hand.events.map((e) =>
    e.kind === "post" && e.forcedBet === "big_blind"
      ? { ...e, forcedBet: "straddle" as const }
      : e,
  );
  const unsupported = extractAdvancedEvidence({
    ...original,
    hand: { ...original.hand, events },
  });
  expect(
    unsupported.find((r) => r.seat === 1 && r.metric === "rfi")?.reason,
  ).toBe("unsupported_forced_bet");
  const selective = extractAdvancedEvidence({
    ...original,
    coverage: "selective_live_hand",
  });
  expect(
    selective.find((r) => r.seat === 1 && r.metric === "rfi")?.coverage,
  ).toBe("selective_live_hand");
});

test("advanced evidence is deterministic, bounded, and aggregates raw opportunities exactly", () => {
  const inputs = [
    "walk",
    "six-max",
    "nine-max",
    "four-bet",
    "tournament-runouts",
    "reopened",
  ].map((name) => input(fixture(name)));
  const tallies = inputs.flatMap((revision) => {
    const evidence = extractAdvancedEvidence(revision);
    expect(evidence).toEqual(extractAdvancedEvidence(revision));
    expect(
      new Set(
        evidence.map((r) => [r.seat, r.metric, r.opportunityKey].join("/")),
      ).size,
    ).toBe(evidence.length);
    return evidence.flatMap((row) => {
      if (row.metric === "advanced_context") return [];
      if (advancedDefinitions[row.metric].kind === "percent") {
        expect(row.numerator).toBeGreaterThanOrEqual(0n);
        expect(row.numerator).toBeLessThanOrEqual(row.denominator);
      }
      return [tallyEvidence({ ...row, metric: row.metric }, "USD:2", 100n)];
    });
  });
  const sample = {
    recorded: "6",
    selected: "28",
    pending: "0",
    failed: "0",
    coverage: [],
    units: [],
  };
  const report = aggregateReport(
    { ...sample, tallies },
    advancedKeys,
    advancedVersion,
  );
  expect(report).toEqual(
    aggregateReport(
      { ...sample, tallies: tallies.toReversed() },
      advancedKeys,
      advancedVersion,
    ),
  );
  expect(report.find((r) => r.metric === "cbet_flop")).toMatchObject({
    numerator: 1n,
    denominator: 1n,
  });
  expect(report.find((r) => r.metric === "triple_barrel")?.value).toBeNull();
});

test("all 1,326 combinations map to the 169 classes at their expected multiplicities", () => {
  const deck = ranks.flatMap((rank) =>
    suits.map((suit) => (rank + suit) as Card),
  );
  const classes = new Map<string, number>();
  for (let i = 0; i < deck.length; i++)
    for (const second of deck.slice(i + 1)) {
      const result = startingHand(deck[i], second);
      expect(result).toEqual(startingHand(second, deck[i]));
      expect(result.coverage).toBe("known");
      const key = result.className!;
      classes.set(key, (classes.get(key) ?? 0) + 1);
    }
  expect(classes.size).toBe(169);
  expect([...classes.values()].reduce((sum, count) => sum + count, 0)).toBe(
    1326,
  );
  for (const [key, count] of classes)
    expect(count).toBe(key.length === 2 ? 6 : key.endsWith("s") ? 4 : 12);
  expect(startingHand("7s", "6s").className).toBe("76s");
  expect(startingHand("Kd", "As").className).toBe("AKo");
  expect(startingHand("Ah", null)).toEqual({
    className: null,
    coverage: "partial",
  });
  expect(startingHand(null, null)).toEqual({
    className: null,
    coverage: "unknown",
  });
});

function three(actions: string[]) {
  const header = [
    "PokerIQ/1|advanced-three|NLHE|cash|USD|2",
    "TABLE|Original synthetic room|3|1",
    "TIME|2026-01-14T20:00:00Z",
    "STAKES|0.50|1.00|?",
    "SEAT|1|Button|100|yes",
    "SEAT|2|Small|100|yes",
    "SEAT|3|Big|100|yes",
    "POST|Small|small_blind|0.50|no",
    "POST|Big|big_blind|1|no",
  ];
  return extractAdvancedEvidence(
    input(
      [...header, ...actions]
        .map((line) => line.replaceAll("|", "\t"))
        .join("\n"),
    ),
  );
}

test("a full squeeze follows an opening raise and an intervening cold call", () => {
  const rows = three([
    "ACT|Button|raise|3|3|no",
    "ACT|Small|call|2.50|?|no",
    "ACT|Big|raise|8|9|no",
    "ACT|Button|fold",
    "ACT|Small|fold",
    "RETURN|Big|6",
    "AWARD|Big|0|0|9",
    "RESULT|9|0|0",
  ]);
  counts(rows, 2, "cold_call", 1n, 1n);
  counts(rows, 2, "squeeze", 0n, 0n);
  counts(rows, 3, "squeeze", 1n, 1n);
  counts(rows, 3, "cold_call", 0n, 1n);
  counts(rows, 3, "bb_raise_steal", 1n, 1n);
  counts(rows, 1, "steal_success", 0n, 1n);
});

test("isolating a limper is neither RFI nor a steal, and the limper can call or raise", () => {
  const opening = [
    "ACT|Button|call|1|?|no",
    "ACT|Small|raise|3.50|4|no",
    "ACT|Big|fold",
  ];
  const call = three([
    ...opening,
    "ACT|Button|call|3|?|no",
    "DEAL|flop|0|2h 7c Jd",
    "ACT|Small|bet|2|?|no",
    "ACT|Button|fold",
    "RETURN|Small|2",
    "AWARD|Small|0|0|9",
    "RESULT|9|0|0",
  ]);
  const raise = three([
    ...opening,
    "ACT|Button|raise|9|10|no",
    "ACT|Small|fold",
    "RETURN|Button|6",
    "AWARD|Button|0|0|9",
    "RESULT|9|0|0",
  ]);
  counts(call, 1, "open_limp", 1n, 1n);
  counts(call, 1, "rfi", 0n, 1n);
  counts(call, 2, "rfi", 0n, 0n);
  counts(call, 2, "steal_attempt", 0n, 0n);
  counts(call, 1, "limp_call", 1n, 1n);
  counts(call, 1, "limp_raise", 0n, 1n);
  counts(raise, 1, "limp_raise", 1n, 1n);
  counts(raise, 1, "limp_fold", 0n, 1n);
});

test("an intervening raise supersedes a c-bet faced by a third player", () => {
  const rows = three([
    "ACT|Button|raise|3|3|no",
    "ACT|Small|call|2.50|?|no",
    "ACT|Big|call|2|?|no",
    "DEAL|flop|0|2h 7c Jd",
    "ACT|Small|check",
    "ACT|Big|check",
    "ACT|Button|bet|4|?|no",
    "ACT|Small|raise|8|8|no",
    "ACT|Big|fold",
    "ACT|Button|fold",
    "RETURN|Small|4",
    "AWARD|Small|0|0|17",
    "RESULT|17|0|0",
  ]);
  counts(rows, 1, "cbet_flop", 1n, 1n);
  counts(rows, 2, "raise_cbet", 1n, 1n);
  counts(rows, 3, "fold_cbet_flop", 0n, 0n);
  counts(rows, 3, "fold_bet_flop", 1n, 1n);
  expect(
    rows.find((r) => r.seat === 1 && r.metric === "cbet_flop")?.context,
  ).toMatchObject({ relative: "last" });
  expect(
    rows.find((r) => r.seat === 2 && r.metric === "raise_cbet")?.context,
  ).toMatchObject({ relative: "first" });
  expect(
    rows.find((r) => r.seat === 3 && r.metric === "fold_bet_flop")?.context,
  ).toMatchObject({ relative: "middle" });
});

test("a turn probe can follow a missed flop c-bet", () => {
  const rows = extractAdvancedEvidence(
    input(
      six(
        [
          flop,
          "Birch: checks",
          "Cedar: checks",
          turn,
          "Birch: bets $4",
          "Cedar: folds",
          "Uncalled bet ($4) returned to Birch",
          "Birch collected $6.50 from pot",
        ].join("\n"),
        "6.50",
      ),
    ),
  );
  counts(rows, 3, "probe_turn", 1n, 1n);
  counts(rows, 3, "donk_turn", 0n, 0n);
  counts(rows, 1, "delayed_cbet_turn", 0n, 0n);
});

test("a mucked hand counts at showdown even without observed hole cards", () => {
  const rows = extractAdvancedEvidence(
    input(
      six(
        [
          flop,
          "Birch: checks",
          "Cedar: bets $4",
          "Birch: calls $4",
          turn,
          "Birch: checks",
          "Cedar: checks",
          river,
          "Birch: checks",
          "Cedar: checks",
          "*** SHOW DOWN ***",
          "Birch: mucks hand",
          "Cedar collected $14.50 from pot",
        ].join("\n"),
        "14.50",
      ),
    ),
  );
  counts(rows, 3, "showdowns", 1n, 1n);
  counts(rows, 3, "wtsd", 1n, 1n);
  counts(rows, 3, "wsd", 0n, 1n);
  counts(rows, 1, "wsd", 1n, 1n);
  expect(
    rows.find((r) => r.seat === 3 && r.metric === "advanced_context")?.context,
  ).toMatchObject({
    cardCoverage: "unknown",
    starting: null,
  });
});
