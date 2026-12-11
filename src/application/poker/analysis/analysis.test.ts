import { describe, expect, test } from "vitest";
import {
  defaultConfig,
  defaultSample,
  validateConfig,
  validateSample,
  warnings,
} from "./model";
import {
  comparisonDifference,
  decode,
  encode,
  formatTally,
  readDrill,
  type Tally,
} from "./report";
import { cell } from "@/application/poker/archive/csv";

const tally = (
  n: string,
  d: string,
  unit = "rate",
  metric: Tally["metric"] = "vpip",
): Tally => ({
  n,
  d,
  unit,
  metric,
  hands: Number(d),
  qualified: Number(d),
  opportunities: d,
  pending: 0,
  failed: 0,
  selective: 0,
});

describe("M9.1 analysis contracts", () => {
  test("keeps reusable saved configurations versioned and rejects obsolete versions", () => {
    const config = { ...defaultConfig, name: "=REVIEW • 你好", favorite: true };
    expect(decode(encode(config))).toEqual(config);
    expect(() => decode("invalid")).toThrow();
    expect(() => validateConfig({ ...config, version: 3 })).toThrow(
      "unavailable version",
    );
    expect(() =>
      validateConfig({ ...config, viz: "heatmap", groups: ["position"] }),
    ).toThrow("Starting hand");
  });
  test("requires cash units, real dates, allowed locations, and bounded nesting", () => {
    const input = (node: unknown) => ({
      ...defaultSample,
      filter: { join: "and", nodes: [node] },
    });
    expect(() =>
      validateSample(input({ field: "net", op: "eq", values: ["12"] })),
    ).toThrow("currency");
    expect(() =>
      validateSample(
        input({ field: "occurred_at", op: "eq", values: ["2025-02-29"] }),
      ),
    ).toThrow("Invalid value");
    expect(() =>
      validateSample(input({ field: "_actions", op: "known", values: [] })),
    ).toThrow("supported field");
    expect(() =>
      validateSample(input({ field: "__proto__", op: "known", values: [] })),
    ).toThrow("supported field");
    let nested: unknown = { field: "position", op: "unknown", values: [] };
    for (let depth = 0; depth < 5; depth++)
      nested = { join: "or", nodes: [nested] };
    expect(() => validateSample(input(nested))).toThrow("levels");
  });
  test("normalizes cards and warns about conditioning on outcomes or opportunities", () => {
    const sample = validateSample({
      ...defaultSample,
      filter: {
        join: "or",
        nodes: [
          { field: "hole", op: "eq", values: ["Kc Ah"] },
          { field: "e:vpip", op: "eq", values: ["positive"] },
          { field: "net", op: "gt", values: ["0"], unit: "CAD:2" },
        ],
      },
    });
    expect(sample.filter.nodes[0]).toMatchObject({ values: ["Ah Kc"] });
    expect(warnings(sample)).toHaveLength(2);
  });
  test("renders weighted counts, points, currency-safe differences and unavailable evidence", () => {
    expect(formatTally(tally("5", "10"))).toBe("50.00%");
    expect(formatTally(tally("18", "90"))).toBe("20.00%");
    expect(formatTally(tally("23", "100"))).toBe("23.00%");
    expect(comparisonDifference(tally("5", "10"), tally("18", "90"))).toBe(
      "30.00 pp",
    );
    expect(
      comparisonDifference(
        tally("100", "1", "USD:2", "net"),
        tally("100", "1", "CAD:2", "net"),
      ),
    ).toBe("Unavailable");
    expect(formatTally(tally("0", "0"))).toBe("Unavailable");
    expect(formatTally(tally("4000.000001", "1", "CAD:2", "adjusted"))).toBe(
      "40.00 CAD",
    );
    expect(cell(" \t=SUM(A1)")).toBe('"\' \t=SUM(A1)"');
  });
  test("drill-down is restricted to configured metrics, group levels, and available samples", () => {
    expect(
      readDrill(
        {
          side: "b",
          first: "BTN",
          metric: "vpip",
          bucket: "numerator",
          unit: "rate",
        },
        defaultConfig,
      ),
    ).toEqual({ metric: "vpip", bucket: "numerator", unit: "rate" });
  });
});
