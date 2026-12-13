import { ImportError } from "@/application/poker/imports/model";
import { MiB, type Archive } from "./format";
import {
  schema,
  type ArchiveData,
  type ArchiveRow,
  type Table,
} from "./schema";

type Unit = {
  kind: Table;
  row: ArchiveRow;
  children?: Record<string, (ArchiveRow | string)[]>;
};

function grouped(data: ArchiveData, table: Table, key: string) {
  const groups = new Map<string, ArchiveRow[]>();
  for (const row of data[table]) {
    const id = String(row[key]);
    const rows = groups.get(id) ?? [];
    rows.push(row);
    groups.set(id, rows);
  }
  return groups;
}

function* units(archive: Archive): Generator<Unit> {
  const { data, originals } = archive;
  const basics = [
    "import_batches",
    "player_identities",
    "player_source_identifiers",
    "hero_mappings",
    "tournaments",
  ] as const;
  for (const kind of basics) for (const row of data[kind]) yield { kind, row };
  for (const row of data.source_artifacts) {
    const bytes = originals.get(String(row.content_sha256));
    yield {
      kind: "source_artifacts",
      row:
        bytes && bytes.length > MiB
          ? { ...row, _storage_size: bytes.length }
          : bytes
            ? { ...row, _bytes: bytes.toString("hex") }
            : row,
    };
  }
  const details = grouped(data, "live_session_details", "session_id");
  for (const row of data.sessions)
    yield {
      kind: "sessions",
      row,
      children: { live_session_details: details.get(row.id) ?? [] },
    };
  for (const row of data.source_records) yield { kind: "source_records", row };
  const byHand = {
    hand_revisions: grouped(data, "hand_revisions", "hand_id"),
    user_notes: grouped(data, "user_notes", "hand_id"),
    hand_study_notes: grouped(data, "hand_study_notes", "hand_id"),
    hand_study_reviews: grouped(data, "hand_study_reviews", "hand_id"),
    live_hand_observations: grouped(data, "live_hand_observations", "hand_id"),
    session_hand_memberships: grouped(
      data,
      "session_hand_memberships",
      "hand_id",
    ),
    linked_sources: grouped(data, "source_records", "hand_id"),
  };
  const types = [
    "hand_seats",
    "hand_events",
    "observed_cards",
    "pots",
    "pot_eligibility",
    "pot_awards",
  ] as const;
  const byRevision = types.map((type) => ({
    type,
    byId: grouped(data, type, "revision_id"),
  }));
  for (const row of data.hands) {
    const revisions = byHand.hand_revisions
      .get(row.id)!
      .sort((a, b) => Number(a.revision_no) - Number(b.revision_no));
    const children: Unit["children"] = {
      hand_revisions: revisions,
      session_hand_memberships:
        byHand.session_hand_memberships.get(row.id) ?? [],
      live_hand_observations: byHand.live_hand_observations.get(row.id) ?? [],
      user_notes: byHand.user_notes.get(row.id) ?? [],
      hand_study_notes: byHand.hand_study_notes.get(row.id) ?? [],
      hand_study_reviews: byHand.hand_study_reviews.get(row.id) ?? [],
      linked_sources: byHand.linked_sources.get(row.id)?.map((r) => r.id) ?? [],
    };
    for (const { type, byId } of byRevision)
      children[type] = revisions.flatMap((rev) => byId.get(rev.id) ?? []);
    yield { kind: "hands", row, children };
  }
  for (const row of data.user_notes)
    if (!row.hand_id) yield { kind: "user_notes", row };
  const final = [
    "tournament_entries",
    "import_batch_files",
    "import_file_records",
    "import_diagnostics",
    "hand_conflict_resolutions",
    "saved_report_definitions",
    "study_collections",
    "study_diagnostic_reviews",
    "study_collection_hands",
  ] as const;
  for (const kind of final) for (const row of data[kind]) yield { kind, row };
}

export function* archiveChunks(archive: Archive): Generator<Unit[]> {
  let chunk: Unit[] = [];
  let size = 0;
  for (const unit of units(archive)) {
    const bytes = Buffer.byteLength(JSON.stringify(unit));
    if (bytes > 2.5 * MiB)
      throw new ImportError(
        413,
        "archive_group",
        "A single restore group exceeds the supported size.",
      );
    if (chunk.length === 80 || size + bytes > 2.5 * MiB) {
      yield chunk;
      chunk = [];
      size = 0;
    }
    chunk.push(unit);
    size += bytes;
  }
  if (chunk.length) yield chunk;
}

export function previewRecords(incoming: ArchiveData, current: ArchiveData) {
  const result = { new: 0, duplicate: 0, conflict: 0, unresolved: 0 };
  // This is a point-in-time estimate. Restore rechecks against the current owner and dependency map on each commit.
  for (const table of [
    "hands",
    "sessions",
    "source_artifacts",
    "tournament_entries",
    "player_identities",
  ] as const) {
    const keys = schema[table].keys as readonly string[];
    function domain(row: ArchiveRow) {
      if (table === "hands" && row.native_hand_id)
        return JSON.stringify([row.namespace, row.native_hand_id]);
      if (table === "sessions")
        return JSON.stringify([
          row.namespace,
          row.mode,
          row.started_at,
          row.label,
        ]);
      return JSON.stringify(keys.map((key) => row[key]));
    }
    const byId = new Map(current[table].map((row) => [row.id, row]));
    const byKey = new Map(current[table].map((row) => [domain(row), row]));
    for (const row of incoming[table]) {
      const existing = byId.get(row.id) ?? byKey.get(domain(row));
      if (!existing) result.new++;
      else if (table === "source_artifacts") result.duplicate++;
      else if (
        table === "hands" &&
        row.active_revision_id === existing.active_revision_id
      )
        result.duplicate++;
      else if (
        table === "hands" ||
        table === "sessions" ||
        table === "player_identities"
      ) {
        const fields =
          table === "hands"
            ? ["active_revision_id"]
            : table === "sessions"
              ? ["label", "started_at", "ended_at", "currency"]
              : ["alias"];
        if (fields.every((key) => row[key] === existing[key]))
          result.duplicate++;
        else result.conflict++;
      } else result.unresolved++;
    }
  }
  return result;
}
