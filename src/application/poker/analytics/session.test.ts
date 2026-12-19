import { describe, expect, it } from "vitest";
import { analyticalScope, sharedAnalyticalUrl } from "./scope";
import { comparisonScope, positionMixComparison } from "./session";
import { conditions } from "@/application/poker/analysis/model";

const first = "99127020-0000-4000-8000-000000000001";
const second = "99127020-0000-4000-8000-000000000002";
const now = new Date("2026-03-08T01:10:00Z");
const sessions = [
  {
    id: first,
    label: "Crosses midnight",
    started_at: "2026-03-07T23:00:00Z",
    ended_at: "2026-03-08T02:00:00Z",
  },
  {
    id: second,
    label: "Earlier",
    started_at: "2026-03-07T21:00:00Z",
    ended_at: "2026-03-07T23:30:00Z",
  },
];

describe("historical analytical windows", () => {
  it("uses UTC date boundaries even during an offset transition", () => {
    expect(analyticalScope({ range: "yesterday" }, now).filters).toMatchObject({
      from: "2026-03-07T00:00:00.000Z",
      through: "2026-03-08T00:00:00.000Z",
    });
    expect(
      analyticalScope({ range: "week", undated: "include" }, now).filters,
    ).toMatchObject({
      from: "2026-03-02T00:00:00.000Z",
      through: "2026-03-09T00:00:00.000Z",
      undated: "include",
    });
    expect(
      analyticalScope({ range: "all", from: "2026-03-01" }, now).filters.from,
    ).toBeUndefined();
  });

  it("preserves the same validated sessions across analytical pages", () => {
    const href = sharedAnalyticalUrl("/players", {
      sessions: [first, "invalid", first, second],
      pot: "limped",
      mode: "cash",
    });
    const forwarded = new URL(href, "http://localhost");
    expect(forwarded.searchParams.get("sessions")).toBe(first + "," + second);
    expect(forwarded.searchParams.get("mode")).toBe("cash");
    expect(forwarded.searchParams.has("pot")).toBe(false);
  });

  it("uses disjoint calendar windows and excludes a selected session from its baseline", () => {
    const weekly = comparisonScope({ preset: "week" }, sessions, now);
    expect(conditions(weekly.a!.filter)[0].values).toEqual([
      "2026-03-02",
      "2026-03-08",
    ]);
    expect(conditions(weekly.b!.filter)[0].values).toEqual([
      "2026-02-23",
      "2026-03-01",
    ]);
    const baseline = comparisonScope(
      { preset: "baseline", a: second },
      sessions,
      now,
    );
    expect(conditions(baseline.a!.filter)[0].values).toEqual([second]);
    expect(conditions(baseline.b!.filter)).toContainEqual({
      field: "session_id",
      op: "not_in",
      values: [second],
    });
  });
});

it("separates a position-mix shift from a change in matched VPIP", () => {
  const group = (sample: "a" | "b", g1: string, n: number, d: number) => ({
    sample,
    g1,
    g2: "",
    hands: d,
    metrics: [
      {
        metric: "vpip" as const,
        unit: "rate",
        hands: d,
        qualified: d,
        n: String(n),
        d: String(d),
        opportunities: String(d),
        pending: 0,
        failed: 0,
        selective: 0,
      },
    ],
  });
  const groups = [
    group("a", "UTG", 20, 200),
    group("a", "BTN", 80, 100),
    group("b", "UTG", 10, 100),
    group("b", "BTN", 160, 200),
  ];
  expect(positionMixComparison(groups)?.raw).toBeCloseTo(-23.3333);
  expect(positionMixComparison(groups)?.matched).toBe(0);
  expect(positionMixComparison(groups.slice(0, 3))).toBeNull();
});
