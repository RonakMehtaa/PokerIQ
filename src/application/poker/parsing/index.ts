import { interchangeAdapter } from "./interchange";
import { pokerCraftAdapter } from "./pokercraft";
import {
  rejected,
  type HandHistoryAdapter,
  type ParsedRecord,
  type SourceLine,
} from "./types";
import type { ValidationIssue } from "@/domain/poker/hand";

export type { HandHistoryAdapter, ParsedRecord, SourceRecord } from "./types";

export const historyLimits = {
  inputBytes: 1_048_576,
  recordBytes: 65_536,
  records: 2_000,
  linesPerRecord: 1_024,
  lineBytes: 8_192,
} as const;
export const historyAdapters = [interchangeAdapter, pokerCraftAdapter];
const encoder = new TextEncoder();

function inputIssue(code: string, message: string): ValidationIssue {
  return { code, message, path: "input", severity: "error" };
}

export function parseHistory(
  input: Uint8Array,
  registry: readonly HandHistoryAdapter[] = historyAdapters,
  baseOffset = 0,
  localOffset?: string,
): { records: ParsedRecord[]; diagnostics: ValidationIssue[] } {
  const records: ParsedRecord[] = [];
  const diagnostics: ValidationIssue[] = [];
  if (input.byteLength > historyLimits.inputBytes)
    return {
      records,
      diagnostics: [inputIssue("input_limit", "Input is larger than 1 MiB.")],
    };
  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      input,
    );
  } catch {
    return {
      records,
      diagnostics: [
        inputIssue("invalid_utf8", "Expected a UTF-8 hand history."),
      ],
    };
  }
  let offset = baseOffset;
  let start: number | null = null;
  let lines: SourceLine[] = [];
  let adapter: HandHistoryAdapter | undefined;
  let oversized = false;

  function flush(end: number) {
    if (start === null) return;
    const source = {
      location: {
        sourceRecordId: `record:${start}:${end}`,
        byteFrom: start,
        byteTo: end,
      },
      raw: input.slice(start - baseOffset, end - baseOffset),
      lines,
      localOffset,
    };
    let result;
    if (oversized || end - start > historyLimits.recordBytes)
      result = rejected(
        "invalid",
        "record_limit",
        "Record exceeds the supported byte or line limit.",
      );
    else {
      try {
        result = adapter
          ? adapter.parse(source)
          : rejected(
              "unsupported",
              "unsupported_format",
              "No registered parser recognizes this record.",
            );
      } catch {
        result = rejected(
          "invalid",
          "record_parse_error",
          "The adapter could not parse this record.",
        );
      }
    }
    records.push({
      source,
      parser: adapter ? { name: adapter.name, version: adapter.version } : null,
      ...result,
    });
  }

  for (const match of decoded.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)) {
    const raw = match[0];
    if (!raw) break;
    const content = raw.replace(/(?:\r\n|\r|\n)$/, "");
    const text = offset === 0 ? content.replace(/^\uFEFF/, "") : content;
    const end = offset + encoder.encode(raw).byteLength;
    const detected =
      end - offset <= historyLimits.lineBytes
        ? registry.find((entry) => entry.identifies(text))
        : undefined;
    if (detected || (start === null && text.trim())) {
      flush(offset);
      if (records.length >= historyLimits.records) {
        diagnostics.push(
          inputIssue(
            "record_count_limit",
            "Remaining records exceed the supported batch count.",
          ),
        );
        return { records, diagnostics };
      }
      start = offset;
      lines = [];
      oversized = false;
      adapter = detected;
    }
    if (start !== null) {
      oversized ||=
        end - offset > historyLimits.lineBytes ||
        end - start > historyLimits.recordBytes ||
        lines.length >= historyLimits.linesPerRecord;
      if (!oversized) lines.push({ text, byteFrom: offset, byteTo: end });
    }
    offset = end;
  }
  flush(offset);
  if (!records.length)
    diagnostics.push(
      inputIssue("empty_input", "Input contains no hand history records."),
    );
  return { records, diagnostics };
}

export function serializeHistoryValue(value: unknown): string {
  return JSON.stringify(value, (_key, field: unknown) =>
    typeof field === "bigint"
      ? field.toString()
      : field instanceof Map
        ? [...field.entries()]
        : field instanceof Uint8Array
          ? [...field]
          : field,
  );
}
