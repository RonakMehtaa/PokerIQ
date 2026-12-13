import { createHash } from "node:crypto";
import { historyLimits, parseHistory, type ParsedRecord } from "../parsing";
import { rejected } from "../parsing/types";
import { indexOriginal, nextWindow } from "./checkpoints";
import {
  ImportError,
  importLimits,
  isUuid,
  safeFileName,
  type BatchSummary,
  type FileIssue,
  type FileManifest,
  type FileSummary,
} from "./model";

export type StoredArtifact = {
  id: string;
  name: string;
  sha256: string;
  bytes: Uint8Array;
};
export interface ImportRepository {
  capacity(): Promise<void>;
  start(id: string, files: FileManifest[]): Promise<void>;
  get(id: string): Promise<BatchSummary>;
  artifact(id: string): Promise<StoredArtifact>;
  preserve(file: FileSummary, bytes: Uint8Array): Promise<void>;
  uploadHandle(
    file: FileSummary,
  ): Promise<{ url: string; token: string; path: string }>;
  open(
    file: FileSummary,
    range?: { from: number; to: number },
  ): AsyncIterable<Uint8Array>;
  offsets(id: string, start: number): Promise<number[]>;
  reuse(id: string): Promise<number>;
  prepareIndexed(
    fileId: string,
    offsets: number[],
    format: string,
    issue?: FileIssue,
  ): Promise<void>;
  persistWindow(
    fileId: string,
    start: number,
    records: { record: ParsedRecord; sha256: string }[],
  ): Promise<void>;
}

const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

export function importManifest(input: unknown): FileManifest[] {
  if (
    !Array.isArray(input) ||
    input.length === 0 ||
    input.length > importLimits.files
  )
    throw new ImportError(
      400,
      "file_count",
      `Choose between one and ${importLimits.files} files.`,
    );
  let total = 0;
  const files = input.map((item: unknown): FileManifest => {
    if (
      !item ||
      typeof item !== "object" ||
      !("name" in item) ||
      typeof item.name !== "string" ||
      !("size" in item) ||
      typeof item.size !== "number" ||
      !Number.isInteger(item.size) ||
      !("sha256" in item) ||
      typeof item.sha256 !== "string" ||
      !/^[0-9a-f]{64}$/.test(item.sha256)
    )
      throw new ImportError(
        400,
        "manifest",
        "A selected file has invalid upload metadata.",
      );
    if (item.size < 1 || item.size > importLimits.fileBytes)
      throw new ImportError(
        413,
        "file_size",
        `Each file must be between 1 byte and ${importLimits.fileBytes / 1048576} MiB.`,
      );
    total += item.size;
    return {
      name: safeFileName(item.name),
      size: item.size,
      sha256: item.sha256,
    };
  });
  if (total > importLimits.batchBytes)
    throw new ImportError(
      413,
      "batch_size",
      `The batch cannot exceed ${importLimits.batchBytes / 1048576} MiB.`,
    );
  return files;
}

export class HandImportService {
  constructor(private readonly repo: ImportRepository) {}

  async start(id: unknown, files: unknown, attested: unknown) {
    if (!isUuid(id))
      throw new ImportError(
        400,
        "batch_id",
        "The import identifier is invalid.",
      );
    if (attested !== true)
      throw new ImportError(
        400,
        "attestation",
        "Confirm these are your own completed hands before importing.",
      );
    const manifest = importManifest(files);
    await this.repo.capacity();
    await this.repo.start(id, manifest);
    return this.repo.get(id);
  }

  private async pending(id: string, index: number) {
    const batch = await this.repo.get(id);
    const file = batch.files.find((entry) => entry.index === index);
    if (!file)
      throw new ImportError(404, "file_not_found", "This file was not found.");
    return { batch, file };
  }

  async authorizeUpload(id: string, index: number) {
    const { file } = await this.pending(id, index);
    if (file.status !== "pending")
      throw new ImportError(
        409,
        "upload_finished",
        "The file has already been verified.",
      );
    return this.repo.uploadHandle(file);
  }

  async verify(id: string, index: number) {
    const { batch, file } = await this.pending(id, index);
    if (file.status !== "pending") return batch;
    await this.repo.capacity();
    const indexed = await indexOriginal(this.repo.open(file), file);
    await this.repo.prepareIndexed(
      file.id,
      indexed.offsets,
      indexed.format,
      indexed.issue,
    );
    return this.repo.get(id);
  }

  async upload(id: string, index: number, bytes: Uint8Array) {
    const { batch, file } = await this.pending(id, index);
    if (file.status !== "pending") return batch;
    async function* chunk() {
      yield bytes;
    }
    const indexed = await indexOriginal(chunk(), file);
    if (!indexed.issue) await this.repo.preserve(file, bytes);
    await this.repo.prepareIndexed(
      file.id,
      indexed.offsets,
      indexed.format,
      indexed.issue,
    );
    return this.repo.get(id);
  }

  async step(id: string) {
    const batch = await this.repo.get(id);
    const file = batch.files.find((entry) => entry.status === "processing");
    if (!file?.artifactId) return batch;
    if (file.processed % 240 < importLimits.recordsPerStep)
      await this.repo.capacity();
    if (file.duplicateFile && (await this.repo.reuse(file.id)) > 0)
      return this.repo.get(id);
    const offsets = await this.repo.offsets(file.id, file.processed);
    const pending = nextWindow(offsets, 0);
    if (!pending) {
      // Previously started M3.2 batches already have a verified bounded original.
      const original = await this.repo.artifact(file.artifactId);
      const records = parseHistory(original.bytes).records;
      if (records.length !== file.detected) throw this.badCheckpoint();
      await this.repo.persistWindow(
        file.id,
        file.processed,
        records
          .slice(file.processed, file.processed + importLimits.recordsPerStep)
          .map((record) => ({ record, sha256: sha256(record.source.raw) })),
      );
      return this.repo.get(id);
    }
    const stream = this.repo.open(file, pending);
    let records: { record: ParsedRecord; sha256: string }[];
    if (
      pending.count === 1 &&
      pending.to - pending.from > historyLimits.recordBytes
    ) {
      const hash = createHash("sha256");
      let count = 0;
      for await (const chunk of stream) {
        hash.update(chunk);
        count += chunk.length;
      }
      if (count !== pending.to - pending.from) throw this.badCheckpoint();
      records = [
        {
          record: {
            ...rejected(
              "invalid",
              "record_limit",
              "Record exceeds the supported byte or line limit.",
            ),
            parser: null,
            source: {
              location: {
                sourceRecordId: `record:${pending.from}:${pending.to}`,
                byteFrom: pending.from,
                byteTo: pending.to,
              },
              raw: new Uint8Array(),
              lines: [],
            },
          },
          sha256: hash.digest("hex"),
        },
      ];
    } else {
      const bytes = Buffer.alloc(pending.to - pending.from);
      let at = 0;
      for await (const chunk of stream) {
        bytes.set(chunk, at);
        at += chunk.length;
      }
      if (at !== bytes.length) throw this.badCheckpoint();
      const parsed = parseHistory(bytes, undefined, pending.from);
      if (parsed.records.length !== pending.count) throw this.badCheckpoint();
      records = parsed.records.map((record) => ({
        record,
        sha256: sha256(record.source.raw),
      }));
    }
    await this.repo.persistWindow(file.id, file.processed, records);
    return this.repo.get(id);
  }

  private badCheckpoint() {
    return new ImportError(
      409,
      "parser_checkpoint",
      "The file no longer matches its saved byte checkpoint.",
    );
  }
}
