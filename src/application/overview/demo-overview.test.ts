import { describe, expect, it } from "vitest";
import {
  defaultFilters,
  getDemoOverview,
  overviewOptions,
} from "./demo-overview";

describe("synthetic overview", () => {
  it("keeps cash totals, chart series, and positions in agreement", () => {
    const view = getDemoOverview(defaultFilters);
    expect(view.series.at(-1)?.dollars).toBe(view.netCents / 100);
    expect(view.series.reduce((sum, point) => sum + point.hands, 0)).toBe(
      view.hands,
    );
    expect(
      view.positionTotals.reduce(
        (sum, point) => sum + Math.round(point.total * 100),
        0,
      ),
    ).toBe(view.netCents);
    expect(view.recentSessions[0].date).toBe(view.endDate);
  });

  it("applies mode, inclusive date range, stakes, and format to one dataset", () => {
    const view = getDemoOverview({
      mode: "tournament",
      days: 7,
      stake: 2200,
      format: "sit-and-go",
    });
    expect(view.startDate).toBe("2026-11-30");
    expect(view.sessionCount).toBe(1);
    expect(view.recentSessions[0]).toMatchObject({
      stake: 2200,
      format: "sit-and-go",
      date: "2026-12-03",
    });
    expect(view.rates?.[0]).toBe(view.recentSessions[0].bbPer100);
  });

  it("provides rates for every nonempty supported filter combination", () => {
    for (const mode of ["cash", "tournament"] as const) {
      const { stakes, formats } = overviewOptions[mode];
      for (const days of [7, 30, 90] as const) {
        for (const stake of ["all", ...stakes] as const) {
          for (const format of ["all", ...formats.map(({ value }) => value)]) {
            const view = getDemoOverview({ mode, days, stake, format });
            expect(Boolean(view.rates)).toBe(view.sessionCount > 0);
          }
        }
      }
    }
  });
});
