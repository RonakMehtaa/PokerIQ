import { createHash, randomUUID } from "node:crypto";
import {
  ImportError,
  importLimits,
  type BatchDetail,
  type BatchStatus,
  type BatchSummary as ImportBatch,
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

function stage(value: string | null): ImportBatch["derivation"] {
  return value === "core" ||
    value === "advanced" ||
    value === "all-in" ||
    value === "ready"
    ? value
    : undefined;
}

export class SupabaseImportRepository implements ImportRepository {
  constructor(
    private readonly client: PokerClient,
    private readonly owner: string,
  ) {}

  async capacity() {
    const configured = process.env.POKERIQ_DATABASE_WATERMARK_BYTES;
    if (!configured && process.env.VERCEL_ENV !== "production") return;
    const parsed = Number(configured);
    const threshold =
      Number.isInteger(parsed) && parsed >= 100_000_000 && parsed <= 500_000_000
        ? parsed
        : 400_000_000;
    const result = await this.client.rpc("poker_import_capacity", {
      p_watermark: threshold,
    });
    if (!required(result))
      throw new ImportError(
        409,
        "import_capacity",
        "Import paused near the database capacity limit. Back up your data, then free space before resuming.",
      );
  }

  async start(id: string, files: FileManifest[]) {
    const abandoned = await this.client.rpc("poker_abandoned_originals");
    if (abandoned.data?.length)
      await this.client.storage.from(bucket).remove(abandoned.data);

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
      .select("id,created_at,status,checkpoint")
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
      derivation: stage(result.data.checkpoint),
      status: result.data.status as BatchStatus,
      files: files.map(fileSummary),
    };
  }

  async changeDerivation(id: string, expected: string, next: string) {
    const result = await this.client
      .from("import_batches")
      .update({ checkpoint: next })
      .eq("id", id)
      .eq("namespace", "hand-history")
      .eq("checkpoint", expected);
    if (result.error) throw readError();
  }

  async list(): Promise<BatchSummary[]> {
    const batches = required(
      await this.client
        .from("import_batches")
        .select("id,created_at,status,checkpoint")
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
      derivation: stage(batch.checkpoint),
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

  private path(file: FileSummary) {
    return this.owner + "/" + file.sha256 + ".txt";
  }

  async uploadHandle(file: FileSummary) {
    const handle = required(
      await this.client.storage
        .from(bucket)
        .createSignedUploadUrl(this.path(file)),
    );
    return { url: handle.signedUrl, token: handle.token, path: handle.path };
  }

  private async remote(path: string, range?: { from: number; to: number }) {
    const signed = await this.client.storage
      .from(bucket)
      .createSignedUrl(path, 90);
    if (signed.error || !signed.data)
      throw new ImportError(
        404,
        "upload_missing",
        "The original file has not arrived in private storage.",
      );
    const response = await fetch(signed.data.signedUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
      ...(range
        ? { headers: { Range: `bytes=${range.from}-${range.to - 1}` } }
        : {}),
    });
    if (response.status === 404 || response.status === 400)
      throw new ImportError(
        404,
        "upload_missing",
        "The original file has not arrived in private storage.",
      );
    if (!response.ok || !response.body) throw readError();
    return response;
  }

  async *open(file: FileSummary, range?: { from: number; to: number }) {
    const lookup = await this.client
      .from("source_artifacts")
      .select("storage_path,original_bytes,archive_metadata_only")
      .eq("content_sha256", file.sha256)
      .maybeSingle();
    if (lookup.error) throw readError();
    if (
      lookup.data?.original_bytes?.startsWith("\\x") &&
      !lookup.data.archive_metadata_only
    ) {
      const bytes = Buffer.from(lookup.data.original_bytes.slice(2), "hex");
      yield range ? bytes.subarray(range.from, range.to) : bytes;
      return;
    }
    const response = await this.remote(this.path(file), range);
    const receivedRange =
      range && `bytes ${range.from}-${range.to - 1}/${file.size}`;
    const reader = response.body!.getReader();
    let skipped = range?.from ?? 0;
    let left = range ? range.to - range.from : file.size + 1;
    if (range && response.status === 206) {
      if (response.headers.get("content-range") !== receivedRange) {
        await reader.cancel();
        throw readError();
      }
      skipped = 0;
    } else if (range && response.status !== 206) {
      await reader.cancel();
      throw new ImportError(
        503,
        "storage_range",
        "Storage could not read the saved byte window. Resume to retry.",
      );
    }
    try {
      while (left > 0) {
        const { done, value } = await reader.read();
        if (done) break;
        const start = Math.min(skipped, value.length);
        skipped -= start;
        const slice = value.subarray(start, start + left);
        left -= slice.length;
        if (slice.length) yield slice;
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  async reuse(id: string) {
    return required(
      await this.client.rpc("reuse_import_records", { p_file: id }),
    );
  }

  async offsets(id: string, start: number) {
    const result = await this.client.rpc("hand_import_offsets", {
      p_file: id,
      p_start: start,
    });
    return required(result);
  }

  async prepareIndexed(
    id: string,
    offsets: number[],
    format: string,
    issue?: FileIssue,
  ) {
    const result = await this.client.rpc("prepare_indexed_hand_import", {
      p_file: id,
      p_offsets: offsets,
      p_format: format,
      ...(issue ? { p_issue: issue } : {}),
    });
    if (result.error?.code === "54000")
      throw new ImportError(
        413,
        "batch_records",
        `This batch exceeds ${importLimits.recordsPerBatch.toLocaleString("en-US")} hand records.`,
      );
    if (result.error) throw readError();
  }

  async downloadLink(id: string) {
    const lookup = await this.client
      .from("source_artifacts")
      .select("storage_path,byte_size")
      .eq("id", id)
      .maybeSingle();
    if (lookup.error) throw readError();
    if (
      !lookup.data?.storage_path ||
      (lookup.data.byte_size ?? 0) <= importLimits.legacyUploadBytes
    )
      return null;
    return required(
      await this.client.storage
        .from(bucket)
        .createSignedUrl(lookup.data.storage_path, 60, {
          download: "pokeriq-hand-history.txt",
        }),
    ).signedUrl;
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

  private publication(record: ParsedRecord, sha256: string) {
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

    if (!canonical) return { source };
    const { hand, players, positions, tournament } = prepareImportedHand(
      record,
      canonical,
      sourceId,
      randomUUID(),
    );
    try {
      return {
        source,
        evidence: encodePublication(
          hand,
          "record:" + sha256,
          positions !== null,
        ),
        players,
        ...(tournament ? { tournament } : {}),
      };
    } catch (error) {
      if (!(error instanceof TypeError) && !(error instanceof RangeError))
        throw error;
      source.status = "rejected";
      source.diagnostics.push({
        severity: "error",
        code: "persistence_rejected",
        path: "source",
        message: "The hand could not be stored as canonical evidence.",
      });
      return { source };
    }
  }

  async persistWindow(
    file: string,
    start: number,
    records: { record: ParsedRecord; sha256: string }[],
  ) {
    const result = await this.client.rpc("persist_hand_import_window", {
      p_file: file,
      p_start: start,
      p_rows: jsonEvidence(
        records.map(({ record, sha256 }) => this.publication(record, sha256)),
      ),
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
