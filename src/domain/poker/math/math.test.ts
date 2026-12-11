import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { expect, it } from "vitest";
import { parseHistory } from "@/application/poker/parsing";
import { fraction, type Fraction } from "../statistics/model";
import {
  callValue,
  decisionState,
  hypothetical,
  potOdds,
  stackToPot,
  streetSPR,
} from "./decision";
import {
  awardAdjustment,
  bettingLock,
  calculateAdjustment,
  awardScale,
} from "./adjustment";
import type { ReplayInput } from "../replay";

const fixture = readFileSync(
  new URL(
    "../../../application/poker/parsing/fixtures/variance-flop.txt",
    import.meta.url,
  ),
  "utf8",
);
function parse(text = fixture): ReplayInput {
  const result = parseHistory(Buffer.from(text)).records[0];
  expect(
    result.status,
    result.diagnostics.map((x) => x.message).join(" / "),
  ).toBe("valid");
  if (!result.hand) throw new Error("Fixture has no canonical hand");
  return { hand: result.hand, settlement: result.settlement ?? undefined };
}
const amount = (n: number) => BigInt(n) * 100n;
const f = (n: number, d = 1) => fraction(BigInt(n), BigInt(d));
const verify = (got: Fraction | undefined, expected: Fraction) =>
  expect(got).toEqual(expected);

it("verifies acceptance A–C and H with exact fractions and sunk contributions", () => {
  expect(potOdds(amount(100), amount(50))).toEqual({
    before: 10000n,
    call: 5000n,
    after: 15000n,
    odds: f(2),
    required: f(1, 3),
  });
  verify(callValue(10000n, 5000n, f(2, 5))?.incremental, f(1000));
  verify(callValue(10000n, 5000n, f(1, 4))?.incremental, f(-1250));
  verify(callValue(10000n, 5000n, f(2, 5), 1000n)?.incremental, f(600));
  verify(callValue(10000n, 5000n, f(2, 5))?.fold, f(0));
  // Earlier money is already represented by the unchanged contestable pot.
  for (const earlier of [0, 20, 80])
    verify(
      callValue(amount(100 - earlier) + amount(earlier), 5000n, f(2, 5))
        ?.incremental,
      f(1000),
    );
  expect(potOdds(0n, 0n)).toBeNull();
  verify(stackToPot(20000n, 10000n) ?? undefined, f(2));
  expect(stackToPot(10000n, 0n)).toBeNull();
});

it("verifies acceptance D–G before rounding the financial result", () => {
  for (const award of [0n, 20000n]) {
    const result = awardAdjustment(award - 10000n, award, 20000n, f(7, 10));
    verify(result.expected, f(14000));
    verify(result.delta, f(14000 - Number(award)));
    verify(result.adjusted, f(4000));
  }
  const rake = awardAdjustment(9000n, 19000n, 19000n, f(1, 2));
  verify(rake.expected, f(9500));
  verify(rake.delta, f(-9500));
  verify(rake.adjusted, f(-500));
  const tie = awardAdjustment(0n, 10000n, 20000n, f(1, 2));
  verify(tie.expected, f(10000));
  verify(tie.delta, f(0));
});

const short = fixture
  .replace(/SEAT\t1\tAlder\t100/, "SEAT\t1\tAlder\t50")
  .replace(/SEAT\t2\tBirch\t100/, "SEAT\t2\tBirch\t150")
  .replace(
    /ACT\tBirch\tcheck\nDEAL\tflop\t0\t2c 7c Ts\nACT\tBirch\tbet\t98\t\?\tyes\nACT\tAlder\tcall\t98\t\?\tyes/,
    "ACT\tBirch\traise\t98\t100\tno\nACT\tAlder\tcall\t48\t?\tyes\nRETURN\tBirch\t50\nDEAL\tflop\t0\t2c 7c Ts",
  )
  .replaceAll("200", "100");
