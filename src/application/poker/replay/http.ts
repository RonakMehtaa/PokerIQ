import "server-only";
import {
  isTopic,
  topicUrl,
} from "@/application/poker/diagnostics/opportunities";
import { historicalQueue } from "@/data/supabase/historical-study";
import {
  decodeDiagnostic,
  diagnosticUrl,
  relatedReport,
} from "@/application/poker/diagnostics/model";
import {
  metrics as analysisMetrics,
  type Metric as AnalysisMetric,
} from "@/application/poker/analysis/model";
import { AnalysisRepository } from "@/data/supabase/analysis-repository";
import {
  analysisUrl,
  decode,
  readDrill,
} from "@/application/poker/analysis/report";
import { library } from "@/application/poker/library/http";
import {
  drillParam,
  statsFilters,
} from "@/application/poker/statistics/filters";
import {
  selectedPlayer,
  studyUrl,
  studyFilters,
  validUnit,
} from "@/application/poker/statistics/study";
import { coreVersion } from "@/domain/poker/statistics/model";
import {
  advancedKeys,
  advancedVersion,
} from "@/domain/poker/statistics/advanced-model";
import { isUuid } from "@/application/poker/imports/model";
import {
  jsonEvidence,
  SupabaseHandRepository,
} from "@/data/supabase/hand-repository";
import { buildRevisionInput } from "@/data/supabase/statistics-repository";
import type { Query } from "@/application/poker/statistics/study";
import { replayParams, replayUrl } from "./queue";
import { coverageKinds } from "@/domain/poker/statistics/model";

type QueueRow = {
  hand_id: string;
  revision_id: string;
  idx: number;
  anchor: number | null;
  native_hand_id: string | null;
  session_name: string | null;
  occurred_at: string | null;
  reviewed?: boolean;
};
type Queue = { total: number; reviewed: number; rows: QueueRow[] };

export async function reviewQueue(
  query: Query,
  offset: number,
  limit: number,
): Promise<Queue> {
  const { db, repo, owner } = await library();
  const f = replayParams(query);
  if (f.queue === "historical-study") {
    return isTopic(f.finding)
      ? historicalQueue(db, f, f.finding, offset, limit)
      : { total: 0, reviewed: 0, rows: [] };
  }
  if (f.queue === "diagnostic") {
    if (!Object.hasOwn(analysisMetrics, f.metric ?? ""))
      return { total: 0, reviewed: 0, rows: [] };
    let config;
    try {
      config = relatedReport(decodeDiagnostic(f.d), f.metric as AnalysisMetric);
    } catch {
      return { total: 0, reviewed: 0, rows: [] };
    }
    return new AnalysisRepository(db, owner).report(
      config,
      offset,
      limit,
      readDrill(f, config),
      true,
    );
  }
  if (f.queue === "analysis") {
    let config;
    try {
      config = decode(f.a);
    } catch {
      return { total: 0, reviewed: 0, rows: [] };
    }
    return new AnalysisRepository(db, owner).report(
      config,
      offset,
      limit,
      readDrill(f, config),
      true,
    );
  }
  if (f.queue === "study" || f.queue === "stats") {
    const player =
      f.queue === "study"
        ? selectedPlayer(f.player)
        : (statsFilters(query).player ?? "hero");
    const filters =
      f.queue === "stats"
        ? statsFilters(query)
        : {
            ...studyFilters(query),
            ...(statsFilters(query).relative
              ? { relative: statsFilters(query).relative }
              : {}),
          };
    if (validUnit(f.unit)) filters.unit = f.unit;
    filters.player = player;
    const metric = drillParam(f.metric);
    const result = await db.rpc("replay_evidence_queue", {
      p_version:
        metric && advancedKeys.some((m) => m === metric)
          ? advancedVersion
          : coreVersion,
      p_filters: jsonEvidence(filters),
      p_player: player,
      p_metric: metric ?? "",
      p_bucket: ["numerator", "exclusions", "misses"].includes(f.bucket)
        ? f.bucket
        : "denominator",
      p_offset: offset,
      p_limit: limit,
    });
    if (result.error)
      throw new Error("The supporting hands could not be loaded.");
    return result.data as unknown as Queue;
  }
  if (f.starting && /^[2-9TJQKA]{2}[so]?$/i.test(f.starting)) {
    const [rank1, rank2, shape] = f.starting.toUpperCase();
    if (shape) f.shape = shape === "S" ? "suited" : "offsuit";
    else if (rank1 === rank2) f.shape = "pair";
    f.starting = f.starting.slice(0, 2);
  }
  const [list, done] = await Promise.all([
    repo.list(f, { offset, limit }),
    f.reviewState === "unreviewed"
      ? Promise.resolve(null)
      : repo.list({ ...f, reviewState: "reviewed" }, { offset: 0, limit: 1 }),
  ]);
  const ids = list.rows.flatMap((row) =>
    row.revision_id ? [row.revision_id] : [],
  );
  const checks = ids.length
    ? await db
        .from("hand_study_reviews")
        .select("revision_id")
        .in("revision_id", ids)
    : { data: [], error: null };
  if (checks.error) throw checks.error;
  const reviewed = new Set(checks.data?.map((r) => r.revision_id));
  return {
    total: list.total,
    reviewed: done?.total ?? 0,
    rows: list.rows.flatMap((row, i) =>
      row.id && row.revision_id
        ? [
            {
              ...row,
              hand_id: row.id,
              revision_id: row.revision_id,
              idx: offset + i,
              anchor: null,
              reviewed: reviewed.has(row.revision_id),
            },
          ]
        : [],
    ),
  };
}

