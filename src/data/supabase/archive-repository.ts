import "server-only";
import { randomUUID } from "node:crypto";
import { importLimits, ImportError } from "@/application/poker/imports/model";
import {
  archiveLimits,
  createArchive,
  MiB,
  readArchive,
  sha256,
  type Preference,
} from "@/application/poker/archive/format";
import {
  archiveChunks,
  previewRecords,
} from "@/application/poker/archive/plan";
import {
  type ArchiveData,
  type ArchiveRow,
} from "@/application/poker/archive/schema";
import { jsonEvidence, type PokerClient } from "./hand-repository";

function result<T>(
  value: { data: T | null; error: unknown },
  message: string,
  code = "archive_retry",
) {
  if (value.error || value.data === null) {
    const errorCode =
      value.error && typeof value.error === "object" && "code" in value.error
        ? value.error.code
        : null;
    if (errorCode === "54000")
      throw new ImportError(413, "archive_limit", message);
    if (errorCode === "42501")
      throw new ImportError(404, "archive_job", "This restore is unavailable.");
    throw new ImportError(503, code, message);
  }
  return value.data;
}

const bucket = "pokeriq-archives";
const privateOptions = {
  contentType: "application/zip",
  upsert: false,
  cacheControl: "0",
};
const jobFields =
  "id,size,state,next_chunk,chunk_count,summary,results,created_at";

export class ArchiveRepository {
  constructor(
    private readonly db: PokerClient,
    private readonly owner: string,
  ) {}
  private object(id: string) {
    return this.owner + "/" + id + ".zip";
  }

  async recent() {
    return result(
      await this.db
        .from("archive_restore_jobs")
        .select(jobFields)
        .order("created_at", { ascending: false })
        .limit(12),
      "Restore history could not be read.",
    );
  }

  async job(id: string) {
    const response = await this.db
      .from("archive_restore_jobs")
      .select(jobFields)
      .eq("id", id)
      .maybeSingle();
    if (!response.error && !response.data)
      throw new ImportError(404, "archive_job", "This restore is unavailable.");
    return result(response, "Restore progress could not be read.");
  }

  async handSummaries() {
    const rows = result(
      await this.db.rpc("archive_hand_csv"),
      "Hand summaries could not be read.",
    ) as unknown as ArchiveRow[];
    if (rows.length > archiveLimits.records)
      throw new ImportError(
        413,
        "archive_limit",
        "The hand export exceeds the record limit.",
      );
    return rows;
  }

  async snapshot(originals = false) {
    return result(
      await this.db.rpc("archive_snapshot", { p_originals: originals }),
      "The snapshot could not be read within the archive limits. Try again or export without originals.",
    ) as unknown as ArchiveData;
  }

  async prepareExport(includeOriginals: boolean, theme?: Preference) {
    const data = await this.snapshot(includeOriginals);
    const originals = new Map<string, Buffer>();
    let originalBytes = 0;
    const projection: ArchiveRow[] = [];
    for (let cursor = 0; cursor < data.source_artifacts.length; cursor += 6) {
      const batch = data.source_artifacts.slice(cursor, cursor + 6);
      await Promise.all(
        batch.map(async ({ original_bytes, storage_path, ...row }) => {
          let bytes: Buffer | undefined;
          if (
            typeof original_bytes === "string" &&
            original_bytes.startsWith("\\x")
          )
            bytes = Buffer.from(original_bytes.slice(2), "hex");
          else if (typeof storage_path === "string") {
            if (storage_path !== this.owner + "/" + row.content_sha256 + ".txt")
              throw new ImportError(
                409,
                "archive_artifact",
                "An original file has an invalid storage reference.",
              );
            const file = result(
              await this.db.storage
                .from("hand-history-originals")
                .download(storage_path),
              "An original file could not be verified. Retry or export without originals.",
            );
            if (file.size > importLimits.fileBytes)
              throw new ImportError(
                409,
                "archive_artifact",
                "An original file exceeds its supported size.",
              );
            bytes = Buffer.from(await file.arrayBuffer());
          }
          if (bytes) {
            if (sha256(bytes) !== row.content_sha256)
              throw new ImportError(
                409,
                "archive_artifact",
                "An original file failed its checksum. Retry or export without originals.",
              );
            originalBytes += bytes.length;
            if (originalBytes > archiveLimits.uncompressed)
              throw new ImportError(
                413,
                "archive_limit",
                "The originals exceed the archive size limit. Export without originals.",
              );
            originals.set(String(row.content_sha256), bytes);
          }
        }),
      );
      projection.push(
        ...batch.map(
          (row) =>
            Object.fromEntries(
              Object.entries(row).filter(
                ([key]) => key !== "original_bytes" && key !== "storage_path",
              ),
            ) as ArchiveRow,
        ),
      );
    }
    data.source_artifacts = projection;
    const { manifest, bytes } = await createArchive(data, originals, theme);
    const name = this.object(randomUUID() + "-export");
    const storage = this.db.storage.from(bucket);
    result(
      await storage.upload(name, bytes, privateOptions),
      "The completed download could not be prepared. Try again.",
    );
    const filename = `PokerIQ-backup-${manifest.exportedAt.slice(0, 10)}.zip`;
    const link = result(
      await storage.createSignedUrl(name, 900, { download: filename }),
      "The download link could not be prepared.",
    );
    return { manifest, size: bytes.length, filename, download: link.signedUrl };
  }

