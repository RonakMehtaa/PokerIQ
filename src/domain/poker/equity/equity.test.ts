import { performance } from "node:perf_hooks";
import { expect, it } from "vitest";
import type { Card } from "../hand";
import { deck } from "./cards";
import { categories, categoryOf, createScorer, evaluateHand } from "./evaluate";
import { calculateEquity, type EquityInput } from "./calculate";
import { expandRange, parseRange } from "./range";

const cards = (value: string) => value.split(" ") as Card[];
const known = (value: string) => ({
  kind: "known" as const,
  cards: cards(value),
});
const range = (value: string) => ({
  kind: "range" as const,
  entries: parseRange(value),
});
const expectRatio = (
  actual: { numerator: bigint; denominator: bigint },
  numerator: number,
  denominator: number,
) => {
  expect(actual.numerator * BigInt(denominator)).toBe(
    actual.denominator * BigInt(numerator),
  );
};

function referenceFive(ids: number[]) {
  const ranks = ids.map((id) => Math.floor(id / 4) + 2).sort((a, b) => b - a);
  const groups = [...new Set(ranks)]
    .map((rank) => [rank, ranks.filter((r) => r === rank).length])
    .sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const multiplicity = groups.map((g) => g[1]).join("");
  const flush = ids.every((id) => id % 4 === ids[0] % 4);
  const high =
    ranks.join(",") === "14,5,4,3,2"
      ? 5
      : groups.length === 5 && ranks[0] - ranks[4] === 4
        ? ranks[0]
        : 0;
  if (flush && high) return [8, high];
  if (multiplicity === "41") return [7, ...groups.map((g) => g[0])];
  if (multiplicity === "32") return [6, ...groups.map((g) => g[0])];
  if (flush) return [5, ...ranks];
  if (high) return [4, high];
  if (multiplicity === "311") return [3, ...groups.map((g) => g[0])];
  if (multiplicity === "221") return [2, ...groups.map((g) => g[0])];
  if (multiplicity === "2111") return [1, ...groups.map((g) => g[0])];
  return [0, ...ranks];
}
const compare = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};
function reference(ids: number[]) {
  let best = [-1];
  for (let a = 0; a < ids.length - 4; a++)
    for (let b = a + 1; b < ids.length - 3; b++)
      for (let c = b + 1; c < ids.length - 2; c++)
        for (let d = c + 1; d < ids.length - 1; d++)
          for (let e = d + 1; e < ids.length; e++) {
            const result = referenceFive([
              ids[a],
              ids[b],
              ids[c],
              ids[d],
              ids[e],
            ]);
            if (compare(result, best) > 0) best = result;
          }
  return best;
}
const packed = (result: number[]) =>
  [...result, ...Array(6 - result.length).fill(0)].reduce(
    (sum, r) => sum * 16 + r,
    0,
  );

it("exhaustively matches the nine published combinatorial counts", () => {
  const counts = Array(9).fill(0);
  const score = createScorer();
  const slot = [0, 0, 0, 0, 0];
  const start = performance.now();
  for (let a = 0; a < 48; a++)
    for (let b = a + 1; b < 49; b++)
      for (let c = b + 1; c < 50; c++)
        for (let d = c + 1; d < 51; d++)
          for (let e = d + 1; e < 52; e++) {
            slot[0] = a;
            slot[1] = b;
            slot[2] = c;
            slot[3] = d;
            slot[4] = e;
            counts[categoryOf(score(slot))]++;
          }
  expect(counts).toEqual([
    1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40,
  ]);
  expect(counts.reduce((sum, n) => sum + n, 0)).toBe(2598960);
  console.log("exhaustive count ms", Math.round(performance.now() - start));
});

function scenarios(count: number, size: number) {
  let state = 0x1039aea3;
  return Array.from({ length: count }, () => {
    const deal = new Set<number>();
    while (deal.size < size) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      deal.add((state >>> 16) % 52);
    }
    return [...deal];
  });
}
it("matches an independent five-card subset reference on reproducible six- and seven-card samples", () => {
  const score = createScorer();
  for (const [size, count] of [
    [6, 4000],
    [7, 20000],
  ]) {
    let matches = 0;
    for (const ids of scenarios(count, size))
      if (score(ids) === packed(reference(ids))) matches++;
    expect(matches).toBe(count);
  }
});

it("returns legal best five cards, ace-high and wheel straights, and ranked kickers", () => {
  const rating = (deal: string) => evaluateHand(cards(deal));
  expect(rating("As Ks Qs Js Ts 2h 3d")).toMatchObject({
    category: categories[8],
    description: "Royal flush",
    bestFive: expect.arrayContaining(["As", "Ks", "Qs", "Js", "Ts"]),
  });
  expect(rating("As 2h 3d 4d 5c Kc Ks").tiebreak).toEqual([5]);
  expect(rating("As Ah Ad Ks Kh Kd Qs").tiebreak).toEqual([14, 13]);
  expect(rating("As Ah Ks Kh Qs Qh Js").tiebreak).toEqual([14, 13, 12]);
  expect(rating("As Ks Js 8s 7s 5s 2s").rank).toBeGreaterThan(
    rating("Ah Kh Jh 8h 6h 5h 2h").rank,
  );
  expect(rating("Ac Ah As Ad Kd").rank).toBeGreaterThan(
    rating("Ac Ah As Ad Qd").rank,
  );
  expect(rating("Ac Ah As Kd Kh").rank).toBeGreaterThan(
    rating("Ac Ah As Qd Qh").rank,
  );
  expect(rating("Ac Kc Qc Jc Tc").rank).toBe(rating("As Ks Qs Js Ts").rank);
});

