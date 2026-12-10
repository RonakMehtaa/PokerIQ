import { createHash, randomUUID } from "node:crypto";
import {
  ImportError,
  type BatchDetail,
  type BatchStatus,
  type BatchSummary,
  type FileDiagnostic,
  type FileIssue,
  type FileManifest,
  type FileStatus,
  type FileSummary,
  type RecordStatus,
} from "@/application/poker/imports/model";
import type {
  ImportRepository,
  StoredArtifact,
} from "@/application/poker/imports/service";
import type { ParsedRecord } from "@/application/poker/parsing";
import { derivePositions } from "@/domain/poker/context";
import type { Hand, SourceLocation } from "@/domain/poker/hand";
import {
  encodePublication,
  jsonEvidence,
  type PokerClient,
} from "./hand-repository";
import type { Tables } from "./database.types";

const bucket = "hand-history-originals";
const digest = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const readError = () =>
  new ImportError(
    503,
    "import_unavailable",
    "Import storage is unavailable. Try again to resume from the last saved record.",
  );

function required<T>(response: { data: T | null; error: unknown }): T {
  if (response.error || response.data === null) throw readError();
  return response.data;
}

function fileSummary(row: Tables<"hand_import_file_summary">): FileSummary {
  return {
    id: row.id!,
    index: row.file_index!,
    name: row.file_name!,
    size: row.byte_size!,
    sha256: row.content_sha256!,
    status: row.status as FileStatus,
    artifactId: row.artifact_id,
    format: row.source_format,
    issue: row.file_issue,
    duplicateFile: row.duplicate_file === true,
    detected: row.record_count!,
    processed: row.next_record!,
    counts: {
      accepted: row.accepted ?? 0,
      partial: row.partial ?? 0,
      duplicate: row.duplicate ?? 0,
      conflict: row.conflict ?? 0,
      rejected: row.rejected ?? 0,
      unsupported: row.unsupported ?? 0,
    },
  };
}

export class SupabaseImportRepository implements ImportRepository {
  constructor(
    private readonly client: PokerClient,
    private readonly owner: string,
  ) {}

  async start(id: string, files: FileManifest[]) {
    const result = await this.client.rpc("start_hand_import", {
      p_id: id,
      p_files: jsonEvidence(files),
    });
    if (result.error?.code === "22023")
      throw new ImportError(
        409,
        "manifest_conflict",
        "This import ID already belongs to a different selection.",
      );
    required(result);
  }

  async get(id: string): Promise<BatchSummary> {
    const result = await this.client
      .from("import_batches")
      .select("id,created_at,status")
      .eq("namespace", "hand-history")
      .eq("id", id)
      .maybeSingle();
    if (result.error) throw readError();
    if (!result.data)
      throw new ImportError(
        404,
        "batch_not_found",
        "This import was not found.",
      );
    const files = required(
      await this.client
        .from("hand_import_file_summary")
        .select()
        .eq("batch_id", id)
        .order("file_index"),
    );
    return {
      id,
      createdAt: result.data.created_at,
      status: result.data.status as BatchStatus,
      files: files.map(fileSummary),
    };
  }

  async list(): Promise<BatchSummary[]> {
    const batches = required(
      await this.client
        .from("import_batches")
        .select("id,created_at,status")
        .eq("namespace", "hand-history")
        .order("created_at", { ascending: false })
        .limit(20),
    );
    if (batches.length === 0) return [];
    const files = required(
      await this.client
        .from("hand_import_file_summary")
        .select()
        .in(
          "batch_id",
          batches.map((batch) => batch.id),
        )
        .order("file_index"),
    );
    return batches.map((batch) => ({
      id: batch.id,
      createdAt: batch.created_at,
      status: batch.status as BatchStatus,
      files: files
        .filter((file) => file.batch_id === batch.id)
        .map(fileSummary),
    }));
  }

