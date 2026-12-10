import { shiftDay, shiftMonth, type Period } from "./filters";
export function financePeriodEnd(day: string, period: Period) {
  return period === "week"
    ? shiftDay(day, 6)
    : period === "month"
      ? shiftDay(shiftMonth(day.slice(0, 7), 1) + "-01", -1)
      : day;
}

export function financeDrillDates(
  day: string,
  period: Period,
  scope: { start: string; end: string },
) {
  if (day === "Undated")
    return { range: "all", from: undefined, to: undefined, undated: "true" };
  const end = financePeriodEnd(day, period);
  const last = scope.end ? shiftDay(scope.end, -1) : end;
  return {
    range: "custom",
    from: scope.start && scope.start > day ? scope.start : day,
    to: last < end ? last : end,
    undated: undefined,
  };
}
