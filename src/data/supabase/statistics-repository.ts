import type { AnalyticalOverview } from "@/application/poker/analytics/model";
import type {
  HandReport,
  SessionDetail,
  SessionReport,
  SessionRow,
} from "@/application/poker/finance/report";
import type {
  Dimension,
  StudyInput,
} from "@/application/poker/statistics/study";
import type { PokerClient } from "./hand-repository";
import { jsonEvidence, SupabaseHandRepository } from "./hand-repository";
import type { Json } from "./database.types";
import {
  coreVersion,
  coverageKinds,
  type Coverage,
  type RevisionInput,
  fraction,
} from "@/domain/poker/statistics/model";
import {
  aggregateReport,
  type ReportInput,
  type StatisticsMetric,
} from "@/domain/poker/statistics/aggregate";
import {
  advancedVersion,
  advancedKeys,
} from "@/domain/poker/statistics/advanced-model";
import { extractAdvancedEvidence } from "@/domain/poker/statistics/advanced-evidence";
import { extractEvidence } from "@/domain/poker/statistics/evidence";
import type { StatsFilters } from "@/application/poker/statistics/filters";
import type { Hand } from "@/domain/poker/hand";
import { decodeAmount } from "@/domain/poker/integer";
import {
  finances,
  minor,
  playingSeconds,
  type LiveSettings,
  type LiveSession,
} from "@/application/poker/live/model";

