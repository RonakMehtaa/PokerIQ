import type { Card } from "../hand";
import { cardIndices, deck, EquityError } from "./cards";
import { createScorer } from "./evaluate";
import { expandRange, type Combination, type RangeEntry } from "./range";

export const equityVersion = "nlhe-equity-1";
export const limits = {
  players: 10,
  exactEvaluations: 300_000,
  exactHardLimit: 1_000_000,
  rangeNodes: 80_000,
  defaultSamples: 30_000,
  maxSamples: 100_000,
  attemptsPerSample: 20,
} as const;

export type Pocket =
  | { kind: "known"; cards: readonly Card[] }
  | { kind: "range"; entries: readonly RangeEntry[] };
export type EquityInput = {
  players: readonly Pocket[];
  board: readonly Card[];
  dead?: readonly Card[];
};
export type EquityOptions = {
  mode?: "auto" | "exact" | "simulation";
  samples?: number;
  seed?: number;
  exactEvaluations?: number;
};
export type Ratio = { numerator: bigint; denominator: bigint };
export type EquityProgress = {
  phase: "planning" | "calculating";
  completed: number;
  total: number;
};
type Controls = {
  progress?: (progress: EquityProgress) => void;
  cancelled?: () => boolean;
};
type Domain = {
  seat: number;
  combos: Combination[];
  total: bigint;
  cumulative: bigint[];
};
type Assignment = { pockets: readonly [number, number][]; cumulative: bigint };
const shareScale = 2520;

function choose(n: number, k: number) {
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - i + 1)) / i;
  return result;
}
function within(value: number, min: number, max: number, field: string) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new EquityError(
      "invalid_options",
      `${field} must be a whole number between ${min.toLocaleString("en")} and ${max.toLocaleString("en")}.`,
      field,
    );
}

