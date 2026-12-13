import { importLimits } from "@/application/poker/imports/model";
import { createHash } from "node:crypto";
import { fromBuffer, type Entry, type ZipFile } from "yauzl";
import { ZipFile as ZipWriter } from "yazl";
import { ImportError, isUuid } from "@/application/poker/imports/model";
import {
  decodeRevision,
  type RevisionEvidenceRows,
} from "@/data/supabase/poker-mapping";
import { validateHand } from "@/domain/poker/validate";
import { decodeAmount } from "@/domain/poker/integer";
import { version } from "../../../../package.json";
import {
  schema,
  tableNames,
  type Table,
  type ArchiveData,
  type ArchiveRow,
} from "./schema";

export const MiB = 1024 * 1024;
export const archiveLimits = {
  compressed: 40 * MiB,
  uncompressed: 96 * MiB,
  files: 2048,
  records: 250_000,
} as const;
const legacySchema = "pokeriq-canonical-20261210010000";
const replaySchema = "pokeriq-canonical-20261210040000";
const schemaVersion = "pokeriq-canonical-20261210070000";
const diagnosticStudyTables = new Set<Table>([
  "study_collections",
  "study_diagnostic_reviews",
  "study_collection_hands",
]);
const optionalStudyTables = new Set<Table>([
  "hand_study_notes",
  "hand_study_reviews",
]);
const archiveTables = (version: string) =>
  tableNames.filter(
    (table) =>
      (version === schemaVersion || !diagnosticStudyTables.has(table)) &&
      (version !== legacySchema || !optionalStudyTables.has(table)),
  );
const checksum = /^[a-f0-9]{64}$/;
const date = /^\d{4}-\d{2}-\d{2}T/;
const decoder = new TextDecoder("utf-8", { fatal: true });

export const sha256 = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");
const dataPath = (table: Table) => `data/${table}.ndjson`;
const artifactPath = (hash: string) => `artifacts/${hash}.txt`;
const problem = (code: string, message: string, status = 400) =>
  new ImportError(status, code, message);
export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const invalid = () =>
  problem(
    "archive_record",
    "The archive contains malformed or incomplete records.",
  );
const limit = () =>
  problem(
    "archive_limit",
    "This archive exceeds the supported size, file, or record limits.",
    413,
  );

export type Preference = "dark" | "light";
type FileInfo = { path: string; bytes: number; sha256: string };
export type Manifest = {
  format: "PokerIQ Archive";
  version: 1;
  applicationVersion: string;
  exportedAt: string;
  schema: string;
  compatibility: { minArchiveVersion: 1; variant: "NLHE" };
  categories: Record<Table, number>;
  files: FileInfo[];
  artifacts: string[];
  omissions: string[];
  preferences: { theme?: Preference };
};
export type Archive = {
  manifest: Manifest;
  data: ArchiveData;
  originals: Map<string, Buffer>;
  fingerprint: string;
};

async function readBytes(stream: NodeJS.ReadableStream, bound: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > bound) throw limit();
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, size);
}

export function archiveIndexes(data: ArchiveData) {
  return Object.fromEntries(
    tableNames.map((table) => [
      table,
      new Map(data[table].map((row) => [row.id, row])),
    ]),
  ) as Record<Table, Map<string, ArchiveRow>>;
}
function group(rows: ArchiveRow[], field: string) {
  const result = new Map<unknown, ArchiveRow[]>();
  for (const row of rows) {
    const list = result.get(row[field]) ?? [];
    list.push(row);
    result.set(row[field], list);
  }
  return result;
}

function checkJson(value: unknown, depth = 0): void {
  if (depth > 24 || (typeof value === "number" && !Number.isSafeInteger(value)))
    throw invalid();
  if (Array.isArray(value)) {
    for (const child of value) checkJson(child, depth + 1);
  } else if (isObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (["owner_id", "__proto__", "constructor", "prototype"].includes(key))
        throw invalid();
      checkJson(child, depth + 1);
    }
  }
}

