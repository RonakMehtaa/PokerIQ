import { scopedSample } from "@/application/poker/analysis/scoped-sample";
import {
  analyticalScope,
  sharedScopeKeys,
} from "@/application/poker/analytics/scope";
import type { Query } from "@/application/poker/statistics/study";
import type { Scope } from "./model";

const comparisonKeys = [
  "baselineFrom",
  "baselineTo",
  "baselineSessions",
] as const;

export function assessmentScope(query: Query, now = new Date()): Scope {
  const shared = Object.fromEntries(
    sharedScopeKeys.map((key) => [key, query[key]]),
  );
  const { params } = analyticalScope(
    { ...shared, position: query.position },
    now,
  );
  const baseline = analyticalScope(
    {
      from: query.baselineFrom,
      to: query.baselineTo,
      sessions: query.baselineSessions,
    },
    now,
  ).params;
  const baselineParams = baseline.sessions
    ? { sessions: baseline.sessions }
    : baseline.from && baseline.to
      ? { from: baseline.from, to: baseline.to }
      : undefined;
  const context = {
    mode: params.mode,
    unit: params.unit,
    currency: params.currency,
    source: params.source,
    player: params.player,
    small: params.small,
    big: params.big,
    capacity: params.capacity,
    position: params.position,
    sample: params.sample,
  };
  return {
    params,
    current: scopedSample(params),
    baseline: baselineParams
      ? scopedSample({ ...context, ...baselineParams })
      : undefined,
    baselineParams,
  };
}

export function assessmentControls(query: Query) {
  return Object.fromEntries(
    comparisonKeys.map((key) => {
      const value = query[key];
      return [key, Array.isArray(value) ? value.join(",") : value];
    }),
  );
}
