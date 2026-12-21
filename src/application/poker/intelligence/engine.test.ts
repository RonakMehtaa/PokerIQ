import { describe, expect, it } from "vitest";
import { assess } from "./engine";
import {
  compareFamily,
  type Evidence,
} from "@/domain/poker/diagnostics/engine";
import { assessmentScope } from "./scope";
import type { Aggregate, Finance, Rate, Readiness } from "./model";

const current = assessmentScope({});
const compared = assessmentScope({
  from: "2026-12-01",
  to: "2026-12-12",
  baselineFrom: "2026-11-01",
  baselineTo: "2026-11-12",
});
const ready: Readiness = {
  selected: 120,
  selective: 0,
  core_ready: 120,
  advanced_ready: 120,
  pending: 0,
  failed: 0,
  completed_sessions: 3,
};
const rate = (
  metric: Rate["metric"],
  n: number,
  d: number,
  more: Partial<Rate> = {},
): Rate => ({
  side: "a",
  dimension: "overall",
  context: null,
  metric,
  selected: 120,
  n: String(n),
  d: String(d),
  recurring: 3,
  pending: 0,
  success:
    "22220000-0000-4000-8000-000000000001/22220000-0000-4000-8000-000000000002/7",
  other: null,
  ...more,
});
const financial = (net: string, more: Partial<Finance> = {}): Finance => ({
  side: "a",
  unit: "USD:2",
  dimension: "overall",
  context: null,
  covered: 100,
  net,
  net_bb: "-3.2",
  bb_hands: 100,
  losses: 55,
  gross_losses: "2400",
  largest_loss: "1200",
  adjusted_hands: 0,
  adjustment: null,
  loss_hand: null,
  win_hand: null,
  ...more,
});
const aggregate = (more: Partial<Aggregate> = {}): Aggregate => ({
  samples: { a: ready },
  rates: [],
  financial: [],
  mix: [],
  overlap: 0,
  ...more,
});
const entries = [
  rate("vpip", 48, 120),
  rate("pfr", 24, 120),
  rate("rfi", 20, 50),
  rate("cold_call", 18, 36),
  rate("open_limp", 5, 44),
  rate("cold_call", 12, 31, { dimension: "position", context: "BTN" }),
];

