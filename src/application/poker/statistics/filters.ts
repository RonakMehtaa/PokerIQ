import { positions } from "@/domain/poker/hand";
import {
  coverageKinds,
  metricKeys,
  type Metric,
} from "@/domain/poker/statistics/model";
import { isUuid } from "@/application/poker/imports/model";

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
  if (input.player === "all" || isUuid(input.player))
    result.player = input.player;
  if (isUuid(input.session)) result.session = input.session;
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
export function drillParam(value: unknown): Metric | null {
  return metricKeys.find((key) => key === value) ?? null;
}