  async cleanup() {
    const storage = this.db.storage.from(bucket);
    const found = await storage.list(this.owner, {
      limit: 100,
      sortBy: { column: "created_at", order: "asc" },
    });
    const expired = (found.data ?? [])
      .filter(
        (item) =>
          item.created_at &&
          item.name.endsWith(".zip") &&
          Date.parse(item.created_at) <
            Date.now() -
              (item.name.endsWith("-export.zip") ? 86_400_000 : 7 * 86_400_000),
      )
      .slice(0, 25);
    if (expired.length)
      await storage.remove(expired.map((item) => this.owner + "/" + item.name));
  }

  async start(size: number) {
    const id = result(
      await this.db.rpc("archive_start", { p_size: size }),
      "A restore could not be opened. Resume a recent restore or try again.",
    );
    const { signedUrl } = result(
      await this.db.storage.from(bucket).createSignedUploadUrl(this.object(id)),
      "The private upload could not be opened.",
    );
    return { id, upload: signedUrl };
  }

  async preview(id: string) {
    const job = await this.job(id);
    if (job.state !== "uploaded") return job;
    const file = result(
      await this.db.storage.from(bucket).download(this.object(id)),
      "The archive upload is unavailable. Retry uploading the file.",
    );
    if (file.size !== job.size || file.size > archiveLimits.compressed)
      throw new ImportError(
        400,
        "archive_size",
        "The uploaded file does not match the selected archive size.",
      );
    const archive = await readArchive(Buffer.from(await file.arrayBuffer()));
    const originals = this.db.storage.from("hand-history-originals");
    for (const [hash, bytes] of archive.originals) {
      if (bytes.length <= MiB) continue;
      const path = this.owner + "/" + hash + ".txt";
      await originals.upload(path, bytes, {
        contentType: "text/plain",
        upsert: false,
        cacheControl: "0",
      });
      const verified = result(
        await originals.download(path),
        "The large original could not be staged. Retry validation.",
      );
      if (
        verified.size !== bytes.length ||
        sha256(Buffer.from(await verified.arrayBuffer())) !== hash
      )
        throw new ImportError(
          409,
          "archive_artifact",
          "A staged original failed verification.",
        );
    }
    const current = await this.snapshot();
    const { categories, exportedAt, artifacts, omissions, preferences } =
      archive.manifest;
    const summary = {
      categories,
      exportedAt,
      artifactCount: artifacts.length,
      omissions,
      preferences,
      candidates: previewRecords(archive.data, current),
    };
    let part = 0;
    let pending: PromiseLike<void>[] = [];
    for (const unit of archiveChunks(archive)) {
      if (part >= 4096)
        throw new ImportError(
          413,
          "archive_limit",
          "The archive requires too many restore groups.",
        );
      pending.push(
        this.db
          .rpc("archive_stage", {
            p_id: id,
            p_part: part++,
            p_fingerprint: archive.fingerprint,
            p_payload: jsonEvidence(unit),
          })
          .then((response) => {
            if (response.error)
              throw new ImportError(
                503,
                "archive_stage",
                "Archive staging was interrupted. Retry validation to resume.",
              );
          }),
      );
      if (pending.length === 6) {
        await Promise.all(pending);
        pending = [];
      }
    }
    await Promise.all(pending);
    const ready = await this.db.rpc("archive_ready", {
      p_id: id,
      p_fingerprint: archive.fingerprint,
      p_count: part,
      p_summary: jsonEvidence(summary),
    });
    if (ready.error)
      throw new ImportError(
        503,
        "archive_stage",
        "Archive staging was interrupted. Retry validation to resume.",
      );
    return this.job(id);
  }

  async step(id: string, expected: number) {
    const job = result(
      await this.db.rpc("archive_step", { p_id: id, p_expected: expected }),
      "Restore paused. Retry to continue from the last committed group.",
    );
    if (job.state === "complete")
      await this.db.storage.from(bucket).remove([this.object(id)]);
    return job;
  }
}
