import { financeState, shiftDay } from "@/application/poker/finance/filters";
import { statsFilters } from "@/application/poker/statistics/filters";
import { validUnit, type Query } from "@/application/poker/statistics/study";

export const analyticalScopeVersion = "1";
const contextual = [
  "player",
  "range",
  "sessions",
  "sessionScope",
  "from",
  "to",
  "undated",
  "mode",
  "unit",
  "currency",
  "small",
  "big",
  "capacity",
  "source",
  "session",
  "batch",
  "position",
  "sample",
  "coverage",
  "tableSize",
  "pot",
  "flopCohort",
  "flopPlayers",
  "flopPosition",
  "relative",
  "aggressor",
  "depth",
  "street",
  "stealPosition",
  "cardCoverage",
  "starting",
] as const;
type ScopeKey = (typeof contextual)[number];
export type ScopeParams = Partial<Record<ScopeKey, string>>;

export const analyticalRanges = {
  all: "All time",
  today: "Today",
  yesterday: "Yesterday",
  week: "Last 7 days",
  month30: "Last 30 days",
  custom: "Custom date range",
} as const;

export function analyticalScope(query: Query, now = new Date()) {
  const filters = statsFilters(query);
  const range = typeof query.range === "string" ? query.range : undefined;
  if (range === "all") {
    delete filters.from;
    delete filters.through;
  } else if (range && range !== "custom" && filters.undated !== "true") {
    const today = now.toISOString().slice(0, 10);
    const legacy = financeState(query, "UTC", now).scope;
    const yesterday = range === "yesterday";
    const start = yesterday ? shiftDay(today, -1) : legacy.start;
    const end = yesterday ? today : legacy.end;
    if (start && end) {
      filters.from = start + "T00:00:00.000Z";
      filters.through = end + "T00:00:00.000Z";
      if (Object.hasOwn(analyticalRanges, range)) filters.range = range;
    }
  }
  const unit = validUnit(query.unit);
  const params: ScopeParams = {};
  for (const key of contextual) {
    const value =
      key === "from"
        ? filters.from?.slice(0, 10)
        : key === "to"
          ? filters.through &&
            new Date(Date.parse(filters.through) - 86_400_000)
              .toISOString()
              .slice(0, 10)
          : key === "unit"
            ? unit
            : filters[key];
    if (value) params[key] = value;
  }
  if (unit) filters.scopeUnit = unit;
  return { version: analyticalScopeVersion, params, filters };
}

export function analyticalUrl(
  path: string,
  query: Query,
  extra: Record<string, string | undefined> = {},
) {
  const values = {
    ...analyticalScope(query).params,
    scope: analyticalScopeVersion,
    ...extra,
  };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value) params.set(key, value);
  return path + (params.size ? "?" + params : "");
}

/** Carry shared inputs between pages while each page owns its contextual filters. */
export function sharedAnalyticalUrl(path: string, query: Query) {
  const { params } = analyticalScope(query);
  return analyticalUrl(path, {
    scope: "1",
    ...Object.fromEntries(sharedScopeKeys.map((key) => [key, params[key]])),
  });
}

export const sharedScopeKeys = [
  "range",
  "from",
  "to",
  "undated",
  "session",
  "sessions",
  "sessionScope",
  "mode",
  "unit",
  "currency",
  "capacity",
  "small",
  "big",
  "source",
  "player",
  "batch",
  "sample",
] as const;