it("verifies acceptance I using a capped short call and returned wager", () => {
  const input = parse(short);
  const e = input.hand.events.find((e) => e.kind === "call" && e.allIn);
  const result = decisionState(input, e!.sequence)!;
  expect(result).toMatchObject({
    totalPot: 10200n,
    amountToCall: 9800n,
    call: 4800n,
    contributed: 200n,
    eligiblePot: 5200n,
    opponentIncrement: 9800n,
    opponentRaiseTo: 10000n,
    terminal: true,
  });
  verify(result.potOdds?.required, f(12, 25));
  const lock = bettingLock(input);
  expect(lock).toMatchObject({
    status: "eligible",
    street: "preflop",
    distributable: 10000n,
  });
  if (lock.status !== "eligible")
    throw new Error("Expected short call to lock");
  const adjustment = calculateAdjustment(lock, 31);
  expect(adjustment).toMatchObject({
    method: "simulation",
    samples: 100000,
    seed: 31,
  });
  expect(adjustment.players.reduce((sum, p) => sum + p.expectedMicro, 0n)).toBe(
    10000n * awardScale,
  );
  expect(adjustment.players.reduce((sum, p) => sum + p.deltaMicro, 0n)).toBe(
    0n,
  );
  expect(adjustment).toEqual(calculateAdjustment(lock, 31));
});

it("locks the flop after the final call and withholds future community cards in both perspectives", () => {
  const input = parse();
  const lock = bettingLock(input);
  expect(lock).toMatchObject({
    status: "eligible",
    street: "flop",
    distributable: 20000n,
    equityInput: { board: ["2c", "7c", "Ts"], dead: [] },
  });
  if (lock.status !== "eligible") throw new Error("Expected lock");
  const recorded = decisionState(input, lock.sequence)!;
  const full = decisionState(input, lock.sequence, true)!;
  expect(recorded.board).toEqual(["2c", "7c", "Ts", null, null]);
  expect(recorded.pockets[1].cards).toEqual([null, null]);
  expect(full.pockets[1].cards).toEqual(["Kc", "Qc"]);
  expect(full.board).toEqual(recorded.board);
  expect(streetSPR(input)[0]).toMatchObject({
    street: "flop",
    pot: 400n,
    opponents: [{ seat: 2, stack: 9800n, spr: f(49, 2) }],
  });
  const response = calculateAdjustment(lock, 4);
  expect(response).toMatchObject({
    method: "exact",
    outcomes: 990,
    players: [
      { award: 20000n, net: 10000n },
      { award: 0n, net: -10000n },
    ],
  });
  expect(response.players.reduce((sum, p) => sum + p.expectedMicro, 0n)).toBe(
    20000n * awardScale,
  );
  expect(response.players.reduce((sum, p) => sum + p.adjustedMicro, 0n)).toBe(
    0n,
  );
});

it("excludes completed river, unknown pockets, deductions, side pots, runouts and unresolved promotions", () => {
  const input = parse();
  const wager = "ACT\tBirch\tbet\t98\t?\tyes\nACT\tAlder\tcall\t98\t?\tyes\n";
  const check = "ACT\tBirch\tcheck\nACT\tAlder\tcheck\n";
  const on = (street: string) => {
    let hand = fixture
      .replace(wager, "")
      .replace("DEAL\tturn", check + "DEAL\tturn");
    if (street.includes("river"))
      hand = hand.replace("DEAL\triver", check + "DEAL\triver");
    return hand.replace(street, street + wager);
  };
  expect(bettingLock(parse(on("DEAL\triver\t0\t3h\n")))).toMatchObject({
    status: "excluded",
    reason: "river_complete",
  });
  expect(bettingLock(parse(on("DEAL\tturn\t0\t9d\n")))).toMatchObject({
    status: "eligible",
    street: "turn",
  });
  const missing = {
    ...input,
    hand: {
      ...input.hand,
      cards: input.hand.cards.filter(
        (c) => c.location !== "hole" || c.seat === 1,
      ),
    },
  };
  expect(bettingLock(missing)).toMatchObject({
    status: "excluded",
    reason: "unknown_hole_cards",
  });
  expect(
    bettingLock({
      ...input,
      settlement: undefined,
      hand: {
        ...input.hand,
        pots: input.hand.pots.map((p) => ({ ...p, rake: null })),
      },
    }),
  ).toMatchObject({ status: "excluded", reason: "unknown_deductions" });
  expect(
    bettingLock({ ...input, hand: { ...input.hand, runouts: 2 } }),
  ).toMatchObject({ status: "excluded", reason: "multiple_runouts" });
  expect(
    bettingLock({
      ...input,
      hand: { ...input.hand, pots: [...input.hand.pots, ...input.hand.pots] },
    }),
  ).toMatchObject({ status: "excluded", reason: "side_pots" });
  expect(
    bettingLock({
      ...input,
      hand: {
        ...input.hand,
        issues: [
          {
            code: "cashout",
            severity: "warning",
            path: "summary",
            message: "Cash-out adjustment",
          },
        ],
      },
    }),
  ).toMatchObject({ status: "excluded", reason: "unsupported_settlement" });
});

