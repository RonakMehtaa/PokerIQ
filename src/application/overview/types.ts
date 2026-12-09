export type GameMode = "cash" | "tournament";
export type DateRange = 7 | 30 | 90;

export type OverviewFilters = {
  mode: GameMode;
  days: DateRange;
  stake: number | "all";
  format: string;
};

export type FixtureSession = readonly [
  mode: GameMode,
  date: string,
  stake: number,
  format: string,
  minutes: number,
  hands: number,
  netCents: number,
  bbPer100: number,
  positions: readonly number[],
];

export type FixtureRates = readonly [
  bbPer100: number,
  vpip: number,
  pfr: number,
  threeBet: number,
  aggressionFactor: number,
];