export function validateRecords(data: ArchiveData) {
  const indexes = archiveIndexes(data);
  let count = 0;
  for (const table of tableNames) {
    const rows = data[table];
    const fields: readonly string[] = schema[table].columns;
    const refs = schema[table].references as Record<string, Table>;
    count += rows.length;
    if (count > archiveLimits.records) throw limit();
    if (indexes[table].size !== rows.length) throw invalid();
    for (const row of rows) {
      if (
        !isObject(row) ||
        !isUuid(row.id) ||
        Object.keys(row).length !== fields.length ||
        fields.some((key) => !Object.hasOwn(row, key))
      )
        throw invalid();
      checkJson(row);
      for (const key of schema[table].money) {
        if (row[key] !== null) {
          if (typeof row[key] !== "string") throw invalid();
          decodeAmount(row[key]);
        }
      }
      for (const [key, target] of Object.entries(refs)) {
        if (
          row[key] !== null &&
          (!isUuid(row[key]) || !indexes[target].has(row[key]))
        ) {
          throw problem(
            "archive_dependency",
            "A record references a dependency missing from the archive.",
          );
        }
      }
      for (const key of [
        "created_at",
        "started_at",
        "ended_at",
        "occurred_at",
        "decided_at",
      ]) {
        const v = row[key];
        if (
          v != null &&
          (typeof v !== "string" ||
            !date.test(v) ||
            !Number.isFinite(Date.parse(v)))
        )
          throw invalid();
      }
    }
  }

  const revisions = group(data.hand_revisions, "hand_id");
  const revisionGroups = Object.fromEntries(
    (
      [
        "hand_seats",
        "hand_events",
        "observed_cards",
        "pots",
        "pot_eligibility",
        "pot_awards",
        "import_diagnostics",
      ] as const
    ).map((table) => [table, group(data[table], "revision_id")]),
  ) as Record<string, Map<unknown, ArchiveRow[]>>;
  const byRevision = (table: keyof typeof revisionGroups, id: string) =>
    revisionGroups[table].get(id) ?? [];
  for (const hand of data.hands) {
    const chain = revisions
      .get(hand.id)
      ?.sort((a, b) => Number(a.revision_no) - Number(b.revision_no));
    if (!chain?.length || !chain.some((r) => r.id === hand.active_revision_id))
      throw invalid();
    for (const [i, revision] of chain.entries()) {
      if (
        revision.revision_no !== i + 1 ||
        revision.previous_revision_id !== (chain[i - 1]?.id ?? null) ||
        (revision.origin === "import" && !isUuid(revision.source_record_id))
      )
        throw invalid();
      const decoded = decodeRevision({
        hand,
        revision,
        sourceRecord:
          indexes.source_records.get(String(revision.source_record_id)) ?? null,
        seats: byRevision("hand_seats", revision.id),
        events: byRevision("hand_events", revision.id),
        cards: byRevision("observed_cards", revision.id),
        pots: byRevision("pots", revision.id),
        eligibility: byRevision("pot_eligibility", revision.id),
        awards: byRevision("pot_awards", revision.id),
        diagnostics: byRevision("import_diagnostics", revision.id),
      } as unknown as RevisionEvidenceRows);
      if (validateHand(decoded).some((issue) => issue.severity === "error"))
        throw invalid();
    }
  }
  for (const observation of data.live_hand_observations) {
    if (
      indexes.hand_revisions.get(String(observation.revision_id))?.hand_id !==
        observation.hand_id ||
      !["selective_live_hand", "partial_live_note"].includes(
        String(observation.coverage),
      )
    )
      throw invalid();
  }
  for (const artifact of data.source_artifacts) {
    if (
      typeof artifact.content_sha256 !== "string" ||
      !checksum.test(artifact.content_sha256)
    )
      throw invalid();
  }
}

