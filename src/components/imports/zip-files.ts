import { importLimits } from "@/application/poker/imports/model";

const tailBytes = 65_557;
const maxRatio = 200;
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++)
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});
const utf8 = new TextDecoder("utf-8", { fatal: true });
const invalid = () =>
  new Error(
    "The ZIP contains unsafe paths, unsupported entries, or invalid data.",
  );

async function inflate(
  blob: Blob,
  method: number,
  size: number,
  checksum: number,
) {
  const reader = (
    method === 0
      ? blob.stream()
      : blob.stream().pipeThrough(new DecompressionStream("deflate-raw"))
  ).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let actual = 0;
  let crc = 0xffffffff;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (actual + value.length > size) throw invalid();
      actual += value.length;
      for (const byte of value)
        crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
      parts.push(new Uint8Array(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (actual !== size || (crc ^ 0xffffffff) >>> 0 !== checksum) throw invalid();
  return parts;
}

export async function unpackHistories(zip: File, signal: AbortSignal) {
  const tailBase = Math.max(0, zip.size - tailBytes);
  const tail = new DataView(await zip.slice(tailBase).arrayBuffer());
  let end = tail.byteLength - 22;
  for (; end >= 0; end--)
    if (
      tail.getUint32(end, true) === 0x06054b50 &&
      end + 22 + tail.getUint16(end + 20, true) === tail.byteLength
    )
      break;
  if (end < 0 || tail.getUint32(end + 4, true) !== 0) throw invalid();
  const entries = tail.getUint16(end + 10, true);
  const centralSize = tail.getUint32(end + 12, true);
  const centralFrom = tail.getUint32(end + 16, true);
  if (
    entries !== tail.getUint16(end + 8, true) ||
    !entries ||
    entries > importLimits.zipEntries ||
    centralSize > 256 * 1024 ||
    centralFrom + centralSize !== tailBase + end
  )
    throw invalid();
  const central = new DataView(
    await zip.slice(centralFrom, centralFrom + centralSize).arrayBuffer(),
  );
  const seen = new Set<string>(),
    spans: [number, number][] = [];
  const files: File[] = [];
  let total = 0;
  let cursor = 0;
  for (let i = 0; i < entries; i++) {
    signal.throwIfAborted();
    if (
      cursor + 46 > centralSize ||
      central.getUint32(cursor, true) !== 0x02014b50
    )
      throw invalid();
    const flags = central.getUint16(cursor + 8, true);
    const method = central.getUint16(cursor + 10, true);
    const crc = central.getUint32(cursor + 16, true);
    const stored = central.getUint32(cursor + 20, true);
    const size = central.getUint32(cursor + 24, true);
    const nameLength = central.getUint16(cursor + 28, true);
    const extra = central.getUint16(cursor + 30, true);
    const comment = central.getUint16(cursor + 32, true);
    const mode = (central.getUint32(cursor + 38, true) >>> 16) & 0xf000;
    const local = central.getUint32(cursor + 42, true);
    const next = cursor + 46 + nameLength + extra + comment;
    if (
      next > centralSize ||
      !nameLength ||
      nameLength > 512 ||
      central.getUint16(cursor + 34, true) !== 0 ||
      (flags & ~0x080e) !== 0 ||
      (method !== 0 && method !== 8) ||
      ![0, 0x4000, 0x8000].includes(mode)
    )
      throw invalid();
    const name = utf8
      .decode(new Uint8Array(central.buffer, cursor + 46, nameLength))
      .normalize("NFC");
    cursor = next;
    const dirname = name.endsWith("/");
    const parts = (dirname ? name.slice(0, -1) : name).split("/");
    if (
      /[\\:\p{Cc}]/u.test(name) ||
      parts.some(
        (part) =>
          !part || part === "." || part === ".." || part.trim() !== part,
      ) ||
      seen.has(name.toLowerCase())
    )
      throw invalid();
    seen.add(name.toLowerCase());
    if (dirname) {
      if (size !== 0 || mode === 0x8000) throw invalid();
      continue;
    }
    if (
      mode === 0x4000 ||
      !/\.txt$/i.test(name) ||
      !size ||
      size > importLimits.fileBytes ||
      !stored ||
      size / stored > maxRatio ||
      (method === 0 && stored !== size) ||
      total + size > importLimits.expandedZipBytes ||
      files.length >= importLimits.files ||
      local + 30 > centralFrom
    )
      throw invalid();
    total += size;
    const header = new DataView(
      await zip.slice(local, local + 30).arrayBuffer(),
    );
    const localNameLength = header.getUint16(26, true);
    const from = local + 30 + localNameLength + header.getUint16(28, true);
    const to = from + stored;
    if (
      header.getUint32(0, true) !== 0x04034b50 ||
      header.getUint16(6, true) !== flags ||
      header.getUint16(8, true) !== method ||
      localNameLength !== nameLength ||
      to > centralFrom ||
      spans.some(([low, high]) => local < high && to > low)
    )
      throw invalid();
    const localName = utf8
      .decode(
        await zip.slice(local + 30, local + 30 + localNameLength).arrayBuffer(),
      )
      .normalize("NFC");
    if (localName !== name) throw invalid();
    spans.push([local, to]);
    const bytes = await inflate(zip.slice(from, to), method, size, crc);
    files.push(new File(bytes, name, { type: "text/plain" }));
  }
  if (cursor !== centralSize || !files.length) throw invalid();
  return files;
}
