import { decimal } from "@/application/poker/statistics/format";
import {
  defaultConfig,
  metrics,
  path,
  validateConfig,
  type Config,
  type Metric,
} from "./model";

export type Drill = {
  sample?: "a" | "b";
  first?: string;
  second?: string;
  metric?: Metric;
  bucket?: "numerator" | "denominator" | "negative" | "excluded" | "pending";
  unit?: string;
};
export type Tally = {
  metric: Metric;
  unit: string;
  hands: number;
  qualified: number;
  n: string | null;
  d: string | null;
  opportunities: string | null;
  pending: number;
  failed: number;
  selective: number;
};
export type GroupResult = {
  sample: "a" | "b";
  g1: string;
  g2: string;
  hands: number;
  metrics: Tally[];
};
export type ResultRow = {
  hand_id: string;
  revision_id: string;
  idx: number;
  anchor: number | null;
  reason: string | null;
  reviewed: boolean;
  native_hand_id: string | null;
  session_name: string | null;
  occurred_at: string | null;
  facts: Record<string, string | number | string[] | null>;
};
export type Report = {
  generated_at: string;
  count_a: number;
  count_b: number;
  overlap: number;
  contexts?:
    | { sample: "a" | "b"; dim: string; label: string | null; count: number }[]
    | null;
  selective_a: number;
  selective_b: number;
  pending_a: number;
  pending_b: number;
  total: number;
  reviewed: number;
  summaries: Partial<Record<"a" | "b", Tally[]>>;
  groups: GroupResult[];
  groups_over_limit: boolean;
  rows: ResultRow[];
};
export type Saved = {
  id: string;
  name: string;
  definition_version: number;
  definition: unknown;
  created_at: string;
};

export function encode(config: Config) {
  const data = new TextEncoder().encode(JSON.stringify(config));
  if (data.length > 5200)
    throw new Error("Shorten this configuration to continue.");
  return btoa(Array.from(data, (b) => String.fromCharCode(b)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function decode(value: unknown): Config {
  if (value === undefined) return defaultConfig;
  if (
    typeof value !== "string" ||
    value.length > 7000 ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  )
    throw new Error("The report link is invalid.");
  return validateConfig(
    JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(
          atob(value.replaceAll("-", "+").replaceAll("_", "/")),
          (c) => c.charCodeAt(0),
        ),
      ),
    ),
  );
}
export function readDrill(
  query: Record<string, unknown>,
  config: Config,
): Drill {
  const result: Drill = {};
  if (query.side === "b" && config.compare) result.sample = "b";
  if (
    typeof query.first === "string" &&
    query.first.length <= 150 &&
    config.groups.length
  )
    result.first = query.first;
  if (
    typeof query.second === "string" &&
    query.second.length <= 150 &&
    config.groups.length === 2
  )
    result.second = query.second;
  if (
    config.metrics.includes(query.metric as Metric) &&
    ["numerator", "denominator", "negative", "excluded", "pending"].includes(
      String(query.bucket),
    )
  ) {
    result.metric = query.metric as Metric;
    result.bucket = query.bucket as Drill["bucket"];
    if (
      typeof query.unit === "string" &&
      /^(rate|hands|bb100|[A-Z]{3}:[0-6]|chips:[a-f0-9-]{36})$/.test(query.unit)
    )
      result.unit = query.unit;
  }
  return result;
}
export function parameters(config: Config, drill: Drill = {}, page = 0) {
  const params = new URLSearchParams({ a: encode(config) });
  const mapping = {
    sample: "side",
    first: "first",
    second: "second",
    metric: "metric",
    bucket: "bucket",
    unit: "unit",
  } as const;
  for (const key of Object.keys(mapping) as (keyof Drill)[])
    if (drill[key]) params.set(mapping[key], drill[key]!);
  if (page) params.set("page", String(page));
  return params;
}
export function analysisUrl(config: Config, drill: Drill = {}, page = 0) {
  return path + "?" + parameters(config, drill, page);
}
export function replayAnalysisUrl(
  config: Config,
  drill: Drill,
  row: ResultRow,
  page = 0,
) {
  const params = parameters(config, drill);
  params.set("queue", "analysis");
  params.set("select", "1");
  params.set("target", row.hand_id);
  params.set("index", String(row.idx));
  if (page) params.set("back", String(page));
  return "/hand-replayer?" + params;
}
export function fraction(value: string) {
  const [whole, part = ""] = value.split(".");
  return {
    numerator: BigInt(whole + part),
    denominator: 10n ** BigInt(part.length),
  };
}
export function tallyValue(row: Tally) {
  if (row.n === null || !row.qualified) return null;
  const f = fraction(row.n);
  const m = metrics[row.metric];
  if (m.aggregation === "ratio" || m.aggregation === "bb100") {
    if (!row.d || Number(row.d) === 0) return null;
    f.denominator *= BigInt(row.d);
  }
  if (m.unit === "rate" || (m.unit === "bb100" && row.unit !== "bb"))
    f.numerator *= 100n;
  return f;
}
export function groupLabel(value: string) {
  return value === "\u001e"
    ? "Unknown"
    : value === "Unknown"
      ? "Unknown (recorded)"
      : value;
}
export function unitLabel(unit: string) {
  return unit.startsWith("chips:")
    ? "chips · " + unit.slice(6, 14)
    : unit.split(":")[0];
}
export function formatTally(row: Tally) {
  const f = tallyValue(row);
  if (!f || !row.unit) return "Unavailable";
  if (row.unit === "rate") return decimal(f) + "%";
  if (row.unit === "bb") return decimal(f) + " BB";
  if (row.unit === "bb100" || row.unit.startsWith("bb100:"))
    return decimal(f) + " bb/100";
  if (row.unit === "hands") return decimal(f, 0);
  const scale = row.unit.startsWith("chips:")
    ? 0
    : Number(row.unit.split(":")[1]);
  return decimal(f, scale, 1n, scale) + " " + unitLabel(row.unit);
}
export function comparisonDifference(a: Tally, b: Tally) {
  if (a.unit !== b.unit || a.metric !== b.metric) return "Unavailable";
  const aValue = tallyValue(a),
    bValue = tallyValue(b);
  if (!aValue || !bValue) return "Unavailable";
  const result = {
    numerator:
      aValue.numerator * bValue.denominator -
      bValue.numerator * aValue.denominator,
    denominator: aValue.denominator * bValue.denominator,
  };
  const unit = a.unit;
  if (unit === "rate") return decimal(result) + " pp";
  if (unit === "bb") return decimal(result) + " BB";
  if (unit === "bb100" || unit.startsWith("bb100:"))
    return decimal(result) + " bb/100";
  if (unit === "hands") return decimal(result, 0);
  const scale = unit.startsWith("chips:") ? 0 : Number(unit.split(":")[1]);
  return decimal(result, scale, 1n, scale) + " " + unitLabel(unit);
}
export function rowValue(row: ResultRow, key: string) {
  const value = row.facts[key];
  if (value == null || (Array.isArray(value) && !value.length)) return "—";
  if (["starting_stack", "net", "adjusted", "final_pot"].includes(key)) {
    const unit = String(row.facts.unit),
      scale = unit.startsWith("chips:") ? 0 : Number(unit.split(":")[1]);
    return (
      decimal(fraction(String(value)), scale, 1n, scale) + " " + unitLabel(unit)
    );
  }
  if (key === "occurred_at")
    return String(value).slice(0, 16).replace("T", " ");
  if (key === "effective") return decimal(fraction(String(value)), 1);
  if (Array.isArray(value)) return value.join(", ");
  return String(value).replaceAll("_", " ");
}
