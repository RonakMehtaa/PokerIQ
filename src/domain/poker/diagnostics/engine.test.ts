import { describe, expect, test } from "vitest";
import {
  adjustment,
  clusterBootstrap,
  compare,
  compareFamily,
  sensitivity,
  totalVariation,
  wilson,
  type Context,
  type Evidence,
  type Cluster,
} from "./engine";
const standard: Context = {
  overlap: 0,
  sameBasis: true,
  descriptive: false,
  conditioned: false,
  differences: [],
};
const evidence = (
  n: number,
  d: number,
  parts: Cluster[] = [],
  hands = d,
): Evidence => ({
  n,
  d,
  hands,
  ready: hands,
  pending: 0,
  failed: 0,
  selective: 0,
  clusters: parts,
  clusterCount: parts.length,
  reasons: {},
});
const input = (a: Evidence, b: Evidence | null) => ({
  id: "vpip",
  a,
  b,
  seed: "original-fixture",
});
function sessions(prefix: string, base: number) {
  return Array.from({ length: 12 }, (_, i) => ({
    id: prefix + i,
    n: base + (i % 3),
    d: 30,
  }));
}
const total = (items: Cluster[]) =>
  evidence(
    items.reduce((s, c) => s + c.n, 0),
    items.reduce((s, c) => s + c.d, 0),
    items,
  );