export function originLink(query: Query) {
  const f = replayParams(query);
  const extras = {
    hand: undefined,
    analysis: undefined,
    revision: undefined,
    index: undefined,
    queue: undefined,
    select: undefined,
    reviewState: undefined,
    origin: undefined,
    target: undefined,
  };
  if (f.queue === "historical-study")
    return isTopic(f.finding)
      ? topicUrl(f, f.finding, {
          bucket: f.bucket,
          studySort: f.studySort,
          studyReview: f.studyReview,
          studyPage: f.studyPage,
          studyOpener: f.studyOpener,
          hands: "1",
        }) + "#supporting-hands"
      : "/leak-analysis";
  if (f.queue === "diagnostic") {
    try {
      const key = Object.hasOwn(analysisMetrics, f.metric ?? "")
        ? (f.metric as AnalysisMetric)
        : undefined;
      return diagnosticUrl(
        decodeDiagnostic(f.d),
        key,
        isUuid(f.review) ? f.review : undefined,
      );
    } catch {
      return "/leak-analysis";
    }
  }
  if (f.queue === "analysis") {
    try {
      const config = decode(f.a);
      return analysisUrl(
        config,
        readDrill(f, config),
        /^\d{1,4}$/.test(f.back ?? "") ? Number(f.back) : 0,
      );
    } catch {
      return "/reports/analysis";
    }
  }
  if (f.queue === "session" && isUuid(f.session))
    return "/sessions/" + f.session;
  if (f.queue === "stats") return replayUrl(query, extras, "/statistics");
  if (f.origin === "overview") return replayUrl(query, extras, "/");
  if (f.queue === "study") {
    if (f.origin === "player")
      return studyUrl("/players/" + selectedPlayer(f.player), query, {
        player: undefined,
      });
    if (f.origin === "positions")
      return studyUrl("/reports/positions", query, {
        view: f.view,
        unit: f.unit,
      });
    if (f.origin === "heatmap")
      return studyUrl("/reports/starting-hands", query, {
        cell: f.starting,
        metric: f.matrix,
        unit: f.selectedUnit ?? f.unit,
      });
    return replayUrl(query, extras, "/players/hands");
  }
  if (f.queue === "library") return replayUrl(query, extras, "/hand-history");
  return null;
}

export async function replayDetail(id: string, requested?: string) {
  const { db } = await library();
  const { data: active, error } = await db
    .from("statistics_active_hands")
    .select("*")
    .eq("hand_id", id)
    .maybeSingle();
  if (error) throw error;
  if (!active?.revision_id) return null;
  const revision = requested ?? active.revision_id;
  const [hand, row, revisions, notes, reviewed, historical, source, live] =
    await Promise.all([
      new SupabaseHandRepository(db).findRevision(id, revision),
      db
        .from("hand_library")
        .select("native_hand_id,note,tags,session_name")
        .eq("id", id)
        .single(),
      db
        .from("hand_revisions")
        .select("id,revision_no,status")
        .eq("hand_id", id)
        .order("revision_no", { ascending: false })
        .limit(100),
      db
        .from("hand_study_notes")
        .select("revision_id,street,event_sequence,body")
        .eq("hand_id", id)
        .order("updated_at", { ascending: false })
        .limit(120),
      db
        .from("hand_study_reviews")
        .select("reviewed_at")
        .eq("revision_id", revision)
        .maybeSingle(),
      revision === active.revision_id
        ? Promise.resolve(null)
        : db
            .from("hand_revisions")
            .select("source_record_id")
            .eq("id", revision)
            .eq("hand_id", id)
            .maybeSingle(),
      active.source_record_id && revision === active.revision_id
        ? active.observed_metadata
        : null,
      revision === active.revision_id
        ? Promise.resolve(null)
        : db
            .from("live_hand_observations")
            .select("observation")
            .eq("revision_id", revision)
            .maybeSingle(),
    ]);
  if (!hand) return null;
  if (
    row.error ||
    revisions.error ||
    notes.error ||
    reviewed.error ||
    historical?.error ||
    live?.error
  )
    throw new Error("Study data could not be read.");
  const historicalSource = historical?.data?.source_record_id
    ? await db
        .from("source_records")
        .select("observed_metadata")
        .eq("id", historical.data.source_record_id)
        .maybeSingle()
    : null;
  if (historicalSource?.error) throw historicalSource.error;
  const identityIds = hand.seats.flatMap((seat) =>
    seat.playerId ? [seat.playerId] : [],
  );
  const aliases = identityIds.length
    ? await db
        .from("player_identities")
        .select("id,alias,source_key")
        .in("id", identityIds)
    : { data: [], error: null };
  if (aliases.error) throw aliases.error;
  const coverage =
    coverageKinds.find((c) => c === active.coverage) ?? "invalid";
  const observation =
    revision === active.revision_id
      ? active.observation
      : (live?.data?.observation ?? null);
  const input = buildRevisionInput(
    revision,
    hand,
    coverage,
    historicalSource?.data?.observed_metadata ?? source ?? null,
    observation,
  );
  return {
    input,
    revision,
    current: active.revision_id,
    row: row.data,
    revisions: revisions.data,
    notes: notes.data,
    reviewed: !!reviewed.data,
    aliases: aliases.data,
  };
}
