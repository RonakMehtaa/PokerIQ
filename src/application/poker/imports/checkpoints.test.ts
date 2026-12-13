import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { indexOriginal, nextWindow } from "./checkpoints";
import { parseHistory } from "../parsing";

async function* oneByteAtATime(bytes: Uint8Array) {
  for (const byte of bytes) yield Uint8Array.of(byte);
}

test("indexes UTF-8, CRLF, mixed endings and final partial records by original byte offset", async () => {
  const bytes = Buffer.from(
    "\ufeff\r\nPokerIQ/1\tun-é\tNLHE\tcash\tCAD\t2\r\nTABLE\tCafé\rPokerIQ/1\tdeux\tNLHE\tcash\tCAD\t2\npartial",
  );
  const manifest = {
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  const indexed = await indexOriginal(oneByteAtATime(bytes), manifest);
  expect(indexed.issue).toBeUndefined();
  const original = parseHistory(bytes);
  expect(indexed.offsets).toEqual([
    ...original.records.map((record) => record.source.location.byteFrom),
    bytes.length,
  ]);
  const window = nextWindow(indexed.offsets, 1)!;
  const parsed = parseHistory(
    bytes.subarray(window.from, window.to),
    undefined,
    window.from,
  );
  expect(parsed.records[0].source.location).toEqual(
    original.records[1].source.location,
  );
});

test("rejects a mismatched manifest and invalid UTF-8 even across chunk boundaries", async () => {
  const bytes = Uint8Array.of(0xc0, 0xaf);
  const manifest = {
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  expect((await indexOriginal(oneByteAtATime(bytes), manifest)).issue).toBe(
    "invalid_utf8",
  );
  await expect(
    indexOriginal(oneByteAtATime(bytes), {
      ...manifest,
      sha256: "0".repeat(64),
    }),
  ).rejects.toMatchObject({ status: 409 });
});
