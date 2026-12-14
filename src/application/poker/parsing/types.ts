import type {
  Hand,
  PlayerIdentity,
  SourceLocation,
  ValidationIssue,
} from "@/domain/poker/hand";
import type { Ledger } from "@/domain/poker/ledger";
import type { Settlement } from "@/domain/poker/replay-validation";

export type SourceLine = { text: string; byteFrom: number; byteTo: number };
export type SourceRecord = {
  location: SourceLocation;
  raw: Uint8Array;
  lines: readonly SourceLine[];
  localOffset?: string;
};
export type HandMetadata = {
  table: string | null;
  sourceTimestamp: string | null;
  sourceOffsetAssertion: string | null;
  tournamentId: string | null;
  stakes: {
    smallBlind: bigint | null;
    bigBlind: bigint | null;
    ante: bigint | null;
  };
};
export type ParsedRecord = {
  source: SourceRecord;
  parser: { name: string; version: string } | null;
  status: "valid" | "partial" | "unsupported" | "invalid";
  hand: Hand | null;
  metadata: HandMetadata | null;
  players: readonly PlayerIdentity[];
  settlement: Settlement | null;
  ledger: Ledger | null;
  diagnostics: readonly ValidationIssue[];
};
export type AdapterResult = Omit<ParsedRecord, "source" | "parser">;
export interface HandHistoryAdapter {
  readonly name: string;
  readonly version: string;
  identifies(line: string): boolean;
  parse(record: SourceRecord): AdapterResult;
}

export function rejected(
  status: "invalid" | "unsupported",
  code: string,
  message: string,
): AdapterResult {
  return {
    status,
    hand: null,
    metadata: null,
    players: [],
    settlement: null,
    ledger: null,
    diagnostics: [
      {
        code,
        message,
        path: "source",
        severity: status === "invalid" ? "error" : "warning",
      },
    ],
  };
}