describe("historical diagnostic acceptance vectors", () => {
  test("A: twelve opportunities remain insufficient in ten thousand hands", () => {
    const result = compare(
      input(evidence(6, 12, [], 10000), evidence(80, 200)),
      standard,
    );
    expect(result.a.d).toBe(12);
    expect(result.state).toBe("insufficient_sample");
    expect(result.test).toBeNull();
  });
  test("B/C: equal observed proportions and independently tabulated Wilson widths", () => {
    const equal = compare(
      input(evidence(50, 100), evidence(100, 200)),
      standard,
    );
    expect(equal).toMatchObject({
      observed: 0.5,
      reference: 0.5,
      delta: 0,
      state: "no_material_difference",
    });
    expect(wilson(5, 10)![0]).toBeCloseTo(0.23659309, 7);
    expect(wilson(5, 10)![1]).toBeCloseTo(0.76340691, 7);
    expect(wilson(500, 1000)![0]).toBeCloseTo(0.4690696, 6);
    expect(wilson(500, 1000)![1]).toBeCloseTo(0.5309304, 6);
  });
  test("D: shared hands and independently shared sessions suppress significance", () => {
    const a = total(sessions("a", 16)),
      b = total(sessions("b", 11));
    expect(compare(input(a, b), { ...standard, overlap: 3 })).toMatchObject({
      test: null,
      state: "descriptive",
    });
    const overlap = total(sessions("a", 11));
    expect(compare(input(a, overlap), standard)).toMatchObject({
      test: null,
      state: "descriptive",
      sharedSessions: 12,
    });
  });
  test("E: selective evidence remains descriptive even with many opportunities", () => {
    const a = total(sessions("a", 16)),
      b = total(sessions("b", 11));
    const result = compare(input({ ...a, selective: a.hands }, b), {
      ...standard,
      descriptive: true,
    });
    expect(result).toMatchObject({ test: null, state: "descriptive" });
    expect(result.limits.join(" ")).toMatch(/recorded hands/);
  });
  test("F: BH/Yekutieli correction and eligible family across supported metrics", () => {
    expect(adjustment([0.01, 0.04, 0.03, 0.002], "bh")).toEqual([
      0.02, 0.04, 0.04, 0.008,
    ]);
    const by = adjustment([0.01, 0.04, 0.03, 0.002]);
    [0.041666667, 0.083333333, 0.083333333, 0.016666667].forEach((x, i) =>
      expect(by[i]).toBeCloseTo(x, 8),
    );
    const a = total(sessions("a", 18)),
      b = total(sessions("b", 10));
    const rows = compareFamily(
      [
        input(a, b),
        { ...input(evidence(4, 5), b), id: "pfr" },
        { ...input(a, b), id: "three_bet" },
      ],
      standard,
    );
    expect(rows.map((r) => r.family)).toEqual([2, 2, 2]);
    expect(rows[1].adjusted).toBeNull();
    expect(rows[0].adjusted).toBeCloseTo(1.5 / 8193, 10);
  });
  test("G: one unusually large cluster dominates the direction", () => {
    const a = total([{ id: "large", n: 225, d: 300 }, ...sessions("a", 11)]);
    const b = total(sessions("b", 12));
    const result = sensitivity(a, b)!;
    expect(result.concentration).toBeCloseTo(300 / 660);
    expect(result.min).toBeLessThan(0);
    expect(result.unstable).toBe(true);
    expect(compare(input(a, b), standard).test).toBeNull();
  });
  test("Wilson edge cases, pending and incompatible bases", () => {
    expect(wilson(0, 0)).toBeNull();
    expect(wilson(6, 5)).toBeNull();
    expect(wilson(0, 10)).toEqual([0, expect.closeTo(0.2775328, 7)]);
    expect(wilson(10, 10)).toEqual([expect.closeTo(0.7224672, 7), 1]);
    const a = evidence(10, 30),
      b = evidence(30, 100);
    expect(
      compare(input({ ...a, ready: 5, pending: 25 }, b), standard).state,
    ).toBe("pending");
    expect(compare(input({ ...a, ready: 5 }, b), standard).state).toBe(
      "insufficient_coverage",
    );
    expect(compare(input(a, b), { ...standard, sameBasis: false }).state).toBe(
      "incompatible",
    );
    expect(
      compare(input(total(sessions("a", 18)), total(sessions("b", 10))), {
        ...standard,
        conditioned: true,
      }).test,
    ).toBeNull();
    expect(totalVariation({ a: 3, b: 1 }, { a: 1, b: 3 })).toBe(0.5);
  });
  test("cluster draws reproduce and manual references remain descriptive", () => {
    const a = sessions("a", 17),
      b = sessions("b", 10);
    const observed = 7 / 30;
    const expected = clusterBootstrap(a, b, observed, "fixture", 512);
    expect(
      clusterBootstrap([...a].reverse(), b, observed, "fixture", 512),
    ).toEqual(expected);
    expect(expected.difference[0]).toBeGreaterThan(0.2);
    expect(expected.p).toBe(1 / 513);
    const result = compare({ ...input(total(a), null), manual: 0.5 }, standard);
    expect(result).toMatchObject({
      reference: 0.5,
      state: "descriptive",
      test: null,
    });
  });
});

test.skipIf(process.env.POKERIQ_DIAGNOSTIC_BENCHMARK !== "1")(
  "benchmarks 10,000 synthetic opportunity observations",
  () => {
    const started = performance.now();
    const make = (side: string, offset: number) =>
      Array.from({ length: 100 }, (_, i) => ({
        id: side + i,
        n: (i + offset) % 34,
        d: 50,
      }));
    const a = total(make("a", 10)),
      b = total(make("b", 23));
    const raw = performance.now();
    for (let i = 0; i < 10000; i++) wilson(i % 50, 50);
    const intervals = performance.now();
    const complete = compareFamily(
      Array.from({ length: 12 }, (_, i) => ({
        ...input(a, b),
        id: "metric:" + i,
        seed: "bench:" + i,
      })),
      standard,
    );
    const finished = performance.now();
    console.log({
      observationCount: a.d + b.d,
      sessionCount: a.clusterCount + b.clusterCount,
      aggregationMs: raw - started,
      wilson10000Ms: intervals - raw,
      familyMs: finished - intervals,
      rssMiB: Math.round(process.memoryUsage().rss / 1048576),
    });
    expect(complete.every((r) => r.family === 12)).toBe(true);
  },
);