  async detail(id: string): Promise<BatchDetail> {
    const batch = await this.get(id);
    const diagnostics = await Promise.all(
      batch.files.map(async (file) => {
        const results = required(
          await this.client
            .from("import_file_records")
            .select(
              "record_index,status,source_records(id,byte_from,byte_to,import_diagnostics(code,path,message,severity))",
            )
            .eq("file_id", file.id)
            .in("status", ["partial", "conflict", "rejected", "unsupported"])
            .order("record_index")
            .limit(100)
            .limit(20, {
              referencedTable: "source_records.import_diagnostics",
            }),
        );
        const entries: FileDiagnostic[] = results.map((record) => {
          const source = record.source_records;
          return {
            index: record.record_index,
            status: record.status as RecordStatus,
            byteFrom: source?.byte_from ?? null,
            byteTo: source?.byte_to ?? null,
            issues: (source?.import_diagnostics ?? [])
              .slice(0, 20)
              .map((issue) => ({
                code: issue.code,
                path: issue.path ?? "source",
                message: issue.message,
                severity: issue.severity === "error" ? "error" : "warning",
              })),
          };
        });
        return [file.id, entries] as const;
      }),
    );
    return { ...batch, diagnostics: Object.fromEntries(diagnostics) };
  }

  private async stored(
    row: Pick<
      Tables<"source_artifacts">,
      "original_bytes" | "storage_path" | "content_sha256" | "byte_size"
    >,
  ) {
    let bytes: Uint8Array;
    if (row.storage_path) {
      const result = await this.client.storage
        .from(bucket)
        .download(row.storage_path);
      if (result.error || !result.data || result.data.size !== row.byte_size)
        throw readError();
      bytes = new Uint8Array(await result.data.arrayBuffer());
    } else {
      if (!row.original_bytes?.startsWith("\\x")) throw readError();
      bytes = Buffer.from(row.original_bytes.slice(2), "hex");
    }
    if (digest(bytes) !== row.content_sha256) throw readError();
    return bytes;
  }

  async artifact(id: string): Promise<StoredArtifact> {
    const lookup = await this.client
      .from("source_artifacts")
      .select(
        "id,file_name,original_bytes,storage_path,content_sha256,byte_size,archive_metadata_only",
      )
      .eq("id", id)
      .maybeSingle();
    if (lookup.error) throw readError();
    if (!lookup.data)
      throw new ImportError(
        404,
        "artifact_not_found",
        "This source file was not found.",
      );
    const row = lookup.data;
    if (row.archive_metadata_only)
      throw new ImportError(
        404,
        "artifact_omitted",
        "This original was omitted from the restored backup.",
      );
    return {
      id: row.id,
      name: row.file_name ?? "hand-history.txt",
      sha256: row.content_sha256,
      bytes: await this.stored(row),
    };
  }

  async preserve(file: FileSummary, bytes: Uint8Array) {
    const lookup = await this.client
      .from("source_artifacts")
      .select(
        "original_bytes,storage_path,content_sha256,byte_size,archive_metadata_only",
      )
      .eq("content_sha256", file.sha256)
      .maybeSingle();
    if (lookup.error) throw readError();
    if (lookup.data?.archive_metadata_only) {
      const attached = await this.client.rpc("archive_attach_original", {
        p_hash: file.sha256,
        p_bytes: Buffer.from(bytes).toString("hex"),
      });
      if (attached.error) throw readError();
      return;
    }
    if (lookup.data) {
      await this.stored(lookup.data);
      return;
    }
    const path = this.owner + "/" + file.sha256 + ".txt";
    // Immutable object keys let parallel uploads converge. The authenticated
    // download is the verifier even when another request won the upload race.
    await this.client.storage.from(bucket).upload(path, Buffer.from(bytes), {
      contentType: "text/plain",
      upsert: false,
      cacheControl: "0",
    });
    await this.stored({
      storage_path: path,
      byte_size: bytes.length,
      content_sha256: file.sha256,
      original_bytes: null,
    });
  }

  async prepare(id: string, count: number, format: string, issue?: FileIssue) {
    const result = await this.client.rpc("prepare_hand_import_file", {
      p_file: id,
      p_count: count,
      p_format: format,
      ...(issue ? { p_issue: issue } : {}),
    });
    if (result.error) throw readError();
  }

