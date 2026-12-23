import type { Query } from "@/application/poker/statistics/study";

export const replayPath = "/hand-replayer";
export const queuePageSize = 24;
const allowed = new Set([
  "queue",
  "analysis",
  "finding",
  "studySort",
  "studyReview",
  "studyOpener",
  "studyPage",
  "scope",
  "range",
  "sessions",
  "sessionScope",
  "tab",
  "cell",
  "a",
  "d",
  "side",
  "first",
  "second",
  "select",
  "target",
  "origin",
  "index",
  "revision",
  "hand",
  "page",
  "q",
  "from",
  "undated",
  "batch",
  "to",
  "mode",
  "source",
  "status",
  "sort",
  "currency",
  "small",
  "big",
  "session",
  "position",
  "starting",
  "shape",
  "result",
  "tag",
  "review",
  "reviewState",
  "street",
  "tournament",
  "player",
  "metric",
  "bucket",
  "sample",
  "coverage",
  "capacity",
  "tableSize",
  "pot",
  "flopCohort",
  "flopPlayers",
  "flopPosition",
  "relative",
  "aggressor",
  "depth",
  "stealPosition",
  "cardCoverage",
  "unit",
  "back",
  "view",
  "matrix",
  "compare",
  "selectedUnit",
  "opponent1",
  "opponent2",
]);

export function replayParams(query: Query) {
  return Object.fromEntries(
    Object.entries(query).filter(
      (entry): entry is [string, string] =>
        allowed.has(entry[0]) &&
        typeof entry[1] === "string" &&
        entry[1].length <=
          (entry[0] === "a"
            ? 7000
            : entry[0] === "d"
              ? 5500
              : entry[0] === "sessions"
                ? 369
                : 150),
    ),
  );
}

export function replayUrl(
  query: Query,
  extra: Record<string, string | undefined> = {},
  path = replayPath,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({
    ...replayParams(query),
    ...extra,
  }))
    if (value) params.set(key, value);
  return path + (params.size ? "?" + params : "");
}

export function offset(value: unknown, max = 1000000) {
  return typeof value === "string" && /^\d{1,7}$/.test(value)
    ? Math.min(max, Number(value))
    : 0;
}

export const studyTags = [
  "Preflop decision",
  "Flop decision",
  "Turn decision",
  "River decision",
  "Bet sizing",
  "Position",
  "Showdown",
  "Uncertain decision",
  "Interesting hand",
  "Review later",
];
