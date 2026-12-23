import { replayParams } from "@/application/poker/replay/queue";
import type { Query } from "@/application/poker/statistics/study";
import type { Assessment } from "./assessment";

export function comparableHands(query: Query, assessment: Assessment) {
  if (!assessment.starting) return null;
  const filters = replayParams(query);
  const params = new URLSearchParams();
  for (const key of [
    "from",
    "to",
    "undated",
    "session",
    "source",
    "currency",
    "small",
    "big",
    "tournament",
  ])
    if (filters[key]) params.set(key, filters[key]);
  params.set("mode", assessment.mode);
  if (assessment.recordedPosition)
    params.set("position", assessment.recordedPosition);
  params.set("status", "complete");
  params.set("starting", assessment.starting.slice(0, 2));
  params.set(
    "shape",
    assessment.starting.endsWith("s")
      ? "suited"
      : assessment.starting.endsWith("o")
        ? "offsuit"
        : "pair",
  );
  return "/hand-history?" + params.toString();
}