export async function createArchive(
  data: ArchiveData,
  originals: Map<string, Buffer>,
  theme?: Preference,
) {
  validateRecords(data);
  const zip = new ZipWriter();
  const files: FileInfo[] = [];
  let total = 0;
  function add(path: string, bytes: Buffer) {
    total += bytes.length;
    if (
      total > archiveLimits.uncompressed - MiB ||
      files.length >= archiveLimits.files - 1
    )
      throw limit();
    zip.addBuffer(bytes, path, {
      compressionLevel: path.startsWith("artifacts/") ? 0 : 5,
    });
    files.push({ path, bytes: bytes.length, sha256: sha256(bytes) });
  }
  const categories = Object.fromEntries(
    tableNames.map((table) => [table, data[table].length]),
  ) as Manifest["categories"];
  for (const table of tableNames) {
    add(
      dataPath(table),
      Buffer.from(
        data[table]
          .map((row) => {
            const line = JSON.stringify(row) + "\n";
            if (Buffer.byteLength(line) > 65536) throw limit();
            return line;
          })
          .join(""),
      ),
    );
  }
  for (const [hash, bytes] of originals) {
    if (
      !checksum.test(hash) ||
      !bytes.length ||
      bytes.length > importLimits.fileBytes ||
      sha256(bytes) !== hash
    )
      throw problem(
        "archive_artifact",
        "An original file failed integrity verification.",
      );
    add(artifactPath(hash), bytes);
  }
  const manifest: Manifest = {
    format: "PokerIQ Archive",
    version: 1,
    applicationVersion: version,
    exportedAt: new Date().toISOString(),
    schema: schemaVersion,
    compatibility: { minArchiveVersion: 1, variant: "NLHE" },
    categories,
    files,
    artifacts: [...originals.keys()],
    omissions: [
      "Authentication, account permissions, secrets, device drafts and derived statistics",
      ...(originals.size < data.source_artifacts.length
        ? [
            `${data.source_artifacts.length - originals.size} original artifacts omitted by selection, prior deletion, or unavailable provenance bytes`,
          ]
        : []),
    ],
    preferences: theme ? { theme } : {},
  };
  zip.addBuffer(
    Buffer.from(JSON.stringify(manifest, null, 2)),
    "manifest.json",
  );
  zip.end();
  return {
    manifest,
    bytes: await readBytes(zip.outputStream, archiveLimits.compressed),
  };
}

function openZip(bytes: Buffer): Promise<ZipFile> {
  return new Promise((resolve, reject) => {
    fromBuffer(
      bytes,
      {
        lazyEntries: true,
        autoClose: false,
        strictFileNames: true,
        validateEntrySizes: true,
      },
      (error, file) => (error ? reject(error) : resolve(file)),
    );
  });
}
function nextEntry(zip: ZipFile): Promise<Entry | null> {
  return new Promise((resolve, reject) => {
    function exit(value: Entry | null) {
      cleanup();
      resolve(value);
    }
    const end = () => exit(null);
    function error(reason: Error) {
      cleanup();
      reject(reason);
    }
    function cleanup() {
      zip.off("entry", exit);
      zip.off("end", end);
      zip.off("error", error);
    }
    zip.once("entry", exit).once("end", end).once("error", error);
    zip.readEntry();
  });
}
function openEntry(zip: ZipFile, entry: Entry): Promise<NodeJS.ReadableStream> {
  return new Promise((resolve, reject) =>
    zip.openReadStream(entry, (error, stream) =>
      error ? reject(error) : resolve(stream),
    ),
  );
}
function parseManifest(bytes: Buffer): Manifest {
  const m: unknown = JSON.parse(decoder.decode(bytes));
  if (!isObject(m) || m.format !== "PokerIQ Archive")
    throw problem("archive_type", "Select a PokerIQ backup ZIP.");
  if (
    m.version !== 1 ||
    (m.schema !== schemaVersion &&
      m.schema !== legacySchema &&
      m.schema !== replaySchema)
  )
    throw problem(
      "archive_version",
      "This archive version is incompatible with this PokerIQ installation.",
    );
  if (
    typeof m.applicationVersion !== "string" ||
    typeof m.exportedAt !== "string" ||
    !Number.isFinite(Date.parse(m.exportedAt)) ||
    !isObject(m.compatibility) ||
    m.compatibility.minArchiveVersion !== 1 ||
    m.compatibility.variant !== "NLHE" ||
    !isObject(m.categories) ||
    Object.keys(m.categories).length !== archiveTables(m.schema).length ||
    !Array.isArray(m.files) ||
    m.files.length >= archiveLimits.files ||
    !Array.isArray(m.artifacts) ||
    !Array.isArray(m.omissions) ||
    !m.omissions.every(
      (item) => typeof item === "string" && item.length < 400,
    ) ||
    !isObject(m.preferences) ||
    (m.preferences.theme !== undefined &&
      !["dark", "light"].includes(String(m.preferences.theme)))
  )
    throw invalid();
  for (const table of archiveTables(m.schema)) {
    const count = m.categories[table];
    if (!Number.isSafeInteger(count) || Number(count) < 0) throw invalid();
  }
  for (const file of m.files) {
    if (
      !isObject(file) ||
      typeof file.path !== "string" ||
      !Number.isSafeInteger(file.bytes) ||
      Number(file.bytes) < 0 ||
      typeof file.sha256 !== "string" ||
      !checksum.test(file.sha256)
    )
      throw invalid();
  }
  for (const hash of m.artifacts)
    if (typeof hash !== "string" || !checksum.test(hash)) throw invalid();
  return m as unknown as Manifest;
}