function generator(seed: number) {
  let state = seed;
  function uint32() {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return (x ^ (x >>> 14)) >>> 0;
  }
  return {
    int(bound: number) {
      const exclusive = 0x100000000 - (0x100000000 % bound);
      let draw;
      do {
        draw = uint32();
      } while (draw >= exclusive);
      return draw % bound;
    },
    big(bound: bigint) {
      if (bound === 1n) return 0n;
      const bits = (bound - 1n).toString(2).length;
      const words = Math.ceil(bits / 32);
      const mask = (1n << BigInt(bits)) - 1n;
      let draw;
      do {
        draw = 0n;
        for (let i = 0; i < words; i++) draw = (draw << 32n) | BigInt(uint32());
        draw &= mask;
      } while (draw >= bound);
      return draw;
    },
  };
}
function upperBound(
  length: number,
  at: (index: number) => bigint,
  draw: bigint,
) {
  let low = 0,
    high = length - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (draw < at(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

export function calculateEquity(
  input: EquityInput,
  options: EquityOptions = {},
  controls: Controls = {},
) {
  const mode = options.mode ?? "auto";
  if (!["auto", "exact", "simulation"].includes(mode))
    throw new EquityError(
      "invalid_options",
      "Choose automatic, exact, or simulation mode.",
      "mode",
    );
  const count = input.players.length;
  within(count, 2, limits.players, "Player count");
  if (![0, 3, 4, 5].includes(input.board.length))
    throw new EquityError(
      "invalid_count",
      "A board needs zero, three, four, or five cards.",
      "board",
    );
  const samples = options.samples ?? limits.defaultSamples;
  const seed = options.seed ?? 1;
  const budget = options.exactEvaluations ?? limits.exactEvaluations;
  within(samples, 1, limits.maxSamples, "Samples");
  within(seed, 0, 0xffffffff, "Seed");
  within(budget, 1, limits.exactHardLimit, "Exact evaluation budget");

  const known = input.players.flatMap((player) => {
    if (player.kind === "known" && player.cards.length !== 2)
      throw new EquityError(
        "invalid_count",
        "Choose exactly two hole cards for each known hand.",
        "players",
      );
    return player.kind === "known" ? player.cards : [];
  });
  const fixed = new Set(
    cardIndices(
      [...input.board, ...(input.dead ?? []), ...known],
      "board, dead cards, and known hands",
    ),
  );
  const board = cardIndices(input.board, "board");
  const missing = 5 - board.length;
  const rangeCount = count - known.length / 2;
  const free = deck.length - fixed.size - rangeCount * 2;
  if (free < missing)
    throw new EquityError(
      "impossible",
      "Too few cards remain to complete the board.",
    );
  const boards = choose(free, missing);
  const pockets: [number, number][] = new Array(count);
  const ranges: Domain[] = [];
  input.players.forEach((player, seat) => {
    if (player.kind === "known") {
      const [a, b] = cardIndices(player.cards, "hole cards");
      pockets[seat] = [a, b];
    } else {
      const { combos, total } = expandRange(player.entries, fixed);
      let sum = 0n;
      ranges.push({
        seat,
        combos,
        total,
        cumulative: combos.map((combo) => (sum += combo.weight)),
      });
    }
  });
  ranges.sort((a, b) => a.combos.length - b.combos.length);
  function check(
    phase: EquityProgress["phase"],
    completed: number,
    total: number,
  ) {
    if (controls.cancelled?.())
      throw new EquityError("cancelled", "Calculation cancelled.");
    controls.progress?.({ phase, completed, total });
  }
  check("planning", 0, limits.rangeNodes);

  // Assignments are weighted by the product of independent pocket weights,
  // restricted to collision-free leaves. A bounded search also proves small
  // impossible scenarios and precomputes difficult conditional distributions.
  const occupied = new Uint8Array(52);
  for (const card of fixed) occupied[card] = 1;
  const assignments: Assignment[] = [];
  let jointWeight = 0n,
    nodes = 0,
    planComplete = true;
  function plan(depth: number, weight: bigint) {
    if (depth === ranges.length) {
      assignments.push({
        pockets: pockets.slice(),
        cumulative: (jointWeight += weight),
      });
      return;
    }
    const { seat, combos } = ranges[depth];
    for (const { cards, weight: comboWeight } of combos) {
      if (++nodes > limits.rangeNodes) {
        planComplete = false;
        return;
      }
      if ((nodes & 1023) === 0) check("planning", nodes, limits.rangeNodes);
      const [a, b] = cards;
      if (occupied[a] || occupied[b]) continue;
      occupied[a] = occupied[b] = 1;
      pockets[seat] = cards;
      plan(depth + 1, weight * comboWeight);
      occupied[a] = occupied[b] = 0;
      if (!planComplete) return;
    }
  }
  plan(0, 1n);
  if (!planComplete) assignments.length = 0;
  if (planComplete && !assignments.length)
    throw new EquityError(
      "impossible",
      "The ranges cannot be dealt together without a collision.",
    );
  const estimatedOutcomes = planComplete ? assignments.length * boards : null;
  const canEnumerate =
    estimatedOutcomes !== null && estimatedOutcomes * count <= budget;
  if (mode === "exact" && !canEnumerate)
    throw new EquityError(
      "work_limit",
      "This exact calculation exceeds the work budget. Narrow the ranges or choose simulation.",
    );
  const exact = mode !== "simulation" && canEnumerate;
  const total = exact ? estimatedOutcomes! : samples;
  check("calculating", 0, total);

  const score = createScorer();
  const winners: number[] = [];
  const hand = [...board, 0, 0, 0, 0, 0, 0, 0].slice(0, 7);
  const available: number[] = [];
  const rng = generator(seed);
  const attemptsLimit = Math.max(10_000, samples * limits.attemptsPerSample);
  const sums = Array.from({ length: count }, () => ({
    win: 0n,
    tie: 0n,
    loss: 0n,
    share: 0n,
    squares: 0,
  }));
  let evaluated = 0,
    totalWeight = 0n;
  function assess(assignment: readonly [number, number][], weight: bigint) {
    let best = -1;
    winners.length = 0;
    for (let i = 0; i < count; i++) {
      [hand[5], hand[6]] = assignment[i];
      const rank = score(hand);
      if (rank > best) {
        best = rank;
        winners.length = 0;
      }
      if (rank === best) winners.push(i);
    }
    const share = shareScale / winners.length;
    for (let i = 0; i < count; i++) {
      const s = sums[i];
      if (!winners.includes(i)) s.loss += weight;
      else {
        if (winners.length === 1) s.win += weight;
        else s.tie += weight;
        s.share += BigInt(share) * weight;
        if (!exact) s.squares += share * share;
      }
    }
    totalWeight += weight;
    evaluated++;
    if ((evaluated & 255) === 0) check("calculating", evaluated, total);
  }

  function availableFor(assignment: readonly [number, number][]) {
    available.length = 0;
    for (const [a, b] of assignment) occupied[a] = occupied[b] = 1;
    for (let card = 0; card < 52; card++)
      if (!occupied[card]) available.push(card);
    for (const [a, b] of assignment) {
      if (!fixed.has(a)) occupied[a] = 0;
      if (!fixed.has(b)) occupied[b] = 0;
    }
  }
  if (exact) {
    let last = 0n;
    for (const assignment of assignments) {
      availableFor(assignment.pockets);
      const weight = assignment.cumulative - last;
      last = assignment.cumulative;
      function enumerate(depth: number, from: number) {
        if (depth === missing) {
          assess(assignment.pockets, weight);
          return;
        }
        for (let i = from; i <= available.length - missing + depth; i++) {
          hand[board.length + depth] = available[i];
          enumerate(depth + 1, i + 1);
        }
      }
      enumerate(0, 0);
    }
  } else {
    for (
      let attempt = 0;
      attempt < attemptsLimit && evaluated < samples;
      attempt++
    ) {
      if ((attempt & 1023) === 0) check("calculating", evaluated, total);
      let assignment: readonly [number, number][];
      if (planComplete) {
        const index = upperBound(
          assignments.length,
          (i) => assignments[i].cumulative,
          rng.big(jointWeight),
        );
        assignment = assignments[index].pockets;
      } else {
        // Independent draws followed by whole-assignment rejection preserve the
        // distribution conditioned on legality, in any seat order.
        let legal = true;
        const placed: number[] = [];
        for (const range of ranges) {
          const index = upperBound(
            range.combos.length,
            (i) => range.cumulative[i],
            rng.big(range.total),
          );
          const cards = range.combos[index].cards;
          const [a, b] = cards;
          if (occupied[a] || occupied[b]) {
            legal = false;
            break;
          }
          occupied[a] = occupied[b] = 1;
          placed.push(a, b);
          pockets[range.seat] = cards;
        }
        for (const card of placed) occupied[card] = 0;
        if (!legal) continue;
        assignment = pockets;
      }
      availableFor(assignment);
      for (let i = 0; i < missing; i++) {
        const j = i + rng.int(available.length - i);
        [available[i], available[j]] = [available[j], available[i]];
        hand[board.length + i] = available[i];
      }
      assess(assignment, 1n);
    }
    if (evaluated < samples)
      throw new EquityError(
        "work_limit",
        "The ranges have too few collision-free deals within the simulation budget. Narrow or simplify the inputs.",
      );
  }
  check("calculating", evaluated, total);
  const ratio = (numerator: bigint, denominator = totalWeight): Ratio => ({
    numerator,
    denominator,
  });
  return {
    version: equityVersion,
    input,
    mode,
    method: exact ? ("exact" as const) : ("simulation" as const),
    playerCount: count,
    outcomes: evaluated,
    estimatedOutcomes,
    requestedSamples: exact ? null : samples,
    completedSamples: exact ? null : evaluated,
    seed: exact ? null : seed,
    exactEvaluationBudget: budget,
    legalAssignments: planComplete ? assignments.length : null,
    weightConvention: rangeCount
      ? "per combination; overlapping terms add; weights conditioned on legal joint assignments"
      : null,
    warnings: exact
      ? []
      : [
          "Sampled estimates vary by seed. Standard error measures uncertainty in expected fractional pot share.",
        ],
    players: sums.map((s) => {
      const denominator = totalWeight * BigInt(shareScale);

      const stdError =
        exact || evaluated < 2
          ? null
          : Math.sqrt(
              Number(
                BigInt(evaluated) * BigInt(s.squares) - s.share * s.share,
              ) /
                (evaluated ** 2 * (evaluated - 1) * shareScale ** 2),
            );
      return {
        equity: ratio(s.share, denominator),
        win: ratio(s.win),
        tie: ratio(s.tie),
        loss: ratio(s.loss),
        stdError,
      };
    }),
  };
}

export type EquityResult = ReturnType<typeof calculateEquity>;
