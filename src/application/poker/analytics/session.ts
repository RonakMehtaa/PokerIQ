import { analyticalScope, type ScopeParams } from "./scope";
import { shiftDay } from "@/application/poker/finance/filters";
import { scopedSample } from "@/application/poker/analysis/scoped-sample";
import { sessionSelection } from "@/application/poker/statistics/filters";
import type { Query } from "@/application/poker/statistics/study";
import type { Node } from "@/application/poker/analysis/model";

export type SessionList = {
  count: number;
  observed: number;
  trend: SessionTrendPoint[];
  rows: {
    id: string;
    label: string | null;
    mode: string;
    namespace: string;
    unit: string | null;
    started_at: string | null;
    first_hand: string | null;
    first_recorded: string | null;
    ended_at: string | null;
    hands: number;
    reconciled: number;
    pending: number;
    failed: number;
    seconds: number | null;
    stake: string | null;
    net: string | null;
    bb100: string | null;
  }[];
};

export type SessionTrendPoint = {
  id: string;
  label: string | null;
  unit: string;
  moment: string;
  source_clock: boolean;
  hands: number;
  reconciled: number;
  net: string | null;
  cumulative: string | null;
  vpip_n: string | null;
  vpip_d: string | null;
  rolling_vpip: string | null;
};

type SessionChoice = {
  id: string;
  label: string | null;
  started_at: string | null;
  ended_at: string | null;
  first_recorded?: string | null;
  last_recorded?: string | null;
};
export const comparisonPresets = {
  previous: "Latest session vs previous session",
  baseline: "Selected or latest session vs previous 30 days",
  week: "Last 7 days vs preceding 7 days",
  month: "Last 30 days vs preceding 30 days",
  custom: "Custom sessions or dates",
} as const;

export function comparisonScope(
  query: Query,
  sessions: SessionChoice[],
  now = new Date(),
) {
  const selectedA = sessionSelection(query.a);
  const selectedB = sessionSelection(query.b);
  const preset =
    typeof query.preset === "string" &&
    Object.hasOwn(comparisonPresets, query.preset)
      ? (query.preset as keyof typeof comparisonPresets)
      : selectedA.length || selectedB.length
        ? "custom"
        : "previous";
  const end = (s: SessionChoice) => s.ended_at ?? s.last_recorded ?? "";
  const start = (s: SessionChoice) => s.started_at ?? s.first_recorded ?? "";
  const completed = sessions
    .filter((s) => end(s))
    .sort(
      (a, b) =>
        end(b).slice(0, 10).localeCompare(end(a).slice(0, 10)) ||
        Number(!!b.ended_at) - Number(!!a.ended_at) ||
        end(b).localeCompare(end(a)) ||
        start(b).localeCompare(start(a)) ||
        b.id.localeCompare(a.id),
    );
  const latest = completed[0],
    previous = completed[1];
  let shared: ScopeParams = analyticalScope(query, now).params;
  const {
    from,
    to,
    range,
    undated,
    session,
    sessions: sessionIds,
    sessionScope,
    ...context
  } = shared;
  shared = context;
  const custom = (side: "a" | "b", ids: string[]) => {
    if (ids.length) return { sessions: ids.join(",") };
    const dates = analyticalScope({
      from: query[side + "From"],
      to: query[side + "To"],
    }).params;
    return dates.from || dates.to ? dates : null;
  };
  let a: ScopeParams | null = custom("a", selectedA),
    b: ScopeParams | null = custom("b", selectedB);
  let extra: Node[] = [];
  if (preset === "previous" || preset === "baseline") {
    const current =
      preset === "baseline" && selectedA.length === 1
        ? (completed.find((session) => session.id === selectedA[0]) ?? latest)
        : latest;
    a = current ? { session: current.id } : null;
    b = previous ? { session: previous.id } : null;
    if (preset === "baseline") {
      const day = current && start(current).slice(0, 10);
      b = day ? { from: shiftDay(day, -30), to: shiftDay(day, -1) } : null;
      if (current)
        extra = [
          {
            join: "or",
            nodes: [
              { field: "session_id", op: "not_in", values: [current.id] },
              { field: "session_id", op: "unknown", values: [] },
            ],
          },
        ];
    }
  } else if (preset === "week" || preset === "month") {
    const end = now.toISOString().slice(0, 10),
      days = preset === "week" ? 7 : 30;
    a = { from: shiftDay(end, -days + 1), to: end };
    b = { from: shiftDay(end, -2 * days + 1), to: shiftDay(end, -days) };
  } else if (
    !a &&
    (session || sessionIds || sessionScope || from || to || range || undated)
  ) {
    a = { session, sessions: sessionIds, sessionScope, from, to, undated };
  }
  if (preset === "custom" && selectedA.length && b && (b.from || b.to)) {
    extra = [
      {
        join: "or",
        nodes: [
          { field: "session_id", op: "not_in", values: selectedA },
          { field: "session_id", op: "unknown", values: [] },
        ],
      },
    ];
  }
  const title = (scope: ScopeParams | null) => {
    if (!scope) return "Select a sample";
    const ids = (scope.sessions ?? scope.session)?.split(",");
    if (ids?.length)
      return ids
        .map(
          (id) =>
            sessions.find((s) => s.id === id)?.label ?? "Selected session",
        )
        .join(" · ");
    if (scope.sessionScope) return "Latest session";
    return `${scope.from ?? "Any start"} – ${scope.to ?? "Present"} UTC`;
  };
  return {
    preset,
    selectedA,
    selectedB,
    shared,
    labels: [title(a), title(b)],
    a: a && scopedSample({ ...shared, ...a }),
    b: b && scopedSample({ ...shared, ...b }, extra),
  };
}

/** A descriptive VPIP contrast after applying the same position weights. */
export function positionMixComparison(
  groups: import("@/application/poker/analysis/report").GroupResult[],
) {
  const rates = {
    a: new Map<string, { n: number; d: number }>(),
    b: new Map<string, { n: number; d: number }>(),
  };
  for (const group of groups) {
    const tally = group.metrics.find(
      (row) => row.metric === "vpip" && row.unit === "rate",
    );
    if (!tally || tally.n === null || tally.d === null || Number(tally.d) === 0)
      continue;
    rates[group.sample].set(group.g1, {
      n: Number(tally.n),
      d: Number(tally.d),
    });
  }
  const keys = new Set([...rates.a.keys(), ...rates.b.keys()]);
  let aN = 0,
    aD = 0,
    bN = 0,
    bD = 0,
    expectedB = 0;
  for (const key of keys) {
    const first = rates.a.get(key),
      second = rates.b.get(key);
    if (key === "\u001e" || !first || !second || first.d < 20 || second.d < 20)
      return null;
    aN += first.n;
    aD += first.d;
    bN += second.n;
    bD += second.d;
    expectedB += (first.d * second.n) / second.d;
  }
  if (aD < 100 || bD < 100) return null;
  return {
    raw: 100 * (aN / aD - bN / bD),
    matched: (100 * (aN - expectedB)) / aD,
  };
}
