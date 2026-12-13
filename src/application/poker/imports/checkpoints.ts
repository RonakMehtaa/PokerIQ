import { createHash } from "node:crypto";
import { historyAdapters, historyLimits } from "../parsing";
import { ImportError, importLimits, type FileIssue } from "./model";

/** Validate and index the exact uploaded stream before any hand becomes active. */
export async function indexOriginal(
  stream: AsyncIterable<Uint8Array>,
  expected: { size: number; sha256: string },
) {
  const hash = createHash("sha256");
  const validator = new TextDecoder("utf-8", { fatal: true });
  const lineDecoder = new TextDecoder("utf-8", { ignoreBOM: true });
  const prefix = new Uint8Array(historyLimits.lineBytes);
  const offsets: number[] = [];
  const formats = new Set<string>();
  let issue: FileIssue | undefined;
  let size = 0;
  let start = 0;
  let lineBytes = 0;
  let deferredCR = false;

  function finishLine(end: number) {
    const text = lineDecoder.decode(prefix.subarray(0, lineBytes));
    const line = start === 0 ? text.replace(/^\uFEFF/, "") : text;
    const adapter =
      end - start <= historyLimits.lineBytes
        ? historyAdapters.find((candidate) => candidate.identifies(line))
        : undefined;
    if (adapter || (!offsets.length && line.trim())) {
      if (offsets.length === importLimits.recordsPerFile)
        issue ??= "record_count_limit";
      else offsets.push(start);
      formats.add(adapter?.name ?? "Unknown");
    }
    lineBytes = 0;
    start = end;
  }

  for await (const chunk of stream) {
    if (size + chunk.length > expected.size)
      throw new ImportError(
        409,
        "file_mismatch",
        "Uploaded bytes do not match this selection.",
      );
    hash.update(chunk);
    if (!issue) {
      try {
        validator.decode(chunk, { stream: true });
      } catch {
        issue = "invalid_utf8";
      }
    }
    for (const byte of chunk) {
      if (deferredCR) {
        deferredCR = false;
        if (byte === 10) {
          finishLine(++size);
          continue;
        }
        finishLine(size);
      }
      size++;
      if (byte === 13) deferredCR = true;
      else if (byte === 10) finishLine(size);
      else {
        if (byte < 32 && byte !== 9) issue ??= "binary_input";
        if (lineBytes < prefix.length) prefix[lineBytes++] = byte;
      }
    }
  }
  if (size !== expected.size || hash.digest("hex") !== expected.sha256)
    throw new ImportError(
      409,
      "file_mismatch",
      "Uploaded bytes do not match this selection.",
    );
  if (!issue) {
    try {
      validator.decode();
    } catch {
      issue = "invalid_utf8";
    }
  }
  if (deferredCR || size > start) finishLine(size);
  if (!offsets.length) issue ??= "empty_input";
  offsets.push(size);
  return {
    offsets,
    issue,
    format:
      formats.size > 1 ? "Mixed" : (formats.values().next().value ?? "Unknown"),
  };
}

/** Choose complete records up to a bounded byte and record budget. */
export function nextWindow(offsets: number[], index: number) {
  const from = offsets[index];
  if (from === undefined || offsets[index + 1] === undefined) return null;
  let end = index + 1;
  while (
    end - index < importLimits.recordsPerStep &&
    end + 1 < offsets.length &&
    offsets[end + 1] - from <= importLimits.windowBytes
  )
    end++;
  return { from, to: offsets[end], count: end - index };
}