it("splits a board-playing pot two and three ways, and recognizes a river winner", () => {
  const board = cards("As Ks Qs Js Ts");
  for (const players of [
    [known("2c 3d"), known("4s 5s")],
    [known("2c 3d"), known("4s 5s"), known("6d 7d")],
  ]) {
    const result = calculateEquity({ players, board });
    expect(result.outcomes).toBe(1);
    for (const p of result.players) {
      expectRatio(p.equity, 1, players.length);
      expectRatio(p.tie, 1, 1);
      expectRatio(p.loss, 0, 1);
      expectRatio(p.win, 0, 1);
    }
  }
  const result = calculateEquity({
    players: [known("Ah Ad"), known("Kh Kd")],
    board: cards("2c 5c 8d Jd Ts"),
  });
  expectRatio(result.players[0].equity, 1, 1);
  expectRatio(result.players[1].loss, 1, 1);
});

function independentRunouts(input: EquityInput) {
  const holes = input.players.flatMap((player) =>
    player.kind === "known" ? [player.cards] : [],
  );
  const remaining = deck.filter(
    (c) =>
      ![...holes.flat(), ...input.board, ...(input.dead ?? [])].includes(c),
  );
  const outcomes: number[][] = [];
  function walk(from: number, board: readonly Card[]) {
    if (board.length === 5) {
      const ranks = holes.map((hole) =>
        packed(reference([...hole, ...board].map((c) => deck.indexOf(c)))),
      );
      outcomes.push(ranks.map((r) => (r === Math.max(...ranks) ? 1 : 0)));
      return;
    }
    for (let i = from; i < remaining.length; i++)
      walk(i + 1, [...board, remaining[i]]);
  }
  walk(0, input.board);
  return outcomes;
}
it.each([
  {
    players: [known("As Ad"), known("Kc Qc")],
    board: cards("2c 7c Ts"),
    dead: cards("Ac"),
  },
  {
    players: [known("As Ad"), known("Kc Qc"), known("Jh Jd")],
    board: cards("2c 7c Ts 9d"),
  },
])(
  "matches independent enumeration of every flop or turn completion",
  (input) => {
    const rows = independentRunouts(input);
    const result = calculateEquity(input);
    expect(result.outcomes).toBe(rows.length);
    result.players.forEach((player, i) => {
      const wins = rows.filter(
        (row) => row[i] === 1 && row.reduce((a, b) => a + b) === 1,
      ).length;
      const ties = rows.filter(
        (row) => row[i] === 1 && row.reduce((a, b) => a + b) > 1,
      ).length;
      expectRatio(player.win, wins, rows.length);
      expectRatio(player.tie, ties, rows.length);
      expectRatio(player.loss, rows.length - wins - ties, rows.length);
    });
    expect(result.players.reduce((a, p) => a + p.equity.numerator, 0n)).toBe(
      result.players[0].equity.denominator,
    );
  },
);

it("expands M4.2 classes and removes exact blockers", () => {
  expect(expandRange(parseRange("AA")).combos.length).toBe(6);
  expect(expandRange(parseRange("AKs")).combos.length).toBe(4);
  expect(expandRange(parseRange("AKo")).combos.length).toBe(12);
  const ranks = [..."23456789TJQKA"];
  const classes = ranks.flatMap((r, i) => [
    r + r,
    ...ranks.slice(0, i).flatMap((low) => [r + low + "s", r + low + "o"]),
  ]);
  expect(classes).toHaveLength(169);
  expect(expandRange(parseRange(classes.join(","))).combos).toHaveLength(1326);
  const reduced = expandRange(
    parseRange("AA:0.5,AhAd:2,AdAh:3"),
    new Set([deck.indexOf("As")]),
  );
  expect(reduced.combos).toHaveLength(3);
  expect(reduced.total).toBe(6500000n);
  expect(reduced.combos.map((c) => c.weight)).toContain(5500000n);
});

it("conditions weighted overlapping ranges jointly, with invariant exact seat ordering", () => {
  const input = {
    players: [range("AsAd:2,KhKd"), range("AsAc:3,QhQd")],
    board: cards("2c 5c 8d Jd Ts"),
  };
  const result = calculateEquity(input);
  // Legal assignments: AA vs QQ (weight 2), KK vs AA (3), KK vs QQ (1).
  expect(result.legalAssignments).toBe(3);
  expectRatio(result.players[0].equity, 3, 6);
  expectRatio(result.players[1].equity, 3, 6);
  const reversed = calculateEquity({
    ...input,
    players: [...input.players].reverse(),
  });
  expect(reversed.players.reverse()).toEqual(result.players);
  const simulated = calculateEquity(input, {
    mode: "simulation",
    seed: 42,
    samples: 10000,
  });
  expect(
    Math.abs(
      Number(simulated.players[0].equity.numerator) /
        Number(simulated.players[0].equity.denominator) -
        0.5,
    ),
  ).toBeLessThan(0.02);
});

