import { analyticalScope } from "@/application/poker/analytics/scope";
import "server-only";
import { cookies } from "next/headers";
import { library } from "@/application/poker/library/http";
import {
  financeState,
  reportZone,
  reportZoneCookie,
} from "@/application/poker/finance/filters";
import type { Query } from "@/application/poker/statistics/study";
import { AdjustmentRepository } from "@/data/supabase/adjustment-repository";
import { varianceGroups, variancePath } from "./report";

export async function variance(
  query: Query,
  method = "GET",
  origin?: string | null,
) {
  const { db, owner, repo: libraryRepo } = await library(method, origin);
  const zone = reportZone((await cookies()).get(reportZoneCookie)?.value);
  const state = financeState(query, zone);
  const text = (key: string) =>
    typeof query[key] === "string" ? query[key] : "";
  const analytical = analyticalScope(query);
  const filter = {
    ...state.scope,
    ...(query.scope === "1"
      ? {
          ...analytical.filters,
          start: analytical.params.from ?? "",
          end: analytical.filters.through?.slice(0, 10) ?? "",
          zone: "UTC",
        }
      : {}),
    mode: "cash",
    format: ["regular", "fast-fold", "unknown"].includes(text("format"))
      ? text("format")
      : "",
    size: /^(?:[2-9]|10)$/.test(text("size")) ? text("size") : "",
    state: [
      "ready",
      "failed",
      "pending",
      "excluded",
      "ordinary",
      "awaiting_net",
      "noncontender",
    ].includes(text("state"))
      ? text("state")
      : "",
    day: /^(?:\d{4}-\d\d-\d\d|Undated)$/.test(text("day")) ? text("day") : "",
  };
  const group = Object.hasOwn(varianceGroups, text("group"))
    ? text("group")
    : "street";
  return {
    ...state,
    zone,
    filter,
    group,
    repo: new AdjustmentRepository(db, owner),
    libraryRepo,
  };
}

export function varianceUrl(
  query: Query,
  extra: Record<string, string | undefined> = {},
  path = variancePath,
) {
  const allowed = [
    "range",
    "scope",
    "undated",
    "sessions",
    "sessionScope",
    "player",
    "batch",
    "capacity",
    "from",
    "to",
    "currency",
    "unit",
    "source",
    "sample",
    "small",
    "big",
    "session",
    "format",
    "size",
    "group",
    "state",
    "day",
    "page",
    "tableSize",
    "position",
    "starting",
    "series",
    "variance",
  ];
  const original = Object.fromEntries(
    Object.entries(query).filter(
      ([name, v]) =>
        allowed.includes(name) && typeof v === "string" && v.length < 400,
    ),
  );
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...original, ...extra }))
    if (typeof v === "string" && v) params.set(k, v);
  return path + (params.size ? "?" + params : "");
}
