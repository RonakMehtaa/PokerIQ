import type { ValidationIssue } from "@/domain/poker/hand";

export const importLimits = {
  legacyUploadBytes: 1_048_576,
  fileBytes: 12 * 1024 * 1024,
  files: 20,
  batchBytes: 100 * 1024 * 1024,
  recordsPerFile: 50_000,
  recordsPerBatch: 100_000,
  zipEntries: 60,
  expandedZipBytes: 40 * 1024 * 1024,
  windowBytes: 768 * 1024,
  recordsPerStep: 12,
};
export const importStatus = [
  "accepted",
  "partial",
  "duplicate",
  "conflict",
  "rejected",
  "unsupported",
] as const;
export type RecordStatus = (typeof importStatus)[number];
export type ImportCounts = Record<RecordStatus, number>;
export type FileManifest = { name: string; size: number; sha256: string };
export type FileStatus = "pending" | "processing" | "complete" | "failed";
export type BatchStatus = FileStatus | "complete_with_issues";
export type FileIssue =
  "invalid_utf8" | "binary_input" | "empty_input" | "record_count_limit";
export type FileSummary = FileManifest & {
  id: string;
  index: number;
  status: FileStatus;
  artifactId: string | null;
  format: string | null;
  issue: string | null;
  duplicateFile: boolean;
  detected: number;
  processed: number;
  counts: ImportCounts;
};
export type FileDiagnostic = {
  index: number;
  status: RecordStatus;
  byteFrom: number | null;
  byteTo: number | null;
  issues: ValidationIssue[];
};
export type BatchSummary = {
  id: string;
  createdAt: string;
  derivation?: "core" | "advanced" | "all-in" | "ready";
  status: BatchStatus;
  files: FileSummary[];
};
export type BatchDetail = BatchSummary & {
  diagnostics: Record<string, FileDiagnostic[]>;
};

export class ImportError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

export function safeFileName(name: string) {
  const basename = (name.normalize("NFC").split(/[\\/]/).at(-1) ?? "")
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, "")
    .trim();
  if (!/\.txt$/i.test(basename))
    throw new ImportError(
      415,
      "file_type",
      "Choose plain-text .txt hand history files.",
    );
  return (
    (Array.from(basename.slice(0, -4))
      .slice(0, 116)
      .join("")
      .trim()
      .replace(/^\.+/, "") || "hand-history") + ".txt"
  );
}