export async function readArchive(bytes: Buffer): Promise<Archive> {
  if (bytes.length > archiveLimits.compressed) throw limit();
  let zip: ZipFile | undefined;
  try {
    zip = await openZip(bytes);
    zip.on("error", () => {
      /* Explicit entry/stream promises surface file errors. */
    });
    if (zip.entryCount > archiveLimits.files) throw limit();
    const entries = new Map<string, Entry>();
    const allowed = new Set(["manifest.json", ...tableNames.map(dataPath)]);
    let expanded = 0;
    for (
      let entry = await nextEntry(zip);
      entry;
      entry = await nextEntry(zip)
    ) {
      const path = entry.fileName;
      if (
        entries.has(path) ||
        (!allowed.has(path) && !/^artifacts\/[a-f0-9]{64}\.txt$/.test(path)) ||
        ((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000 ||
        ![0, 8].includes(entry.compressionMethod) ||
        (entry.generalPurposeBitFlag & 1) !== 0
      )
        throw problem(
          "archive_path",
          "The archive contains an unexpected, encrypted, or repeated ZIP entry.",
        );
      expanded += entry.uncompressedSize;
      if (
        expanded > archiveLimits.uncompressed ||
        entry.uncompressedSize >
          Math.max(64 * 1024, entry.compressedSize * 300) ||
        ((path === "manifest.json" || path.startsWith("artifacts/")) &&
          entry.uncompressedSize > importLimits.fileBytes)
      )
        throw limit();
      entries.set(path, entry);
    }
    const index = entries.get("manifest.json");
    if (!index)
      throw problem("archive_type", "The archive manifest is missing.");
    const manifest = parseManifest(
      await readBytes(await openEntry(zip, index), MiB),
    );
    const files = new Map(manifest.files.map((file) => [file.path, file]));
    const originals = new Map<string, Buffer>();
    if (
      files.size !== manifest.files.length ||
      files.size + 1 !== entries.size ||
      files.size !==
        archiveTables(manifest.schema).length + manifest.artifacts.length ||
      new Set(manifest.artifacts).size !== manifest.artifacts.length
    )
      throw invalid();

    async function checked(path: string) {
      const entry = entries.get(path),
        file = files.get(path);
      if (!entry || !file || entry.uncompressedSize !== file.bytes)
        throw problem(
          "archive_checksum",
          "An archive file is missing or its size does not match.",
        );
      const content = await readBytes(await openEntry(zip!, entry), file.bytes);
      if (sha256(content) !== file.sha256)
        throw problem(
          "archive_checksum",
          "An archive file failed its checksum.",
        );
      return content;
    }

    const data = {} as ArchiveData;
    let count = 0;
    for (const table of tableNames) {
      if (!archiveTables(manifest.schema).includes(table)) {
        if (entries.has(dataPath(table))) throw invalid();
        data[table] = [];
        manifest.categories[table] = 0;
        continue;
      }
      const text = decoder.decode(await checked(dataPath(table)));
      const rows: ArchiveRow[] = [];
      // Walk NDJSON lines without splitting the entire file into a second array.
      for (let cursor = 0; cursor < text.length;) {
        const end = text.indexOf("\n", cursor);
        if (end < 0 || end - cursor > 65536) throw invalid();
        rows.push(JSON.parse(text.slice(cursor, end)));
        cursor = end + 1;
        if (++count > archiveLimits.records) throw limit();
      }
      if (rows.length !== manifest.categories[table]) throw invalid();
      data[table] = rows;
    }
    validateRecords(data);
    const knownArtifacts = new Set(
      data.source_artifacts.map((a) => a.content_sha256),
    );
    for (const hash of manifest.artifacts) {
      const content = await checked(artifactPath(hash));
      if (
        !knownArtifacts.has(hash) ||
        !content.length ||
        sha256(content) !== hash
      )
        throw problem(
          "archive_checksum",
          "An original import artifact failed its checksum.",
        );
      originals.set(hash, content);
    }
    return { data, manifest, originals, fingerprint: sha256(bytes) };
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw problem(
      "archive_corrupt",
      "The backup ZIP is damaged or contains invalid records.",
    );
  } finally {
    zip?.close();
  }
}