it("rejects incompatible, blocked, invalid, impossible and unsafe input with structured errors", () => {
  const players = [known("As Ad"), known("Kh Kd")];
  expect(() => calculateEquity({ players, board: cards("2c 3s") })).toThrow(
    expect.objectContaining({ code: "invalid_count" }),
  );
  expect(() =>
    calculateEquity({ players, board: [], dead: cards("As") }),
  ).toThrow(expect.objectContaining({ code: "duplicate_card" }));
  expect(() =>
    calculateEquity({ players: [known("As Ax"), players[1]], board: [] }),
  ).toThrow(expect.objectContaining({ code: "invalid_card" }));
  expect(() =>
    calculateEquity({ players: [known("Ac Ad"), range("AcAs")], board: [] }),
  ).toThrow(expect.objectContaining({ code: "impossible" }));
  expect(() =>
    calculateEquity({ players: [range("AsAd"), range("AsAc")], board: [] }),
  ).toThrow(expect.objectContaining({ code: "impossible" }));
  expect(() =>
    calculateEquity({ players, board: [] }, { mode: "exact" }),
  ).toThrow(expect.objectContaining({ code: "work_limit" }));
});

it("uses reproducible preflop sampling and uncertainty from partial pot shares", () => {
  const input = { players: [known("As Ad"), known("Kh Kd")], board: [] };
  const result = calculateEquity(input, { seed: 1945, samples: 20000 });
  expect(result.method).toBe("simulation");
  expect(result).toEqual(
    calculateEquity(input, { seed: 1945, samples: 20000 }),
  );
  const equity = result.players[0].equity;
  const swapped = calculateEquity(
    { ...input, players: [...input.players].reverse() },
    { seed: 1945, samples: 20000 },
  );
  expect(swapped.players.reverse()).toEqual(result.players);
  expect(Number(equity.numerator) / Number(equity.denominator)).toBeCloseTo(
    0.82,
    1,
  );
  const chopped = calculateEquity(
    {
      players: [known("2d 3d"), known("4c 5c"), known("6d 7d")],
      board: cards("As Ks Qs Js Ts"),
    },
    { mode: "simulation", samples: 100 },
  );
  expectRatio(chopped.players[0].equity, 1, 3);
  expect(chopped.players[0].stdError).toBe(0);
  let progress = 0;
  expect(() =>
    calculateEquity(
      input,
      { samples: 10000 },
      {
        progress: (e) => {
          progress = e.completed;
        },
        cancelled: () => progress >= 256,
      },
    ),
  ).toThrow(expect.objectContaining({ code: "cancelled" }));
});

it("uses collision rejection when the bounded joint plan is too large", () => {
  const rangeText = "AA,KK,QQ,JJ,TT,99,88,AKs,AQs,AJs,KQs,QJs";
  const input = {
    players: [
      range(rangeText),
      range(rangeText),
      range(rangeText),
      range(rangeText),
    ],
    board: cards("2c 5c 8d Jd Ts"),
  };
  const result = calculateEquity(input, { samples: 20000, seed: 817 });
  expect(result.legalAssignments).toBeNull();
  expect(result.outcomes).toBe(20000);
  for (const player of result.players) {
    const share =
      Number(player.equity.numerator) / Number(player.equity.denominator);
    expect(Math.abs(share - 0.25)).toBeLessThan(0.02);
    expect(
      player.win.numerator + player.tie.numerator + player.loss.numerator,
    ).toBe(20000n);
  }
});

it.skipIf(process.env.POKERIQ_EQUITY_BENCHMARK !== "1")(
  "benchmarks evaluator and calculation workloads",
  () => {
    for (const size of [5, 7]) {
      const inputs = scenarios(100_000, size),
        score = createScorer();
      const start = performance.now();
      for (const input of inputs) score(input);
      console.log(
        size + " cards/s",
        Math.round((inputs.length * 1000) / (performance.now() - start)),
      );
    }
    const heads = [known("As Ah"), known("Kd Qd")];
    const workload = (name: string, options: () => unknown) => {
      const start = performance.now();
      options();
      console.log(name, Math.round(performance.now() - start) + "ms");
    };
    for (const board of ["2d 5d 8c Tc Jd", "2d 5d 8c Tc", "2d 5d 8c"])
      workload("exact " + board, () =>
        calculateEquity({ players: heads, board: cards(board) }),
      );
    for (const samples of [10000, 100000]) {
      workload("preflop " + samples, () =>
        calculateEquity({ players: heads, board: [] }, { samples }),
      );
      workload("multiway ranges " + samples, () =>
        calculateEquity(
          {
            players: [
              ...heads,
              range("QQ,JJ,ATs,K9s,QTs,98s"),
              range("88,99,TT,A9s,KJo,JTs"),
            ],
            board: [],
          },
          { samples },
        ),
      );
    }
  },
);
