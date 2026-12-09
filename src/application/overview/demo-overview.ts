import { fixtureRates, fixtureSessions } from "./fixtures";
import type { GameMode, OverviewFilters } from "./types";

export const defaultFilters: OverviewFilters = {
  mode: "cash",
  days: 30,
  stake: "all",
  format: "all",
};

export const overviewOptions = {
  cash: {
    stakes: [50, 100],
    formats: [
      { value: "six-max", label: "6-max" },
      { value: "full-ring", label: "Full ring" },
    ],
  },
  tournament: {
    stakes: [1100, 2200],
    formats: [
      { value: "mtt", label: "Multi-table" },
      { value: "sit-and-go", label: "Sit & Go" },
    ],
  },
} satisfies Record<
  GameMode,
  { stakes: number[]; formats: { value: string; label: string }[] }
>;

const endDate = "2026-12-06";
const positions = ["EP", "MP", "CO", "BTN", "SB", "BB"] as const;

export function getDemoOverview(filters: OverviewFilters) {
  const start = new Date(`${endDate}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 1 - filters.days);
  const startDate = start.toISOString().slice(0, 10);
  const sessions = fixtureSessions
    .filter(
      ([mode, date, stake, format]) =>
        mode === filters.mode &&
        date >= startDate &&
        date <= endDate &&
        (filters.stake === "all" || stake === filters.stake) &&
        (filters.format === "all" || format === filters.format),
    )
    .map(
      ([
        ,
        date,
        stake,
        format,
        minutes,
        hands,
        netCents,
        bbPer100,
        positionResults,
      ]) => ({
        date,
        stake,
        format,
        minutes,
        hands,
        netCents,
        bbPer100,
        positionResults,
      }),
    );

  let netCents = 0;
  let hands = 0;
  const series = [...sessions].reverse().map((session) => {
    netCents += session.netCents;
    hands += session.hands;
    return {
      date: session.date,
      dollars: netCents / 100,
      hands: session.hands,
    };
  });

  const positionTotals = positions.map((label, index) => {
    const total = sessions.reduce(
      (sum, session) => sum + session.positionResults[index],
      0,
    );
    return { label, total: filters.mode === "cash" ? total / 100 : total };
  });

  return {
    startDate,
    endDate,
    hands,
    netCents,
    sessionCount: sessions.length,
    recentSessions: sessions.slice(0, 5),
    series,
    positionTotals,
    rates:
      fixtureRates[
        [filters.mode, filters.days, filters.stake, filters.format].join("/")
      ],
  };
}
