import {
  finances,
  minor,
  type LiveSession,
  type LiveSettings,
} from "@/application/poker/live/model";
import type { ArchiveData, ArchiveRow } from "./schema";

export const csvKinds = [
  "hands",
  "cash-sessions",
  "tournament-sessions",
  "financial-transactions",
] as const;
export type CsvKind = (typeof csvKinds)[number];

export function cell(value: unknown) {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  // Leading controls, whitespace and spreadsheet expressions may bypass simple quoting.
  const text =
    typeof value !== "bigint" &&
    (/^[\s\uFEFF]*[=+\-@]/u.test(raw) || /^[\t\r\n]/.test(raw))
      ? "'" + raw
      : raw;
  return '"' + text.replaceAll('"', '""') + '"';
}
const line = (values: unknown[]) => values.map(cell).join(",") + "\r\n";

export function* handCsv(rows: ArchiveRow[]): Generator<string> {
  yield line([
    "hand_id",
    "native_id",
    "date_utc",
    "game",
    "status",
    "currency",
    "scale",
    "tournament_unit",
    "small_blind_minor_or_chips",
    "big_blind_minor_or_chips",
    "net_minor_or_chips",
    "net_kind",
  ]);
  for (const row of rows)
    yield line([
      row.id,
      row.native_hand_id,
      row.occurred_at,
      row.mode,
      row.status,
      row.currency,
      row.minor_scale,
      row.tournament_id,
      row.small,
      row.big,
      typeof row.net === "string" ? BigInt(row.net) : null,
      row.net_kind,
    ]);
}

export function* csvRows(
  kind: Exclude<CsvKind, "hands">,
  data: ArchiveData,
): Generator<string> {
  const details = new Map(
    data.live_session_details.map((row) => [
      row.session_id,
      row.settings as LiveSettings,
    ]),
  );
  if (kind === "financial-transactions") {
    yield line([
      "scope",
      "id",
      "mode",
      "transaction",
      "index",
      "currency",
      "scale",
      "amount_minor",
    ]);
    for (const row of data.sessions) {
      const settings = details.get(row.id);
      if (!settings) continue;
      const values: [string, string][] = [
        ["buy_in", settings.initial],
        ...(settings.additional ?? []).map(
          (value) => ["reentry", value] as [string, string],
        ),
        ["cash_out", settings.cashOut],
        ["expense", settings.expenses],
        ["tip", settings.tips ?? ""],
        ["reward", settings.rewards ?? ""],
        ["fee", settings.fees],
        ["payout", settings.payout],
        ["bounty", settings.bounties],
        ["refund", settings.refunds],
      ];
      for (const [i, [type, value]] of values.entries()) {
        const amount = value ? minor(value, settings.scale) : null;
        if (amount !== null)
          yield line([
            "session",
            row.id,
            row.mode,
            type,
            i,
            settings.currency,
            settings.scale,
            amount,
          ]);
      }
    }
    for (const row of data.tournament_entries) {
      for (const kind of ["buy_in", "fees", "payouts", "refunds", "bounties"])
        if (row[kind] !== null)
          yield line([
            "tournament_entry",
            row.id,
            "tournament",
            kind,
            row.entry_number,
            row.currency,
            row.minor_scale,
            row[kind],
          ]);
    }
    return;
  }
  yield line([
    "session_id",
    "label",
    "game",
    "started_utc",
    "ended_utc",
    "currency",
    "scale",
    "tournament_unit",
    "investment_minor",
    "net_minor",
  ]);
  for (const row of data.sessions) {
    if (row.mode !== (kind === "cash-sessions" ? "cash" : "tournament"))
      continue;
    const settings = details.get(row.id);
    const result =
      settings &&
      finances({ id: row.id, mode: row.mode, settings } as LiveSession);
    yield line([
      row.id,
      row.label,
      row.mode,
      row.started_at,
      row.ended_at,
      row.currency ?? settings?.currency,
      row.minor_scale ?? settings?.scale,
      row.tournament_id,
      result?.invested,
      result?.net,
    ]);
  }
}
