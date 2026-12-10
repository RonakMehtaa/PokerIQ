import "server-only";
import { cookies } from "next/headers";
import { statistics } from "@/application/poker/statistics/http";
import {
  financeState,
  localDay,
  reportZone,
  reportZoneCookie,
  type Period,
} from "./filters";
import type { Query } from "@/application/poker/statistics/study";

export async function finance(query: Query) {
  const zone = reportZone((await cookies()).get(reportZoneCookie)?.value);
  const state = financeState(query, zone);
  const repo = await statistics();
  return { repo, state, zone };
}
export async function financeData(
  query: Query,
  group = "venue",
  period: Period = "day",
  measure = "money",
  offset = 0,
  calendar?: string,
) {
  const { repo, state, zone } = await finance(query);
  const selectedMonth =
    typeof query.month === "string" &&
    /^20\d{2}-(?:0[1-9]|1[0-2])$/.test(query.month)
      ? query.month
      : localDay(new Date(), zone).slice(0, 7);
  const sessionScope = { ...state.scope, calendar: calendar ?? selectedMonth };
  const [sessions, hands, options] = await Promise.all([
    repo.sessionFinance(sessionScope, group, period, offset),
    repo.handFinance(state.scope, group, period, measure),
    repo.options(),
  ]);
  return { repo, state, zone, sessions, hands, options };
}
