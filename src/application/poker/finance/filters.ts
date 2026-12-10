import { isUuid } from "@/application/poker/imports/model";
import {
  parameters,
  studyFilters,
  validUnit,
  type Query,
} from "@/application/poker/statistics/study";

export const reportZoneCookie = "pokeriq-report-zone";
export function reportZone(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 64 ||
    !/^[A-Za-z_+\-/0-9]+$/.test(value)
  )
    return "UTC";
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions()
      .timeZone;
  } catch {
    return "UTC";
  }
}
export function localDay(date: Date, zone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );
  return parts.year + "-" + parts.month + "-" + parts.day;
}
export function shiftDay(day: string, delta: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}
export function shiftMonth(month: string, delta: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}
export const ranges = {
  all: "All time",
  today: "Today",
  week: "Last 7 days",
  month30: "Last 30 days",
  days90: "Last 90 days",
  month: "Current month",
  year: "Current year",
  custom: "Custom dates",
};
const rawText = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
export const sessionGroups = {
  venue: "Venue",
  stakes: "Stakes",
  month: "Month",
  weekday: "Weekday",
  duration: "Duration",
  currency: "Currency",
} as const;
export const handGroups = {
  source: "Source",
  stakes: "Stakes",
  day: "Date",
  format: "Game format",
  table: "Table size",
  session: "Session",
  depth: "Stack depth",
  pot: "Pot type",
} as const;
export const periods = {
  item: "Per session or hand",
  day: "Day",
  week: "Week",
  month: "Month",
} as const;
export type Period = keyof typeof periods;
export function financeState(query: Query, zone: string, now = new Date()) {
  const filters = studyFilters(query);
  const today = localDay(now, zone);
  const datePreset = rawText(query.range, 15);
  const range = Object.hasOwn(ranges, datePreset)
    ? (datePreset as keyof typeof ranges)
    : filters.from || filters.through
      ? "custom"
      : "all";
  const start =
    range === "today"
      ? today
      : range === "week"
        ? shiftDay(today, -6)
        : range === "month30"
          ? shiftDay(today, -29)
          : range === "days90"
            ? shiftDay(today, -89)
            : range === "month"
              ? today.slice(0, 7) + "-01"
              : range === "year"
                ? today.slice(0, 4) + "-01-01"
                : range === "custom"
                  ? filters.from?.slice(0, 10)
                  : undefined;
  const through =
    range === "all"
      ? undefined
      : range === "custom"
        ? filters.through?.slice(0, 10)
        : shiftDay(today, 1);
  const source = rawText(query.source, 12);
  const venue = rawText(query.venue, 100);
  const search = rawText(query.q, 100);
  const unit = financeUnit(query.unit);
  const status = rawText(query.status, 16);
  const outcome = rawText(query.outcome, 8);
  const sort = rawText(query.sort, 12);
  const scope = {
    ...filters,
    from: "",
    through: "",
    start: start ?? "",
    end: through ?? "",
    zone,
    ...(source === "online" || source === "live" ? { source } : {}),
    venue,
    q: search,
    ...(query.undated === "true" ? { undated: "true" } : {}),
    ...(unit ? { unit } : {}),
    status: ["complete", "incomplete", "active"].includes(status) ? status : "",
    outcome: ["win", "loss", "even"].includes(outcome) ? outcome : "",
    sort: ["oldest", "net", "hours", "hands"].includes(sort) ? sort : "recent",
  };
  delete (scope as Record<string, string>).from;
  delete (scope as Record<string, string>).through;
  const dateTitle =
    start || through
      ? `${start ?? "Any start"} – ${through ? shiftDay(through, -1) : "Present"}`
      : "All time";
  return { scope, range, today, dateTitle, unit };
}
export function financeUrl(
  path: string,
  query: Query = {},
  extra: Record<string, string | undefined> = {},
) {
  const values = { ...parameters(query) };
  for (const key of [
    "source",
    "range",
    "venue",
    "q",
    "group",
    "period",
    "basis",
    "style",
    "cards",
    "status",
    "outcome",
    "sort",
    "a",
    "b",
    "month",
    "compare",
    "venueA",
    "venueB",
    "stakeA",
    "stakeB",
    "reconciled",
    "unit",
    "measurement",
    "undated",
  ])
    if (typeof query[key] === "string" && query[key]!.length <= 120)
      values[key] = query[key] as string;
  const search = new URLSearchParams(
    Object.entries({ ...values, ...extra }).filter(
      (item): item is [string, string] => Boolean(item[1]),
    ),
  );
  return path + (search.size ? "?" + search : "");
}
export const periodParam = (value: unknown): Period =>
  typeof value === "string" && Object.hasOwn(periods, value)
    ? (value as Period)
    : "day";
export const sessionId = (value: unknown) => (isUuid(value) ? value : null);

export function financeUnit(value: unknown) {
  return typeof value === "string" && /^tourmoney:[A-Z]{3}:[0-6]$/.test(value)
    ? value
    : validUnit(value);
}
