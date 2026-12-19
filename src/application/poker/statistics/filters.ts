import { positions } from "@/domain/poker/hand";
import { coverageKinds, metricKeys } from "@/domain/poker/statistics/model";
import { advancedKeys } from "@/domain/poker/statistics/advanced-model";
import type { StatisticsMetric } from "@/domain/poker/statistics/aggregate";
import { startingHand } from "@/domain/poker/statistics/starting-hand";
import type { Card } from "@/domain/poker/hand";
import { isUuid } from "@/application/poker/imports/model";

export const analyticalDimensions = {
  tableSize: ["2", "3", "4", "5", "6", "7", "8", "9", "10", "unknown"],
  pot: [
    "limped",
    "unraised",
    "single_raised",
    "three_bet",
    "four_bet_plus",
    "unknown",
  ],
  flopCohort: ["heads_up", "multiway", "no_flop", "unknown"],
  flopPlayers: ["0", "2", "3", "4", "5", "6", "7", "8", "9", "10", "unknown"],
  flopPosition: ["ip", "oop", "first", "middle", "last", "unknown"],
  relative: ["ip", "oop", "first", "middle", "last", "unknown"],
  aggressor: ["yes", "no", "none", "unknown"],
  depth: ["under20", "20to39", "40to79", "80to119", "120plus", "unknown"],
  street: ["preflop", "flop", "turn", "river"],
  stealPosition: ["CO", "BTN", "SB", "BTN_SB"],
  cardCoverage: ["known", "partial", "unknown"],
} as const;
export type StatsFilters = Record<string, string>;
function date(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return null;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value)
    ? ms
    : null;
}
export function statsFilters(
  input: Record<string, string | string[] | undefined>,
) {
  const result: StatsFilters = {};
  const from = typeof input.from === "string" ? date(input.from) : null;
  const through = typeof input.to === "string" ? date(input.to) : null;
  if (from !== null) result.from = new Date(from).toISOString();
  if (through !== null)
    result.through = new Date(through + 86_400_000).toISOString();
  for (const [key, options] of Object.entries({
    ...analyticalDimensions,
    mode: ["cash", "tournament"],
    source: ["import", "live", "manual"],
    sample: ["descriptive"],
    coverage: coverageKinds,
    position: [...positions, "unknown"],
    capacity: ["2", "3", "4", "5", "6", "7", "8", "9", "10"],
  })) {
    const value = input[key];
    if (typeof value === "string" && options.some((v) => v === value))
      result[key] = value;
  }
  if (typeof input.starting === "string") {
    const value = input.starting.trim();
    if (value.toLowerCase() === "unknown") result.starting = "unknown";
    else if (/^[2-9TJQKA]{2}[so]?$/i.test(value)) {
      const [a, b] = value.toUpperCase();
      const first = (a + "s") as Card;
      const second = (b +
        (value.toLowerCase().endsWith("s") ? "s" : "h")) as Card;
      const normalized = startingHand(first, second).className;
      if (normalized?.length === value.length) result.starting = normalized;
    }
  }
  if (input.undated === "include") result.undated = "include";
  if (input.undated === "true") {
    result.undated = "true";
    delete result.from;
    delete result.through;
  }
  if (
    input.scope === "1" &&
    typeof input.unit === "string" &&
    (/^[A-Z]{3}:[0-6]$/.test(input.unit) ||
      (input.unit.startsWith("chips:") && isUuid(input.unit.slice(6))))
  )
    result.scopeUnit = input.unit;
  if (isUuid(input.batch)) result.batch = input.batch;
  if (input.player === "all" || isUuid(input.player))
    result.player = input.player;
  const sessions = sessionSelection(input.sessions);
  if (sessions.length) result.sessions = sessions.join(",");
  else if (isUuid(input.session)) result.session = input.session;
  else if (input.sessionScope === "latest") result.sessionScope = "latest";
  if (typeof input.currency === "string" && /^[A-Z]{3}$/.test(input.currency))
    result.currency = input.currency;
  for (const field of ["small", "big"])
    if (
      typeof input[field] === "string" &&
      /^(?:0|[1-9]\d{0,18})$/.test(input[field])
    )
      result[field] = input[field];
  return result;
}
export function drillParam(value: unknown): StatisticsMetric | null {
  return [...metricKeys, ...advancedKeys].find((key) => key === value) ?? null;
}

export function sessionSelection(value: string | string[] | undefined) {
  return [
    ...new Set(
      (Array.isArray(value) ? value : (value?.split(",") ?? [])).filter(isUuid),
    ),
  ].slice(0, 10);
}