it("waits through multiway calls and conserves split awards at one-third precision", () => {
  const multi = fixture
    .replace("TABLE\tMaple\t2\t1", "TABLE\tMaple\t3\t1")
    .replace(
      "SEAT\t2\tBirch\t100\tyes",
      "SEAT\t2\tBirch\t100\tyes\nSEAT\t3\tCedar\t100\tyes",
    )
    .replace(
      "POST\tAlder\tsmall_blind\t1\tno\nPOST\tBirch\tbig_blind\t2\tno\nACT\tAlder\tcall\t1\t?\tno\nACT\tBirch\tcheck",
      "POST\tBirch\tsmall_blind\t1\tno\nPOST\tCedar\tbig_blind\t2\tno\nACT\tAlder\tcall\t2\t?\tno\nACT\tBirch\tcall\t1\t?\tno\nACT\tCedar\tcheck",
    )
    .replace(
      "ACT\tAlder\tcall\t98",
      "ACT\tCedar\tcall\t98\t?\tyes\nACT\tAlder\tcall\t98",
    )
    .replace("SHOW\tBirch\tKc Qc", "SHOW\tBirch\tKc Qc\nSHOW\tCedar\t6d 6h")
    .replace("0\t0\t1,2", "0\t0\t1,2,3")
    .replaceAll("200", "300");
  const input = parse(multi);
  const lock = bettingLock(input);
  expect(lock).toMatchObject({
    status: "eligible",
    street: "flop",
    distributable: 30000n,
  });
  if (lock.status !== "eligible")
    throw new Error("Expected valid multiway lock");
  const finalCall = input.hand.events.findLast((e) => e.kind === "call")!;
  expect(lock.sequence).toBe(finalCall.sequence);
  const result = calculateAdjustment(lock, 9);
  expect(result.players.reduce((sum, p) => sum + p.expectedMicro, 0n)).toBe(
    30000n * awardScale,
  );
  expect(result.players.reduce((sum, p) => sum + p.deltaMicro, 0n)).toBe(0n);
});

it("validates mutually exclusive weighted branches", () => {
  const good = [
    {
      label: "Win",
      probability: f(2, 5),
      share: f(1),
      opponent: 5000n,
      deductions: 1000n,
    },
    {
      label: "Loss",
      probability: f(3, 5),
      share: f(0),
      opponent: 0n,
      deductions: 0n,
    },
  ];
  verify(hypothetical(10000n, 5000n, good)?.expected, f(2600));
  expect(hypothetical(10000n, 5000n, [good[0]])).toBeNull();
  expect(
    hypothetical(10000n, 5000n, [good[0], { ...good[1], label: "Win" }]),
  ).toBeNull();
});

it.skipIf(process.env.POKERIQ_ADJUSTMENT_BENCHMARK !== "1")(
  "measures 10,000 mixed adjustments and decisions",
  () => {
    const candidate = parse();
    const ordinary = {
      ...candidate,
      hand: {
        ...candidate.hand,
        events: candidate.hand.events.slice(0, 5),
        status: "partial" as const,
        pots: [],
      },
    };
    const excluded = { ...candidate, hand: { ...candidate.hand, runouts: 2 } };
    const inputs = [
      ordinary,
      ordinary,
      ordinary,
      ordinary,
      ordinary,
      ordinary,
      ordinary,
      ordinary,
      excluded,
      candidate,
    ];
    const started = performance.now();
    let locks = 0;
    for (let i = 0; i < 10000; i++)
      if (bettingLock(inputs[i % inputs.length]).status === "eligible") locks++;
    console.log("10k eligibility ms", Math.round(performance.now() - started));
    const decisionStart = performance.now();
    for (let i = 0; i < 10000; i++) decisionState(candidate, 6);
    console.log(
      "10k decision snapshots ms",
      Math.round(performance.now() - decisionStart),
    );
    const lock = bettingLock(candidate);
    if (lock.status === "eligible") {
      const exact = performance.now();
      calculateAdjustment(lock, 11);
      console.log("Exact flop ms", (performance.now() - exact).toFixed(1));
    }
    const pre = bettingLock(parse(short));
    if (pre.status === "eligible") {
      const mc = performance.now();
      calculateAdjustment(pre, 11);
      console.log(
        "100k simulated preflop ms",
        (performance.now() - mc).toFixed(1),
      );
    }
    console.log("RSS MiB", Math.round(process.memoryUsage().rss / 1024 ** 2));
    expect(locks).toBe(1000);
  },
);
