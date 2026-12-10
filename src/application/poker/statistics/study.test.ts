import { expect, test } from "vitest";
import { matrix, studyGroups, studyUrl, validUnit } from "./study";
import type { StudyInput } from "./study";
import type { ReportInput } from "@/domain/poker/statistics/aggregate";

test("the 13-by-13 matrix has pairs on the diagonal, suited above, and offsuit below", () => {
  expect(new Set(matrix).size).toBe(169);
  expect(matrix).toHaveLength(169);
  expect(matrix[0]).toBe("AA");
  expect(matrix[1]).toBe("AKs");
  expect(matrix[13]).toBe("AKo");
  expect(matrix[14]).toBe("KK");
  expect(matrix.at(-1)).toBe("22");
  for (const [index, name] of matrix.entries()) {
    const row = Math.floor(index / 13),
      col = index % 13;
    if (row === col) expect(name[0]).toBe(name[1]);
    else expect(name.endsWith(row < col ? "s" : "o")).toBe(true);
  }
});

test("grouping preserves exact opportunity denominators and unresolved metrics", () => {
  const clean: ReportInput = {
    recorded: "4",
    selected: "4",
    pending: "0",
    failed: "0",
    units: [],
    coverage: [],
    tallies: [],
  };
  const base = {
    unit: null,
    reason: null,
    coverage: "complete_import" as const,
    blind: null,
    selected: "2",
    qualified: "2",
    n: "1",
    d: "2",
    opp: "2",
  };
  const data: StudyInput = {
    units: [],
    status: {
      recorded: "4",
      known: "4",
      partial: "0",
      unknown: "0",
      core_pending: "0",
      core_failed: "0",
      advanced_pending: "1",
      advanced_failed: "0",
    },
    rows: [
      {
        version: "advanced-nlhe-1",
        cohort: "AQs",
        sample: {
          ...clean,
          pending: "1",
          tallies: [{ ...base, metric: "rfi", n: "1", d: "3", opp: "3" }],
        },
      },
      {
        version: "core-nlhe-1",
        cohort: "AQs",
        sample: { ...clean, tallies: [{ ...base, metric: "vpip" }] },
      },
    ],
  };
  const group = studyGroups(data, ["vpip", "rfi", "wtsd"]).get("AQs")!;
  expect(group.recorded).toBe(4n);
  expect(group.metrics.find((r) => r.metric === "vpip")?.value).toEqual({
    numerator: 1n,
    denominator: 2n,
  });
  expect(group.metrics.find((r) => r.metric === "rfi")).toMatchObject({
    value: { numerator: 1n, denominator: 3n },
    incomplete: true,
  });
  expect(group.metrics.find((r) => r.metric === "wtsd")?.value).toBeNull();
});

test("report navigation preserves validated compatible filters", () => {
  expect(
    studyUrl(
      "/reports/positions",
      {
        from: "2026-01-01",
        to: "2026-02-05",
        mode: "cash",
        sample: "descriptive",
        owner_id: "bad",
        cell: "AA",
      },
      { view: "multiway" },
    ),
  ).toBe(
    "/reports/positions?from=2026-01-01&to=2026-02-05&mode=cash&sample=descriptive&view=multiway",
  );
  expect(validUnit("USD:2")).toBe("USD:2");
  expect(validUnit("USD:8")).toBeUndefined();
});
