import { isUuid } from "@/application/poker/imports/model";
import type { ScopeParams } from "@/application/poker/analytics/scope";
import type { Node, Sample } from "./model";

export const scopeMap: Record<string, string> = {
  mode: "mode",
  unit: "unit",
  currency: "currency",
  source: "source",
  session: "session_id",
  player: "hero_id",
  batch: "batch",
  capacity: "table_size",
  tableSize: "dealt",
  position: "position",
  pot: "pot",
  depth: "depth",
  flopCohort: "cohort",
  relative: "relative",
  flopPosition: "relative",
  flopPlayers: "flop_players",
  starting: "starting",
  small: "small_blind",
  big: "blind_size",
};

export function scopeNodes(params: ScopeParams): Node[] {
  const nodes: Node[] = [];
  const seen = new Set<string>();
  for (const [key, field] of Object.entries(scopeMap)) {
    const value = params[key as keyof ScopeParams];
    if (value && !seen.has(field) && (key !== "player" || isUuid(value))) {
      nodes.push(
        value === "unknown"
          ? { field, op: "unknown", values: [] }
          : { field, op: "eq", values: [value] },
      );
      seen.add(field);
    }
  }
  if (params.sessions)
    nodes.push({
      field: "session_id",
      op: "in",
      values: params.sessions.split(","),
    });
  if (params.sessionScope === "latest")
    nodes.push({ field: "latest_session", op: "eq", values: ["yes"] });
  const undated = { field: "occurred_at", op: "unknown", values: [] } as const;
  if (params.undated === "true") nodes.push({ ...undated, values: [] });
  else if (params.from || params.to) {
    const range: Node = {
      field: "scope_day",
      op: "range",
      values: [params.from ?? "0001-01-01", params.to ?? "9999-12-31"],
    };
    nodes.push(
      params.undated === "include"
        ? { join: "or", nodes: [range, { ...undated, values: [] }] }
        : range,
    );
  }
  return nodes;
}

export function filterGroup(nodes: Node[]): Sample["filter"] {
  return {
    join: "and",
    nodes:
      nodes.length <= 12
        ? nodes
        : [
            { join: "and", nodes: nodes.slice(0, 10) },
            { join: "and", nodes: nodes.slice(10) },
          ],
  };
}

export function scopedSample(params: ScopeParams, extra: Node[] = []): Sample {
  return {
    version: 1,
    population:
      params.sample === "descriptive" ? "descriptive" : "representative",
    filter: filterGroup([...scopeNodes(params), ...extra]),
  };
}