function record(value: Json | undefined) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}
function exact(value: Json | undefined) {
  return value == null ? null : decodeAmount(value);
}
export type PlayerDirectory = {
  total: number;
  uncertain: number;
  rows: {
    player_id: string;
    alias: string | null;
    source_key: string;
    namespace: string;
    hero: boolean;
    hands: number;
    last_seen: string | null;
    incomplete: number;
    rates: Record<string, { n: string; d: string }>;
  }[];
};
export type PlayerEncounters = {
  summary: { bucket: string; hands: number }[];
  financial: {
    bucket: string;
    unit: string;
    reconciled: number;
    net: string;
    bb_hands: number;
    bb_groups: { blind: string; net: string }[];
  }[];
  context: { modes: string[] | null; capacities: number[] | null };
  examples: {
    hand_id: string;
    revision_id: string;
    native_hand_id: string | null;
    occurred_at: string | null;
  }[];
};
export function buildRevisionInput(
  id: string,
  hand: Hand,
  coverage: Coverage,
  metadata: Json,
  obs: Json,
): RevisionInput {
  const source = record(metadata);
  const settlement = record(source.settlement);
  const awards = Array.isArray(settlement.unallocatedAwards)
    ? settlement.unallocatedAwards.map((value) => {
        const a = record(value);
        if (typeof a.seat !== "number" || typeof a.runout !== "number")
          throw new TypeError("Invalid canonical award");
        return { seat: a.seat, runout: a.runout, amount: exact(a.amount) };
      })
    : [];
  const assertion = record(obs);
  const draft = record(assertion.draft);
  const settings = record(assertion.defaults);
  const rawNet = typeof draft.net === "string" ? draft.net : "";
  const gaps = hand.issues.filter((issue) =>
    [
      "unrecognized_line",
      "street_gap",
      "unknown_contribution",
      "missing_blind_posts",
    ].includes(issue.code),
  );
  const earliest = Math.min(
    ...gaps.flatMap((issue) =>
      /^bytes\.\d+$/.test(issue.path) ? [Number(issue.path.slice(6))] : [],
    ),
  );
  const uncertainFrom =
    gaps.length > 0
      ? Number.isFinite(earliest)
        ? (hand.events.find(
            (event) =>
              event.source?.byteFrom != null &&
              event.source.byteFrom >= earliest,
          )?.sequence ?? (hand.events.at(-1)?.sequence ?? -1) + 1)
        : 0
      : undefined;
  return {
    id,
    hand,
    coverage,
    uncertainFrom,
    ...(Object.keys(settlement).length
      ? {
          settlement: {
            total: exact(settlement.total),
            rake: exact(settlement.rake),
            fees: exact(settlement.fees),
            unallocatedAwards: awards,
          },
        }
      : {}),
    reportedHeroNet:
      rawNet &&
      (hand.unit.kind === "chips"
        ? hand.status !== "complete"
        : settings.currency === hand.unit.currency &&
          settings.scale === hand.unit.scale)
        ? minor(rawNet, hand.unit.kind === "currency" ? hand.unit.scale : 0)
        : null,
  };
}
function check<T>(result: { data: T | null; error: unknown }): NonNullable<T> {
  if (result.error || result.data == null)
    throw new Error("Statistics could not be read.");
  return result.data;
}
export class StatisticsRepository {
  constructor(private readonly db: PokerClient) {}
  async sessionFinance(
    filters: StatsFilters,
    group: string,
    period: string,
    offset = 0,
  ) {
    return check(
      await this.db.rpc("finance_session_report", {
        p_filters: jsonEvidence(filters),
        p_group: group,
        p_period: period,
        p_offset: offset,
      }),
    ) as unknown as SessionReport;
  }
  async handFinance(
    filters: StatsFilters,
    group: string,
    period: string,
    measure: string,
  ) {
    return check(
      await this.db.rpc("finance_hand_report", {
        p_filters: jsonEvidence(filters),
        p_group: group,
        p_period: period,
        p_measure: measure,
      }),
    ) as unknown as HandReport;
  }
  async financeHandRows(filters: StatsFilters, offset: number, limit: number) {
    return check(
      await this.db.rpc("finance_hand_rows", {
        p_filters: jsonEvidence(filters),
        p_offset: offset,
        p_limit: limit,
      }),
    );
  }
  async exportFinancialSessions(filters: StatsFilters) {
    return check(
      await this.db.rpc("finance_session_export", {
        p_filters: jsonEvidence(filters),
      }),
    ) as unknown as SessionRow[];
  }
  async sessionDetail(id: string, zone: string, offset: number) {
    const result = await this.db.rpc("finance_session_detail", {
      p_id: id,
      p_zone: zone,
      p_offset: offset,
    });
    if (result.error) throw new Error("Session report could not be read.");
    return result.data as unknown as SessionDetail | null;
  }
  async study(
    filters: StatsFilters,
    dimension: Dimension,
    subjects: string[],
    keys: readonly StatisticsMetric[],
  ) {
    return check(
      await this.db.rpc("study_report", {
        p_dimension: dimension,
        p_filters: jsonEvidence(filters),
        p_subjects: subjects,
        p_keys: [...keys],
      }),
    ) as unknown as StudyInput;
  }
  async playerDirectory(
    filters: StatsFilters,
    query: string,
    role: string,
    sort: string,
    minimum: number,
    offset: number,
  ) {
    const args = {
      p_filters: jsonEvidence(filters),
      p_query: query,
      p_role: role,
      p_sort: sort,
      p_min: minimum,
      p_offset: offset,
    };
    const first = await this.db.rpc("player_analytics_directory", args);
    const result =
      first.error?.code === "57014"
        ? await this.db.rpc("player_analytics_directory", args)
        : first;
    return check(result) as unknown as PlayerDirectory;
  }
  async playerEncounters(
    filters: StatsFilters,
    player: string,
    bucket: string,
  ) {
    return check(
      await this.db.rpc("player_encounters", {
        p_filters: jsonEvidence(filters),
        p_player: player,
        p_bucket: bucket,
      }),
    ) as unknown as PlayerEncounters;
  }
  async directory(
    filters: StatsFilters,
    search: string,
    role: string,
    sort: string,
    offset: number,
  ) {
    return check(
      await this.db.rpc("study_players", {
        p_filters: jsonEvidence(filters),
        p_query: search,
        p_role: role,
        p_sort: sort,
        p_offset: offset,
      }),
    );
  }
  async studyHands(filters: StatsFilters, player: string, offset: number) {
    return check(
      await this.db.rpc("study_hands", {
        p_filters: jsonEvidence(filters),
        p_subject: player,
        p_offset: offset,
      }),
    );
  }
  async studyIdentities(ids: string[]) {
    if (!ids.length) return [];
    const [identities, heroes] = await Promise.all([
      this.db
        .from("player_identities")
        .select("id,alias,source_key,namespace")
        .in("id", ids),
      this.db.from("hero_mappings").select("player_id").in("player_id", ids),
    ]);
    const heroIds = new Set(check(heroes).map((hero) => hero.player_id));
    return check(identities).map((player) => ({
      ...player,
      hero: heroIds.has(player.id),
    }));
  }
  async report(filters: StatsFilters, advanced = false) {
    const version = advanced ? advancedVersion : coreVersion;
    const data = check(
      await this.db.rpc("statistics_totals", {
        p_version: version,
        p_filters: jsonEvidence(filters),
      }),
    ) as unknown as ReportInput;
    return {
      sample: data,
      results: aggregateReport(
        data,
        advanced ? advancedKeys : undefined,
        version,
      ),
    };
  }
  async drill(
    filters: StatsFilters,
    metric: StatisticsMetric,
    bucket: string,
    offset: number,
  ) {
    const version = advancedKeys.some((key) => key === metric)
      ? advancedVersion
      : coreVersion;
    return check(
      await this.db.rpc("statistics_drill", {
        p_version: version,
        p_filters: jsonEvidence(filters),
        p_metric: metric,
        p_bucket: bucket,
        p_offset: offset,
      }),
    );
  }
  async analyticalOverview(filters: StatsFilters, measure: "bb" | "money") {
    return check(
      await this.db.rpc("poker_workspace_overview", {
        p_filters: jsonEvidence(filters),
        p_measure: measure,
      }),
    ) as unknown as AnalyticalOverview;
  }
  async analyticalSessions(
    filters: StatsFilters,
    sort: string,
    offset: number,
  ) {
    return check(
      await this.db.rpc("poker_analytical_sessions", {
        p_filters: jsonEvidence(filters),
        p_sort: sort,
        p_offset: offset,
      }),
    ) as unknown as import("@/application/poker/analytics/session").SessionList;
  }
  async analyticalOptions() {
    const [options, heroes, files] = await Promise.all([
      this.options(),
      this.db.from("hero_mappings").select("player_id").limit(250),
      this.db
        .from("import_batches")
        .select("id,created_at,import_batch_files(file_name)")
        .eq("namespace", "hand-history")
        .order("created_at", { ascending: false })
        .limit(25),
    ]);
    return {
      ...options,
      heroIds: check(heroes).map(({ player_id }) => player_id),
      batches: check(files).map((row) => ({
        id: row.id,
        label:
          row.import_batch_files[0]?.file_name ?? row.created_at.slice(0, 10),
      })),
    };
  }
  async recordedSessionDates(id: string) {
    const result = await this.db
      .from("poker_analytical_session_dates")
      .select("first_recorded,last_recorded")
      .eq("id", id)
      .maybeSingle();
    if (result.error) throw result.error;
    return result.data;
  }
  async groupImportedSessions() {
    return check(await this.db.rpc("group_imported_hands", {})).length;
  }
  async options() {
    const [players, sessions] = await Promise.all([
      this.db
        .from("player_identities")
        .select("id,namespace,alias,source_key")
        .order("alias")
        .limit(250),
      this.db
        .from("poker_analytical_session_dates")
        .select(
          "id,label,started_at,ended_at,namespace,first_recorded,last_recorded",
        )
        .order("sort_start", { ascending: false, nullsFirst: false })
        .limit(100),
    ]);
    return { players: check(players), sessions: check(sessions) };
  }
  async sessionResults(filters: StatsFilters) {
    if (
      filters.mode === "tournament" ||
      (filters.player && filters.player !== "hero")
    )
      return [];
    let q = this.db
      .from("sessions")
      .select("id,label,started_at,ended_at,mode")
      .eq("namespace", "live-logger")
      .eq("mode", "cash")
      .not("ended_at", "is", null);
    if (filters.session) q = q.eq("id", filters.session);
    if (filters.sessions) q = q.in("id", filters.sessions.split(","));
    if (filters.from) q = q.gte("started_at", filters.from);
    if (filters.through) q = q.lt("started_at", filters.through);
    const sessions = check(
      await q.order("ended_at", { ascending: false }).limit(25),
    );
    if (!sessions.length) return [];
    const details = check(
      await this.db
        .from("live_session_details")
        .select("session_id,settings,version")
        .in(
          "session_id",
          sessions.map((s) => s.id),
        ),
    );
    return sessions.flatMap((row) => {
      const info = details.find((d) => d.session_id === row.id);
      if (!info || !row.started_at || !row.ended_at) return [];
      const settings = info.settings as unknown as LiveSettings;
      if (filters.currency && settings.currency !== filters.currency) return [];
      const session: LiveSession = {
        id: row.id,
        mode: row.mode,
        started: row.started_at,
        ended: row.ended_at,
        version: info.version,
        settings,
      };
      const { net } = finances(session);
      const duration = playingSeconds(session, Date.parse(row.ended_at));
      return [
        {
          id: row.id,
          label: row.label,
          currency: settings.currency,
          scale: settings.scale,
          net,
          duration,
          hourly:
            net !== null && duration > 0
              ? fraction(net * 3600n, BigInt(duration))
              : null,
        },
      ];
    });
  }
  async advance(limit = 8, advanced = false, batch?: string) {
    const version = advanced ? advancedVersion : coreVersion;
    const args = { p_version: version, p_limit: limit };
    const candidates = check(
      batch
        ? await this.db.rpc("import_statistics_pending", {
            ...args,
            p_batch: batch,
          })
        : await this.db.rpc("statistics_pending", args),
    );
    const graphs = await new SupabaseHandRepository(this.db).graphs(
      candidates.map((candidate) => candidate.revision_id),
    );
    const work = candidates.flatMap<{
      revision: string;
      rows: unknown[];
      issue: string | null;
    }>((candidate) => {
      const hand = graphs.get(candidate.revision_id);
      if (!hand) return [];
      try {
        const coverage =
          coverageKinds.find((k) => k === candidate.coverage) ?? "invalid";
        const input = buildRevisionInput(
          candidate.revision_id,
          hand,
          coverage,
          candidate.observed_metadata,
          candidate.observation,
        );
        return [
          {
            revision: candidate.revision_id,
            rows: advanced
              ? extractAdvancedEvidence(input)
              : extractEvidence(input),
            issue: null,
          },
        ];
      } catch {
        return [
          {
            revision: candidate.revision_id,
            rows: [],
            issue: "derivation_failed",
          },
        ];
      }
    });
    const saved = check(
      await this.db.rpc("persist_import_statistics_window", {
        p_version: version,
        p_work: jsonEvidence(work),
      }),
    );
    return {
      saved,
      failed: work.filter((row) => row.issue !== null).length,
      pending: candidates.length,
    };
  }
}
