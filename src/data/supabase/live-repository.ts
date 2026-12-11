import { ImportError } from "@/application/poker/imports/model";
import type {
  LiveDraft,
  LiveSession,
  LiveSettings,
  RecentHand,
} from "@/application/poker/live/model";
import {
  canonicalLiveHand,
  object,
  parseDraft,
  readSettings,
  updateSettings,
} from "@/application/poker/live/validation";
import {
  encodePublication,
  jsonEvidence,
  type PokerClient,
} from "./hand-repository";

function read<T>(response: {
  data: T | null;
  error: { code: string } | null;
}): NonNullable<T> {
  if (response.error || response.data == null)
    throw new ImportError(
      503,
      "live_unavailable",
      "Live Poker is temporarily unavailable. Your draft is still available on this device.",
    );
  return response.data;
}
function saved(error: { code: string } | null) {
  if (error?.code === "40001")
    throw new ImportError(
      409,
      "live_changed",
      "This session or hand changed. Refresh the workspace and retry.",
    );
  if (error?.code === "23505")
    throw new ImportError(
      409,
      "active_session",
      "Resume or end your active session first.",
    );
  if (error)
    throw new ImportError(
      503,
      "live_save",
      "The save was interrupted. Retry from this device.",
    );
}

export class LiveRepository {
  constructor(private readonly db: PokerClient) {}
  async list(): Promise<LiveSession[]> {
    const sessions = read(
      await this.db
        .from("sessions")
        .select("id,mode,started_at,ended_at")
        .eq("namespace", "live-logger")
        .order("ended_at", { ascending: false, nullsFirst: true })
        .order("started_at", { ascending: false })
        .limit(20),
    );
    if (!sessions.length) return [];
    const details = read(
      await this.db
        .from("live_session_details")
        .select("session_id,version,settings")
        .in(
          "session_id",
          sessions.map((s) => s.id),
        ),
    );
    return sessions.flatMap((s) => {
      const d = details.find((d) => d.session_id === s.id);
      return d && s.started_at
        ? [
            {
              id: s.id,
              mode: s.mode,
              started: s.started_at,
              ended: s.ended_at,
              version: d.version,
              settings: d.settings as unknown as LiveSettings,
            },
          ]
        : [];
    });
  }
  private async owned(id: string) {
    const [session, details] = await Promise.all([
      this.db
        .from("sessions")
        .select("id,mode,started_at,ended_at,hero_player_id,tournament_id")
        .eq("id", id)
        .eq("namespace", "live-logger")
        .maybeSingle(),
      this.db
        .from("live_session_details")
        .select("version,settings")
        .eq("session_id", id)
        .maybeSingle(),
    ]);
    if (session.error || details.error)
      throw new ImportError(
        503,
        "live_unavailable",
        "Live Poker is temporarily unavailable.",
      );
    if (!session.data?.started_at || !details.data)
      throw new ImportError(
        404,
        "live_not_found",
        "This session was not found.",
      );
    return {
      ...session.data,
      started: session.data.started_at,
      ended: session.data.ended_at,
      version: details.data.version,
      settings: details.data.settings as unknown as LiveSettings,
    };
  }
  async recent(id: string): Promise<{ hands: RecentHand[]; count: number }> {
    await this.owned(id);
    const [result, total] = await Promise.all([
      this.db
        .from("live_recent_hands")
        .select("*")
        .eq("session_id", id)
        .order("created_at", { ascending: false })
        .limit(12),
      this.db
        .from("session_hand_memberships")
        .select("id", { head: true, count: "exact" })
        .eq("session_id", id),
    ]);
    if (total.error)
      throw new ImportError(
        503,
        "live_unavailable",
        "The session hand count is temporarily unavailable.",
      );
    return {
      count: total.count ?? 0,
      hands: read(result).flatMap((e) => {
        if (!e.hand_id || !e.revision_id || !e.observation) return [];
        const recorded = e.observation as unknown as {
          draft: LiveDraft;
          defaults: LiveSettings;
          occurredAt: string;
        };
        return [
          {
            id: e.hand_id,
            revision: e.revision_id,
            created: recorded.occurredAt,
            draft: recorded.draft,
            defaults: recorded.defaults,
          },
        ];
      }),
    };
  }
  async start(id: string, value: unknown, mode: LiveSession["mode"]) {
    const settings = readSettings(value, mode);
    saved(
      (
        await this.db.rpc("start_live_session", {
          p_id: id,
          p_mode: mode,
          p_settings: jsonEvidence(settings),
        })
      ).error,
    );
    return this.list();
  }
  async update(
    id: string,
    request: string,
    version: number,
    command: Record<string, unknown>,
  ) {
    const previous = await this.owned(id);
    const settings = updateSettings(previous, command, new Date());
    saved(
      (
        await this.db.rpc("update_live_session", {
          p_session: id,
          p_version: version,
          p_request: request,
          p_settings: jsonEvidence(settings),
          p_end: command.action === "end",
        })
      ).error,
    );
    return this.list();
  }
  async save(
    id: string,
    request: string,
    version: number,
    handId: string,
    expected: string | null,
    value: unknown,
    offlineAt?: string,
  ) {
    const session = await this.owned(id);
    const existing = await this.db
      .from("live_hand_observations")
      .select("hand_id,session_id")
      .eq("request_id", request)
      .maybeSingle();
    if (existing.error)
      throw new ImportError(
        503,
        "live_save",
        "The save was interrupted. Retry from this device.",
      );
    if (existing.data) {
      if (existing.data.session_id !== id)
        throw new ImportError(
          404,
          "live_not_found",
          "This hand was not found.",
        );
      return this.recent(id);
    }
    let defaults = session.settings;
    let stamp = new Date().toISOString();
    if (offlineAt !== undefined && !expected) {
      const time = Date.parse(offlineAt);
      const started = Date.parse(session.started);
      if (
        session.mode !== "cash" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(offlineAt) ||
        !Number.isFinite(time) ||
        time < started ||
        time > Date.now() + 300000
      )
        throw new ImportError(
          400,
          "offline_timestamp",
          "The recorded time is outside the supported session window.",
        );
      stamp = new Date(time).toISOString();
    }
    if (expected) {
      const evidence = await this.db
        .from("live_hand_observations")
        .select("observation")
        .eq("session_id", id)
        .eq("hand_id", handId)
        .eq("revision_id", expected)
        .maybeSingle();
      if (evidence.error || !evidence.data)
        throw new ImportError(
          404,
          "live_not_found",
          "This hand was not found in the session.",
        );
      const previous = object(evidence.data.observation);
      defaults = previous.defaults as LiveSettings;
      stamp = previous.occurredAt as string;
    }
    const draft = parseDraft(value, defaults, session.mode);
    const hand = canonicalLiveHand(draft, defaults, {
      id: handId,
      hero: session.hero_player_id,
      tournament: session.tournament_id,
      stamp,
    });
    const payload = {
      coverage: draft.coverage,
      defaults: { ...defaults, notes: "", additional: [] },
      occurredAt: stamp,
      draft,
    };
    const evidence = encodePublication(hand, "live:" + handId);
    saved(
      (
        await this.db.rpc("save_live_hand", {
          p_session: id,
          p_version: version,
          p_request: request,
          p_expected: expected as string,
          p_evidence: jsonEvidence(evidence),
          p_observation: jsonEvidence(payload),
        })
      ).error,
    );
    return this.recent(id);
  }
}
