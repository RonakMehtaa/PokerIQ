import { createHash } from "node:crypto";
import { parseHistory, type ParsedRecord } from "../parsing";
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
  start(id: string, files: FileManifest[]): Promise<void>;
  get(id: string): Promise<BatchSummary>;
  artifact(id: string): Promise<StoredArtifact>;
  preserve(file: FileSummary, bytes: Uint8Array): Promise<void>;
  prepare(
    fileId: string,
    count: number,
    format: string,
    issue?: FileIssue,
  ): Promise<void>;
  persist(
    fileId: string,
    index: number,
    record: ParsedRecord,
    sha256: string,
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
      "Choose between one and four files.",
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
        "Each file must be between 1 byte and 1 MiB.",
      );
    total += item.size;
    return {
      name: safeFileName(item.name),
      size: item.size,
      sha256: item.sha256,
    };
  });
  if (total > importLimits.batchBytes)
    throw new ImportError(413, "batch_size", "The batch cannot exceed 4 MiB.");
  return files;
}

export function inspectBytes(bytes: Uint8Array) {
  // Tabs and line endings are allowed. Binary control bytes and archive signatures are not text.
  const binary = bytes.some(
    (byte) => byte < 32 && byte !== 9 && byte !== 10 && byte !== 13,
  );
  if (
    binary ||
    (bytes[0] === 0x1f && bytes[1] === 0x8b) ||
    (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4)
  )
    return { records: [], issue: "binary_input" as const, format: "Unknown" };
  const parsed = parseHistory(bytes);
  const code = parsed.diagnostics[0]?.code;
  const issue: FileIssue | undefined =
    code === "invalid_utf8"
      ? code
      : parsed.records.length > importLimits.recordsPerFile
        ? "record_count_limit"
        : parsed.records.length === 0
          ? "empty_input"
          : undefined;
  const formats = new Set(
    parsed.records.map((record) => record.parser?.name ?? "Unknown"),
  );
  const format =
    formats.size > 1 ? "Mixed" : (formats.values().next().value ?? "Unknown");
  return { records: parsed.records, issue, format };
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
    await this.repo.start(id, importManifest(files));
    return this.repo.get(id);
  }

  async upload(id: string, index: number, bytes: Uint8Array) {
    const batch = await this.repo.get(id);
    const file = batch.files.find((entry) => entry.index === index);
    if (!file)
      throw new ImportError(404, "file_not_found", "This file was not found.");
    if (file.status !== "pending") return batch;
    if (bytes.length !== file.size || sha256(bytes) !== file.sha256)
      throw new ImportError(
        409,
        "file_mismatch",
        "Select the same original file to continue this import.",
      );
    const { issue, records, format } = inspectBytes(bytes);
    if (!issue) await this.repo.preserve(file, bytes);
    await this.repo.prepare(file.id, records.length, format, issue);
    return this.repo.get(id);
  }

  async step(id: string) {
    const batch = await this.repo.get(id);
    const file = batch.files.find((entry) => entry.status === "processing");
    if (!file?.artifactId) return batch;
    const original = await this.repo.artifact(file.artifactId);
    const { records, issue } = inspectBytes(original.bytes);
    if (issue || records.length !== file.detected)
      throw new ImportError(
        409,
        "parser_checkpoint",
        "The file no longer matches its parser checkpoint.",
      );
    const deadline = performance.now() + 8000;
    for (
      let i = file.processed;
      i <
      Math.min(file.processed + importLimits.recordsPerStep, records.length);
      i++
    ) {
      if (i > file.processed && performance.now() >= deadline) break;
      const record = records[i];
      await this.repo.persist(file.id, i, record, sha256(record.source.raw));
    }
    return this.repo.get(id);
  }
}
