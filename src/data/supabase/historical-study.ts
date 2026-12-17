import "server-only";
import { analyticalScope } from "@/application/poker/analytics/scope";
import {
  topics,
  scopedTopic,
  type Topic,
} from "@/application/poker/diagnostics/opportunities";
import type { Query } from "@/application/poker/statistics/study";
import {
  advancedKeys,
  advancedVersion,
} from "@/domain/poker/statistics/advanced-model";
import { positions } from "@/domain/poker/hand";
import { coreVersion } from "@/domain/poker/statistics/model";
import { jsonEvidence, type PokerClient } from "./hand-repository";

type Row = {
  hand_id: string;
  revision_id: string;
  idx: number;
  anchor: number | null;
  native_hand_id: string | null;
  session_name: string | null;
  occurred_at: string | null;
  reviewed: boolean;
  unit: string | null;
  net: string | null;
};
export type HistoricalQueue = {
  total: number;
  reviewed: number;
  fingerprint: string;
  rows: Row[];
  financial: {
    unit: string;
    hands: number;
    net: string;
    net_bb: string | null;
    bb_hands: number;
  }[];
};

export async function historicalQueue(
  db: PokerClient,
  query: Query,
  key: Topic,
  offset = 0,
  size = 12,
) {
  const metric = topics[key].metric;
  const compare = analyticalScope({ ...scopedTopic(query, key), scope: "1" });
  const bucket =
    query.bucket === "numerator" ||
    query.bucket === "misses" ||
    query.bucket === "denominator"
      ? query.bucket
      : key === "river"
        ? "numerator"
        : "denominator";
  const sort =
    query.studySort === "recent" ||
    (key === "large" &&
      (query.studySort === "wins" || query.studySort === "losses"))
      ? query.studySort
      : key === "river" && bucket === "numerator"
        ? "call"
        : key === "large"
          ? "magnitude"
          : "recent";
  const { data, error } = await db.rpc("historical_study_queue", {
    p_version: advancedKeys.some((m) => m === metric)
      ? advancedVersion
      : coreVersion,
    p_filters: jsonEvidence({
      ...compare.filters,
      ...(positions.some((position) => position === query.studyOpener)
        ? { studyOpener: query.studyOpener }
        : {}),
    }),
    p_metric: metric,
    p_bucket: metric === "net" ? "denominator" : bucket,
    p_sort: sort,
    p_review:
      query.studyReview === "reviewed" || query.studyReview === "remaining"
        ? query.studyReview
        : "all",
    p_offset: offset,
    p_limit: size,
  });
  if (error || !data)
    throw new Error(
      "Supporting hands could not be read. Try a narrower scope.",
    );
  return data as unknown as HistoricalQueue;
}
