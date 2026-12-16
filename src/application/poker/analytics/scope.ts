import { financeState } from "@/application/poker/finance/filters";
import { statsFilters } from "@/application/poker/statistics/filters";
import { validUnit, type Query } from "@/application/poker/statistics/study";

export const analyticalScopeVersion = "1";
const contextual = [
  "player",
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

export function analyticalScope(query: Query) {
  const filters = statsFilters(query);
  if (
    query.range &&
    query.range !== "all" &&
    !filters.undated &&
    !filters.from &&
    !filters.through
  ) {
    const legacy = financeState(query, "UTC").scope;
    if (legacy.start) filters.from = legacy.start + "T00:00:00.000Z";
    if (legacy.end) filters.through = legacy.end + "T00:00:00.000Z";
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