  async persist(
    fileId: string,
    index: number,
    record: ParsedRecord,
    sha256: string,
  ) {
    const sourceId = randomUUID();
    const canonical =
      (record.status === "valid" || record.status === "partial") &&
      record.hand !== null
        ? record.hand
        : null;
    const source = {
      id: sourceId,
      record_sha256: sha256,
      byte_from: record.source.location.byteFrom,
      byte_to: record.source.location.byteTo,
      parser: record.parser?.name ?? "unknown",
      parser_version: record.parser?.version ?? "unrecognized",
      status: canonical
        ? record.status === "valid"
          ? "accepted"
          : "partial"
        : record.status === "unsupported"
          ? "unsupported"
          : "rejected",
      observed_metadata: {
        table: record.metadata?.table ?? null,
        sourceTimestamp: record.metadata?.sourceTimestamp ?? null,
        tournamentId: record.metadata?.tournamentId ?? null,
        settlement: record.settlement,
      },
      diagnostics: record.diagnostics.slice(0, 1000),
    };
    const checkpoint = {
      p_file: fileId,
      p_index: index,
      p_source: jsonEvidence(source),
    };
    if (!canonical) {
      const result = await this.client.rpc(
        "persist_hand_import_record",
        checkpoint,
      );
      if (result.error) throw readError();
      return;
    }
    const { hand, players, positions, tournament } = prepareImportedHand(
      record,
      canonical,
      sourceId,
      randomUUID(),
    );
    let evidence: ReturnType<typeof encodePublication> | undefined;
    try {
      evidence = encodePublication(
        hand,
        "record:" + sha256,
        positions !== null,
      );
    } catch (error) {
      if (!(error instanceof TypeError) && !(error instanceof RangeError))
        throw error;
    }
    if (evidence) {
      const result = await this.client.rpc("persist_hand_import_record", {
        ...checkpoint,
        p_evidence: jsonEvidence(evidence),
        p_players: jsonEvidence(players),
        ...(tournament ? { p_tournament: tournament } : {}),
      });
      if (!result.error) return;
      if (!/^(22|23)/.test(result.error.code)) throw readError();
    }
    // A constraint failure has rolled back the graph and source record. Record
    // a bounded, user-safe rejection at the same checkpoint in a new transaction.
    const result = await this.client.rpc("persist_hand_import_record", {
      ...checkpoint,
      p_source: jsonEvidence({
        ...source,
        status: "rejected",
        diagnostics: [
          ...source.diagnostics,
          {
            severity: "error",
            code: "persistence_rejected",
            path: "source",
            message: "The hand could not be stored as canonical evidence.",
          },
        ],
      }),
    });
    if (result.error) throw readError();
  }
}

export function prepareImportedHand(
  record: ParsedRecord,
  canonical: Hand,
  sourceId: string,
  handId: string,
) {
  const tokens = new Map(
    record.players.map((player) => [player.id, randomUUID()]),
  );
  const positions = derivePositions(canonical);
  const reference = (location: SourceLocation): SourceLocation => ({
    ...location,
    sourceRecordId: sourceId,
  });
  const tournament =
    canonical.unit.kind === "chips" ? canonical.unit.tournamentId : null;
  const hand: Hand = {
    ...canonical,
    id: handId,
    unit:
      canonical.unit.kind === "chips"
        ? { kind: "chips", tournamentId: randomUUID() }
        : canonical.unit,
    seats: canonical.seats.map((seat) => ({
      ...seat,
      position: positions?.get(seat.index) ?? seat.position,
      playerId:
        seat.playerId === null ? null : (tokens.get(seat.playerId) ?? null),
    })),
    events: canonical.events.map((event) => ({
      ...event,
      source: event.source ? reference(event.source) : undefined,
    })),
    cards: canonical.cards.map((card) => ({
      ...card,
      source: card.source ? reference(card.source) : undefined,
    })),
    provenance: {
      origin: "import",
      source: reference(record.source.location),
    },
    issues: record.diagnostics.slice(0, 1000),
  };
  const players = record.players.map((player) => ({
    token: tokens.get(player.id),
    source_key: player.sourceKey,
    alias: player.alias,
  }));
  return { hand, players, positions, tournament };
}