describe("game assessment rules", () => {
  it("combines recorded calling, entry and raising with a reproducible study priority", () => {
    const result = assess(aggregate({ rates: entries }), current);
    expect(result.findings.map((row) => row.rule)).toEqual([
      "participation-and-calling",
    ]);
    expect(result.priorities[0]).toMatchObject({
      claim: "recurring",
      context: { position: "BTN" },
      priority: { opportunities: 31, sessions: 3 },
    });
    expect(result.priorities[0].summary).toContain("18 of 36");
    expect(result.priorities[0].support[0]?.sequence).toBe(7);
  });

  it("keeps small samples useful and does not make selective samples representative", () => {
    const small = entries.map((row) => ({
      ...row,
      d: "12",
      n: "6",
      recurring: 1,
    }));
    const result = assess(aggregate({ rates: small }), current);
    expect(result.findings[0].claim).toBe("descriptive");
    expect(result.priorities).toEqual([]);
    expect(
      assess(
        aggregate({ rates: entries }),
        assessmentScope({ sample: "descriptive" }),
      ).priorities,
    ).toEqual([]);
  });

  it("keeps study priority invariant to contrary outcomes and never treats a loss as a mistake", () => {
    const forNet = (net: string) =>
      assess(
        aggregate({ rates: entries, financial: [financial(net)] }),
        current,
      );
    expect(forNet("3100").priorities).toEqual(forNet("-3100").priorities);
    expect(
      forNet("-3100").findings.find((row) => row.category === "results"),
    ).toMatchObject({ claim: "financial" });
    expect(
      forNet("-3100").findings.every(
        (row) => row.claim !== "potential_weakness",
      ),
    ).toBe(true);
  });

  it("uses the reconciled total and keeps alternate breakdowns and units distinct", () => {
    const rows = [
      financial("-320"),
      financial("-120", { dimension: "position", context: "BB" }),
      financial("-600", { dimension: "pot", context: "three_bet" }),
      financial("550", { unit: "CAD:2" }),
    ];
    const result = assess(aggregate({ financial: rows }), current);
    expect(result.finance.map((row) => row.net)).toEqual(["-320", "550"]);
    expect(result.findings[0].results.map((row) => row.net)).toEqual([
      "-320",
      "-120",
      "-600",
    ]);
    expect(result.findings[0].summary).toContain("50.0% of gross losses");
    expect(result.findings[1].positive).toBe(true);
  });

  it("abstains on contradictory blind distributions or pending evidence", () => {
    const unsupported = assess(
      aggregate({
        rates: [
          rate("bb_fold_steal", 5, 10),
          rate("bb_call_steal", 5, 10),
          rate("bb_raise_steal", 1, 10),
        ],
      }),
      current,
    );
    expect(unsupported.status).toBe("insufficient");
    const pending = assess(
      aggregate({
        samples: {
          a: { ...ready, pending: 120, core_ready: 0, advanced_ready: 0 },
        },
      }),
      current,
    );
    expect(pending.status).toBe("pending");
    expect(pending.findings).toEqual([]);
  });

  it("suppresses overlap and explains a pooled change driven by positions", () => {
    const byPosition = (
      side: "a" | "b",
      context: string,
      n: number,
      d: number,
    ) => rate("vpip", n, d, { side, context, dimension: "position" });
    const data = aggregate({
      samples: { a: ready, b: ready },
      rates: [
        rate("vpip", 68, 100),
        rate("vpip", 32, 100, { side: "b" }),
        byPosition("a", "BTN", 64, 80),
        byPosition("a", "BB", 4, 20),
        byPosition("b", "BTN", 16, 20),
        byPosition("b", "BB", 16, 80),
      ],
      mix: [
        { side: "a", dimension: "position", hands: 80, context: "BTN" },
        { side: "a", dimension: "position", hands: 20, context: "BB" },
        { side: "b", dimension: "position", hands: 20, context: "BTN" },
        { side: "b", dimension: "position", hands: 80, context: "BB" },
      ],
    });
    const result = assess(data, compared);
    expect(result.comparison).toContain("differ in position");
    expect(result.findings[0]).toMatchObject({
      claim: "descriptive",
      title: "The pooled shift fades at a fixed position mix",
    });
    expect(assess({ ...data, overlap: 8 }, compared).comparison).toContain(
      "share 8 hands",
    );
    expect(assess({ ...data, overlap: 8 }, compared).findings).toHaveLength(0);
  });

  it("shows no change for neutral samples and requires an explicit baseline", () => {
    const data = aggregate({
      samples: { a: ready, b: ready },
      rates: [rate("vpip", 40, 100), rate("vpip", 41, 100, { side: "b" })],
    });
    expect(assess(data, current).comparison).toBeUndefined();
    expect(assess(data, compared).comparison).toContain(
      "No measured rate moved",
    );
    expect(
      assessmentScope({ baselineFrom: "2026-11-01" }).baseline,
    ).toBeUndefined();
    const scoped = assessmentScope(
      {
        mode: "cash",
        capacity: "6",
        small: "50",
        big: "100",
        source: "import",
        range: "today",
        baselineFrom: "2026-11-01",
        baselineTo: "2026-11-12",
      },
      new Date("2026-12-01T12:00:00Z"),
    );
    expect(scoped.current.filter.nodes).toContainEqual({
      field: "scope_day",
      op: "range",
      values: ["2026-12-01", "2026-12-01"],
    });
    expect(scoped.baseline?.filter.nodes).toContainEqual({
      field: "table_size",
      op: "eq",
      values: ["6"],
    });
  });
  it("requires matching M9.2 evidence before escalating a material comparison", () => {
    const evidence = (prefix: string, count: number): Evidence => {
      const clusters = Array.from({ length: 12 }, (_, i) => ({
        id: prefix + i,
        n: count + (i % 2),
        d: 10,
      }));
      return {
        n: clusters.reduce((sum, row) => sum + row.n, 0),
        d: 120,
        hands: 120,
        ready: 120,
        pending: 0,
        failed: 0,
        selective: 0,
        clusters,
        clusterCount: 12,
        reasons: {},
      };
    };
    const a = evidence("A", 7),
      b = evidence("B", 3);
    const inference = compareFamily(
      [{ id: "vpip", a, b, seed: "assessment-golden" }],
      {
        overlap: 0,
        sameBasis: true,
        descriptive: false,
        conditioned: false,
        differences: [],
      },
    );
    const data = aggregate({
      samples: { a: ready, b: ready },
      rates: [rate("vpip", a.n, a.d), rate("vpip", b.n, b.d, { side: "b" })],
    });
    expect(assess(data, compared, inference).findings[0].claim).toBe(
      "supported_difference",
    );
    expect(
      assess(
        {
          ...data,
          rates: [
            rate("vpip", a.n - 1, a.d),
            rate("vpip", b.n, b.d, { side: "b" }),
          ],
        },
        compared,
        inference,
      ).findings[0].claim,
    ).toBe("descriptive");
  });
});
