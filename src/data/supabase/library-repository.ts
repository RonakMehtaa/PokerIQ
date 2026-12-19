import { analyticalScope } from "@/application/poker/analytics/scope";
import type { Tables } from "./database.types";
import { createHash } from "node:crypto";
import { ImportError, isUuid } from "@/application/poker/imports/model";
import { buildManual } from "@/application/poker/library/builder";
import { parseHistory } from "@/application/poker/parsing";
import { object, str } from "@/application/poker/live/validation";
import {
  encodePublication,
  jsonEvidence,
  SupabaseHandRepository,
  type PokerClient,
} from "./hand-repository";
import {
  prepareImportedHand,
  SupabaseImportRepository,
} from "./import-repository";

export type Filters = Record<string, string | undefined>;
export const pageSize = 24;
function checked<T>(result: {
  data: T | null;
  error: unknown;
}): NonNullable<T> {
  if (result.error || result.data == null)
    throw new ImportError(
      503,
      "library_read",
      "The hand library is temporarily unavailable.",
    );
  return result.data;
}
function saved(error: { code: string } | null) {
  if (!error) return;
  if (error.code === "40001" || error.code === "23505")
    throw new ImportError(
      409,
      "library_changed",
      "This hand changed. Reload the current revision before saving.",
    );
  if (
    error.code === "23514" ||
    error.code === "23503" ||
    error.code === "22023"
  )
    throw new ImportError(
      400,
      "library_validation",
      "The hand, session, or evidence is incompatible.",
    );
  if (error.code === "P0002" || error.code === "42501")
    throw new ImportError(
      404,
      "library_not_found",
      "This hand or session was not found.",
    );
  throw new ImportError(
    503,
    "library_write",
    "The save was interrupted. Your local draft is retained.",
  );
}
export class LibraryRepository {
  private readonly reader: SupabaseHandRepository;
  constructor(
    private readonly db: PokerClient,
    private readonly owner: string,
  ) {
    this.reader = new SupabaseHandRepository(db);
  }
  async list(f: Filters, replay?: { offset: number; limit: number }) {
    const analytical = analyticalScope(f).filters;
    const scoped =
      !replay &&
      f.scope === "1" &&
      [
        "batch",
        "session",
        "sessions",
        "sessionScope",
        "from",
        "through",
        "undated",
        "player",
        "scopeUnit",
        "pot",
        "depth",
        "tableSize",
        "flopCohort",
        "flopPlayers",
        "flopPosition",
        "aggressor",
        "starting",
        "cardCoverage",
      ].some((key) => analytical[key]);
    const projection =
      "id,revision_id,native_hand_id,namespace,mode,origin,status,occurred_at,capacity,currency,tournament,small,big,minor_scale,position,hero_cards,board,board_runouts,session_name,tags,net,net_kind,coverage";
    const base = this.db
      .from(replay ? "replay_library" : "hand_library")
      .select(projection, { count: "exact" });
    // The scoped RPC returns hand_library rows. Replay-only filters remain on the separate replay view.
    let query = scoped
      ? (this.db
          .rpc(
            "poker_scoped_hand_library",
            { p_filters: jsonEvidence(analytical) },
            { count: "exact" },
          )
          .select(projection) as unknown as typeof base)
      : base;
    if (f.q)
      query = query.ilike(
        "search_text",
        "%" + f.q.slice(0, 100).replace(/[\\%_*]/g, (c) => "\\" + c) + "%",
      );
    if (!scoped && f.undated === "true") query = query.is("occurred_at", null);
    if (
      !scoped &&
      f.undated !== "true" &&
      f.from &&
      /^\d{4}-\d{2}-\d{2}$/.test(f.from)
    )
      query = query.gte("occurred_at", f.from + "T00:00:00Z");
    if (
      !scoped &&
      f.undated !== "true" &&
      f.to &&
      /^\d{4}-\d{2}-\d{2}$/.test(f.to)
    )
      query = query.lte("occurred_at", f.to + "T23:59:59.999999Z");
    if (f.mode === "cash" || f.mode === "tournament")
      query = query.eq("mode", f.mode);
    if (f.source === "import")
      query = query.in("namespace", ["pokeriq", "pokercraft"]);
    if (f.source === "live") query = query.eq("namespace", "live-logger");
    if (f.source === "manual")
      query = query.eq("origin", "manual").eq("namespace", "manual");
    if (f.scope === "1" && /^[2-9]$|^10$/.test(f.capacity ?? ""))
      query = query.eq("capacity", Number(f.capacity));
    if (f.status === "complete") query = query.eq("status", "complete");
    if (f.status === "partial")
      query = query.in("status", ["partial", "incomplete"]);
    if (f.currency && /^[A-Z]{3}$/.test(f.currency))
      query = query.eq("currency", f.currency);
    if (f.small && /^\d{1,19}$/.test(f.small))
      query = query.eq("small", f.small);
    if (f.big && /^\d{1,19}$/.test(f.big)) query = query.eq("big", f.big);
    if (isUuid(f.session)) query = query.eq("session_id", f.session);
    if (isUuid(f.tournament)) query = query.eq("tournament_id", f.tournament);
    if (f.position && /^[A-Z0-9_+]{2,8}$/.test(f.position))
      query = query.eq("position", f.position);
    if (f.starting && /^[2-9TJQKA]{2}$/i.test(f.starting))
      query = query.eq(
        "starting_hand",
        [...f.starting.toUpperCase()]
          .sort(
            (a, b) => "23456789TJQKA".indexOf(b) - "23456789TJQKA".indexOf(a),
          )
          .join(""),
      );
    if (f.shape && ["pair", "suited", "offsuit"].includes(f.shape))
      query = query.eq("card_shape", f.shape);
    if (replay) {
      if (f.reviewState === "reviewed")
        query = query.not("reviewed_at", "is", null);
      if (f.reviewState === "unreviewed") query = query.is("reviewed_at", null);
      if (
        ["preflop", "flop", "turn", "river", "showdown"].includes(
          f.street ?? "",
        )
      )
        query = query.contains("observed_streets", [f.street!]);
      if (f.result === "known") query = query.not("net", "is", null);
    }
    if (f.result && ["profit", "loss", "even"].includes(f.result))
      query = query.eq("result", f.result);
    if (f.tag) query = query.contains("tags", [f.tag.slice(0, 32)]);
    if (f.review === "1")
      query = query.contains("tags", [
        ...new Set([...(f.tag ? [f.tag.slice(0, 32)] : []), "Review later"]),
      ]);
    const page = Math.max(1, Math.min(10000, parseInt(f.page ?? "1", 10) || 1));
    if (f.sort === "profit" || f.sort === "loss")
      query = query
        .order("mode")
        .order("currency")
        .order("tournament_id")
        .order("net_order", {
          ascending: f.sort === "loss",
          nullsFirst: false,
        });
    if (f.sort === "capacity")
      query = query.order("capacity", { ascending: false });
    const offset = replay?.offset ?? (page - 1) * pageSize;
    const result = await query
      .order("occurred_at", { ascending: f.sort === "old", nullsFirst: false })
      .order("id")
      .range(offset, offset + (replay?.limit ?? pageSize) - 1);
    return { rows: checked(result), total: result.count ?? 0, page };
  }
  async options() {
    const [sessions, tournaments] = await Promise.all([
      this.db
        .from("sessions")
        .select("id,label,mode,currency,minor_scale,tournament_id")
        .order("started_at", { ascending: false })
        .limit(100),
      this.db.from("tournaments").select("id,label,native_id").limit(100),
    ]);
    return { sessions: checked(sessions), tournaments: checked(tournaments) };
  }
  async detail(id: string, revision?: string) {
    const row = await this.db
      .from("hand_library")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (row.error) checked(row);
    if (!row.data) return null;
    const hand = await this.reader.findRevision(id, revision);
    if (!hand) return null;
    const [revisions, aliases, conflicts, resolutions, live] =
      await Promise.all([
        this.db
          .from("hand_revisions")
          .select("id,revision_no,origin,status,created_at,source_record_id")
          .eq("hand_id", id)
          .order("revision_no", { ascending: false })
          .limit(100),
        hand.seats.some((s) => s.playerId)
          ? this.db
              .from("player_identities")
              .select("id,alias,source_key,namespace")
              .in(
                "id",
                hand.seats.flatMap((s) => (s.playerId ? [s.playerId] : [])),
              )
          : Promise.resolve({ data: [], error: null }),
        this.db
          .from("source_records")
          .select("id,status,parser,parser_version,byte_from,byte_to")
          .eq("hand_id", id)
          .in("status", ["conflict", "accepted", "partial"])
          .limit(100),
        this.db
          .from("hand_conflict_resolutions")
          .select("source_record_id,decision,revision_id")
          .eq("hand_id", id)
          .limit(100),
        this.db
          .from("live_hand_observations")
          .select("observation")
          .eq("hand_id", id)
          .order("created_at", { ascending: false })
          .limit(1),
      ]);
    return {
      row: row.data,
      hand,
      revisions: checked(revisions),
      aliases: checked(aliases),
      conflicts: checked(conflicts),
      resolutions: checked(resolutions),
      live: checked(live)[0]?.observation ?? null,
    };
  }
  async source(id: string, handId: string) {
    const result = await this.db
      .from("source_records")
      .select("*")
      .eq("id", id)
      .eq("hand_id", handId)
      .maybeSingle();
    if (result.error || !result.data)
      throw new ImportError(
        404,
        "source_not_found",
        "This source record was not found.",
      );
    const record = result.data;
    const artifact = await new SupabaseImportRepository(
      this.db,
      this.owner,
    ).artifact(record.artifact_id);
    const start = record.byte_from,
      end = record.byte_to;
    if (start === null || end === null || end > artifact.bytes.length)
      throw new ImportError(
        409,
        "unknown_source",
        "The source span is unavailable.",
      );
    const raw = artifact.bytes.slice(start, end);
    if (createHash("sha256").update(raw).digest("hex") !== record.record_sha256)
      throw new ImportError(
        409,
        "source_hash",
        "The source could not be verified.",
      );
    return {
      record,
      raw,
      text: new TextDecoder().decode(raw),
      name: artifact.name,
      start,
    };
  }
  async write(id: string, body: Record<string, unknown>) {
    if (body.action === "note") {
      if (!Array.isArray(body.tags) || body.tags.length > 16)
        throw new ImportError(400, "library_tags", "Use up to 16 tags.");
      saved(
        (
          await this.db.rpc("set_hand_library_note", {
            p_hand: id,
            p_body: str(body.note, 4000),
            p_tags: [
              ...new Set(
                body.tags.map((tag: unknown) => str(tag, 32)).filter(Boolean),
              ),
            ],
          })
        ).error,
      );
    } else if (body.action === "session") {
      if (body.session !== null && !isUuid(body.session))
        throw new ImportError(
          400,
          "library_session",
          "Choose a valid session.",
        );
      saved(
        (
          await this.db.rpc("set_hand_library_session", {
            p_hand: id,
            p_session: body.session as string,
          })
        ).error,
      );
    } else if (
      body.action === "delete" &&
      body.confirm === "DELETE" &&
      isUuid(body.expected)
    ) {
      saved(
        (
          await this.db.rpc("delete_hand_library_hand", {
            p_hand: id,
            p_expected: body.expected,
          })
        ).error,
      );
    } else if (
      (body.action === "accept" || body.action === "keep") &&
      isUuid(body.source) &&
      isUuid(body.expected)
    ) {
      const existing = checked<Tables<"hands">>(
        await this.db.from("hands").select().eq("id", id).single(),
      );
      let alternative = {};
      if (body.action === "accept") {
        const source = await this.source(body.source, id);
        const [record] = parseHistory(source.raw).records;
        if (
          !record?.hand ||
          record.status !== "valid" ||
          record.parser?.name !== source.record.parser ||
          record.parser.version !== source.record.parser_version
        )
          throw new ImportError(
            400,
            "library_conflict_invalid",
            "Only a fully validated alternative from the recorded parser version can be accepted.",
          );
        const shift = (location: {
          byteFrom: number | null;
          byteTo: number | null;
          sourceRecordId: string;
        }) => ({
          ...location,
          byteFrom:
            location.byteFrom === null
              ? null
              : location.byteFrom + source.start,
          byteTo:
            location.byteTo === null ? null : location.byteTo + source.start,
        });
        const canonical = {
          ...record.hand,
          events: record.hand.events.map((e) => ({
            ...e,
            source: e.source ? shift(e.source) : undefined,
          })),
          cards: record.hand.cards.map((c) => ({
            ...c,
            source: c.source ? shift(c.source) : undefined,
          })),
          provenance: {
            ...record.hand.provenance,
            source: shift(record.source.location),
          },
        };
        const { hand, players, tournament, positions } = prepareImportedHand(
          record,
          canonical,
          body.source,
          id,
        );
        alternative = {
          p_evidence: jsonEvidence(
            encodePublication(
              hand,
              existing.idempotency_key,
              positions !== null,
            ),
          ),
          p_players: jsonEvidence(players),
          ...(tournament ? { p_tournament: tournament } : {}),
        };
      }
      saved(
        (
          await this.db.rpc("resolve_hand_library_conflict", {
            p_source: body.source,
            p_expected: body.expected,
            p_decision: body.action,
            ...alternative,
          })
        ).error,
      );
    } else
      throw new ImportError(
        400,
        "library_action",
        "Choose a supported hand action.",
      );
    return { id };
  }
  async builder(id: string, body: Record<string, unknown>, preview = false) {
    const previous = await this.db
      .from("hands")
      .select()
      .eq("id", id)
      .maybeSingle();
    if (previous.error) checked(previous);
    if (
      previous.data &&
      (!isUuid(body.expected) ||
        previous.data.active_revision_id !== body.expected)
    )
      throw new ImportError(
        409,
        "library_changed",
        "This hand changed. Reload it before saving.",
      );
    if (!previous.data && body.expected !== null)
      throw new ImportError(
        404,
        "library_not_found",
        "This hand was not found.",
      );
    const draft = object(body.draft);
    if (previous.data && draft.mode !== previous.data.mode)
      throw new ImportError(
        400,
        "library_mode",
        "An existing hand keeps its game type.",
      );
    const tournament =
      typeof draft.tournament === "string" && draft.tournament.trim()
        ? str(draft.tournament, 100)
        : null;
    const { hand, players, ledger, positions } = buildManual(
      draft,
      {
        id,
        namespace: previous.data?.namespace ?? "manual",
        nativeId: previous.data?.native_hand_id ?? null,
      },
      draft.mode === "tournament" && tournament
        ? isUuid(tournament)
          ? tournament
          : id
        : null,
    );
    const evidence = encodePublication(
      hand,
      previous.data?.idempotency_key ?? "builder:" + id,
      positions,
    );
    if (preview)
      return {
        issues: ledger.issues,
        pot: ledger.final.pot?.toString() ?? null,
        players: ledger.final.players
          ? [...ledger.final.players].map(([seat, p]) => ({
              seat,
              remaining: p.remaining?.toString() ?? null,
              total: p.total.toString(),
              folded: p.folded,
              allIn: p.allIn,
            }))
          : [],
      };
    const r = await this.db.rpc("publish_poker_revision", {
      p_evidence: jsonEvidence(evidence),
      p_players: jsonEvidence(players),
      ...(previous.data?.active_revision_id
        ? { p_expected: previous.data.active_revision_id }
        : {}),
      ...(tournament && !isUuid(tournament) && hand.unit.kind === "chips"
        ? { p_tournament: "manual:" + tournament }
        : {}),
    });
    saved(r.error);
    return { id: r.data };
  }
}
