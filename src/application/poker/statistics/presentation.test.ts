import { describe, expect, it } from "vitest";
import {
  aggregateReport,
  type ReportInput,
  type Tally,
} from "@/domain/poker/statistics/aggregate";
import { decimal } from "./format";
import {
  historicalObservations,
  netBigBlinds,
  percentLabel,
} from "./presentation";
import { studyGroups } from "./study";

const cash = "USD:2";
const tally = (n: string, d: string, extra: Partial<Tally> = {}): Tally => ({
  metric: "vpip",
  coverage: "complete_import",
  reason: null,
  unit: null,
  blind: null,
  n,
  d,
  opp: d,
  selected: d,
  qualified: d,
  ...extra,
});

function sample(tallies: Tally[], count: string): ReportInput {
  return {
    recorded: count,
    selected: count,
    pending: "0",
    failed: "0",
    coverage: [],
    tallies,
    units: [{ unit: cash, selected: count, pending: "0", failed: "0" }],
  };
}

describe("statistics presentation", () => {
  it("uses weighted opportunity totals and comparative evidence", () => {
    const scopes = [
      {
        cohort: "BTN",
        sample: sample([tally("1", "1"), tally("0", "9")], "10"),
      },
      { cohort: "BB", sample: sample([tally("1", "2")], "2") },
    ];
    const groups = studyGroups(
      {
        status: {
          recorded: "12",
          known: "0",
          partial: "0",
          unknown: "0",
          core_pending: "0",
          core_failed: "0",
          advanced_pending: "0",
          advanced_failed: "0",
        },
        units: [cash],
        rows: scopes.map((scope) => ({ ...scope, version: "core-nlhe-1" })),
      },
      ["vpip"],
    );
    const [first] = historicalObservations([], groups);
    expect(first.position).toBe("BB");
    expect(percentLabel(first.value)).toBe("50.0%");
    expect(first.comparison?.position).toBe("BTN");
    expect(percentLabel(first.comparison!.value)).toBe("10.0%");
  });

  it("converts a mixed-stake exact BB/100 result to net big blinds", () => {
    const [result] = aggregateReport(
      sample(
        [
          tally("75", "1", { metric: "bb100", unit: cash, blind: "50" }),
          tally("-25", "1", { metric: "bb100", unit: cash, blind: "100" }),
        ],
        "2",
      ),
      ["bb100"],
    );
    expect(decimal(result.value)).toBe("62.50");
    expect(decimal(netBigBlinds(result) ?? null)).toBe("1.25");
    expect(netBigBlinds(undefined)).toBeUndefined();
  });
});
