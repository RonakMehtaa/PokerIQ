import { ZipFile } from "yazl";
import { expect, test } from "vitest";
import { cell } from "./csv";
import { archiveLimits, createArchive, readArchive, sha256 } from "./format";
import { schema, tableNames, type ArchiveData } from "./schema";

const empty = () =>
  Object.fromEntries(
    tableNames.map((key) => [key, []]),
  ) as unknown as ArchiveData;
const owner = "a1100000-0000-4000-8000-000000000001";

async function zip(entries: Record<string, Buffer>) {
  const writer = new ZipFile();
  for (const [name, body] of Object.entries(entries))
    writer.addBuffer(body, name);
  writer.end();
  const buffers: Buffer[] = [];
  for await (const chunk of writer.outputStream)
    buffers.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(buffers);
}

test("an empty archive is a complete portable snapshot", async () => {
  const { bytes, manifest } = await createArchive(empty(), new Map(), "light");
  const decoded = await readArchive(bytes);
  expect(decoded.manifest).toEqual(manifest);
  expect(decoded.manifest.preferences.theme).toBe("light");
  expect(decoded.data).toEqual(empty());
});

test("corruption, incompatible versions, unexpected paths, and oversized bundles are rejected", async () => {
  await expect(
    readArchive(Buffer.from("not an archive")),
  ).rejects.toMatchObject({ code: "archive_corrupt" });
  const version = await zip({
    "manifest.json": Buffer.from('{"format":"PokerIQ Archive","version":999}'),
  });
  await expect(readArchive(version)).rejects.toMatchObject({
    code: "archive_version",
  });
  const unsafe = await zip({ "abcdef.txt": Buffer.from("x") });
  // Replace the equal-length names in both ZIP headers to bypass writer-side checks.
  for (
    let i = unsafe.indexOf("abcdef.txt");
    i >= 0;
    i = unsafe.indexOf("abcdef.txt", i + 10)
  )
    unsafe.write("../bad.txt", i);
  await expect(readArchive(unsafe)).rejects.toMatchObject({ status: 400 });
  await expect(
    readArchive(Buffer.alloc(archiveLimits.compressed + 1)),
  ).rejects.toMatchObject({ code: "archive_limit" });
});

test("size and compression-ratio guards run before inflated entries are decoded", async () => {
  const bomb = await zip({
    "data/hands.ndjson": Buffer.alloc(4 * 1024 * 1024, 65),
  });
  await expect(readArchive(bomb)).rejects.toMatchObject({
    code: "archive_limit",
  });
});

test("checksummed NDJSON entries reject a corrupt declared digest", async () => {
  const { manifest } = await createArchive(empty(), new Map());
  manifest.files[0].sha256 = "9".repeat(64);
  const entries = Object.fromEntries(
    manifest.files.map((file) => [file.path, Buffer.alloc(0)]),
  );
  const bytes = await zip({
    ...entries,
    "manifest.json": Buffer.from(JSON.stringify(manifest)),
  });
  await expect(readArchive(bytes)).rejects.toMatchObject({
    code: "archive_checksum",
  });
});

test("duplicate ZIP paths are rejected before normalization", async () => {
  const writer = new ZipFile();
  writer.addBuffer(Buffer.alloc(0), "manifest.json");
  writer.addBuffer(Buffer.alloc(0), "manifest.json");
  writer.end();
  const buffers: Buffer[] = [];
  for await (const chunk of writer.outputStream)
    buffers.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  await expect(readArchive(Buffer.concat(buffers))).rejects.toMatchObject({
    code: "archive_path",
  });
});

test("records containing tenant fields or missing dependencies cannot become archives", async () => {
  const data = empty();
  data.player_identities.push({
    id: owner,
    namespace: "synthetic",
    source_key: "alias",
    alias: null,
    owner_id: owner,
  });
  await expect(createArchive(data, new Map())).rejects.toMatchObject({
    code: "archive_record",
  });
  data.player_identities.length = 0;
  data.hero_mappings.push({
    id: owner,
    namespace: "synthetic",
    player_id: owner,
  });
  await expect(createArchive(data, new Map())).rejects.toMatchObject({
    code: "archive_dependency",
  });
});

test("currency and chip amounts must be exact strings", async () => {
  const data = empty();
  const fields = Object.fromEntries(
    schema.tournament_entries.columns.map((col) => [col, null]),
  );
  data.tournament_entries.push({ ...fields, id: owner, payouts: 400 });
  await expect(createArchive(data, new Map())).rejects.toMatchObject({
    code: "archive_record",
  });
});

test("CSV escapes formulas, control characters, delimiters, and quotes", () => {
  for (const text of [
    "=SUM(A1:A2)",
    " +1",
    "@command",
    " -5",
    "\ttext",
    "\r\ntext",
  ])
    expect(cell(text)).toBe("\"'" + text + '"');
  expect(cell('Notes, "review"')).toBe('"Notes, ""review"""');
  expect(cell(null)).toBe("");
  expect(cell(9007199254740993n)).toBe('"9007199254740993"');
});

test("authorized originals are stored verbatim without triggering the ZIP ratio limit", async () => {
  const data = empty();
  const content = Buffer.alloc(131072, 65);
  const hash = sha256(content);
  data.source_artifacts.push({
    id: owner,
    import_batch_id: null,
    content_sha256: hash,
    file_name: "synthetic.txt",
    declared_format: null,
    provenance_attestation: null,
    created_at: "2026-01-14T20:00:00Z",
  });
  const { bytes } = await createArchive(data, new Map([[hash, content]]));
  expect((await readArchive(bytes)).originals.get(hash)).toEqual(content);
});
