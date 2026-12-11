import {
  defaultConfig,
  validateSample,
  conditions,
  type Config,
  type Sample,
  type Metric,
  type Dimension,
} from "@/application/poker/analysis/model";
import { analysisUrl } from "@/application/poker/analysis/report";
import { isUuid } from "@/application/poker/imports/model";
import {
  rateGroups,
  rateKeys,
  type Rate,
} from "@/domain/poker/diagnostics/definitions";
import {
  thresholds,
  type Evidence,
  type Thresholds,
} from "@/domain/poker/diagnostics/engine";

export const diagnosticsPath = "/leak-analysis";
export const categories = {
  preflop: "Preflop",
  postflop: "Postflop",
  showdown: "Showdown",
  financial: "Financial results",
  variance: "All-in variance",
  quality: "Data quality",
} as const;
export type Category = keyof typeof categories;
export type Side = "a" | "b";
export const breakdowns = [
  "month",
  "position",
  "stakes",
  "starting",
  "depth",
  "pot",
  "texture",
  "table_size",
  "cohort",
] as const;
export type DiagnosticConfig = {
  version: 1;
  category: Category;
  a: Sample;
  b?: Sample;
  manual?: { metric: Rate; bp: number };
  opportunities: number;
  sessions: number;
  coverageBp: number;
  materialBp: number;
  breakdown: (typeof breakdowns)[number];
};
export type Snapshot = {
  generated_at: string;
  overlap: number;
  samples: Partial<
    Record<
      Side,
      {
        hands: number;
        selective: number;
        sessions: number;
        revision_fingerprint: string;
        core_ready: number;
        advanced_ready: number;
      }
    >
  >;
  rates: {
    sample: Side;
    key: Rate;
    value: Evidence & {
      trend: {
        month: string;
        n: number | null;
        d: number | null;
        hands: number;
        recorded: number;
      }[];
    };
  }[];
  contexts: { sample: Side; dim: string; labels: Record<string, number> }[];
  financial: Financial[];
  quality: Partial<Record<Side, Record<string, number>>>;
  library_quality: Record<string, number> | null;
};
export type Financial = {
  sample: Side;
  unit: string;
  hands: number;
  reconciled: number;
  actual: string | null;
  adjusted: string | null;
  showdown: string | null;
  nonshowdown: string | null;
  adjustment: string | null;
  eligible: number;
  covered: number;
  excluded: number;
  pending: number;
  exact: number;
  simulated: number;
};
export type StudyReview = {
  id: string;
  metric: Metric;
  definition_version: string;
  configuration: unknown;
  basis_fingerprint: string | null;
  status: "open" | "reviewed" | "dismissed";
  notes: string;
  collection_id: string | null;
  updated_at: string;
};
export type Collection = {
  id: string;
  name: string;
  category: string;
  notes: string;
};
export type Attachment = {
  id: string;
  collection_id: string;
  hand_id: string;
  native?: string | null;
};
export type Study = {
  reviews: StudyReview[];
  collections: Collection[];
  attachments: Attachment[];
};

export const sampleWindow = (
  from: string,
  through: string,
  population: Sample["population"] = "representative",
): Sample => ({
  version: 1,
  population,
  filter: {
    join: "and",
    nodes: [{ field: "occurred_at", op: "range", values: [from, through] }],
  },
});
const date = (stamp: number) => new Date(stamp).toISOString().slice(0, 10);
export function defaultDiagnostic(now = new Date()): DiagnosticConfig {
  const day = 86400000,
    today = Date.parse(now.toISOString().slice(0, 10));
  return {
    version: 1,
    category: "preflop",
    a: sampleWindow(date(today - 29 * day), date(today)),
    b: sampleWindow(date(today - 59 * day), date(today - 30 * day)),
    opportunities: thresholds.opportunities,
    sessions: thresholds.sessions,
    coverageBp: 8500,
    materialBp: 500,
    breakdown: "month",
  };
}
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const bounded = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max;
export function validateDiagnostic(value: unknown): DiagnosticConfig {
  if (
    !object(value) ||
    value.version !== 1 ||
    typeof value.category !== "string" ||
    !Object.hasOwn(categories, value.category) ||
    !bounded(value.opportunities, 40, 10000) ||
    !bounded(value.sessions, 8, 100) ||
    !bounded(value.coverageBp, 6000, 10000) ||
    !bounded(value.materialBp, 100, 5000) ||
    !(breakdowns as readonly unknown[]).includes(value.breakdown)
  )
    throw new Error(
      "Select a valid diagnostics category, grouping and support threshold.",
    );
  const category = value.category as Category;
  const a = validateSample(value.a),
    b = value.b === undefined ? undefined : validateSample(value.b);
  let manual: DiagnosticConfig["manual"];
  if (value.manual !== undefined) {
    if (
      !object(value.manual) ||
      !rateKeys.includes(value.manual.metric as Rate) ||
      !bounded(value.manual.bp, 0, 10000) ||
      !(category in rateGroups) ||
      !(
        rateGroups[category as keyof typeof rateGroups] as readonly unknown[]
      ).includes(value.manual.metric) ||
      b
    )
      throw new Error(
        "A descriptive reference needs one metric and a percentage from 0 to 100.",
      );
    manual = { metric: value.manual.metric as Rate, bp: value.manual.bp };
  }
  if (!b && !manual)
    throw new Error("Choose a historical or descriptive reference.");
  const config: DiagnosticConfig = {
    version: 1,
    category,
    a,
    ...(b ? { b } : {}),
    ...(manual ? { manual } : {}),
    opportunities: value.opportunities,
    sessions: value.sessions,
    coverageBp: value.coverageBp,
    materialBp: value.materialBp,
    breakdown: value.breakdown as DiagnosticConfig["breakdown"],
  };
  if (new TextEncoder().encode(JSON.stringify(config)).length > 4100)
    throw new Error("Shorten the diagnostic filters.");
  return config;
}
export function encodeDiagnostic(config: DiagnosticConfig) {
  return btoa(
    Array.from(new TextEncoder().encode(JSON.stringify(config)), (b) =>
      String.fromCharCode(b),
    ).join(""),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function decodeDiagnostic(encoded: unknown) {
  if (
    typeof encoded !== "string" ||
    encoded.length > 5500 ||
    !/^[A-Za-z0-9_-]+$/.test(encoded)
  )
    throw new Error("The diagnostic link is invalid.");
  return validateDiagnostic(
    JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(
          atob(encoded.replaceAll("-", "+").replaceAll("_", "/")),
          (x) => x.charCodeAt(0),
        ),
      ),
    ),
  );
}
export const diagnosticUrl = (
  config: DiagnosticConfig,
  metric?: Metric,
  id?: string,
) =>
  diagnosticsPath +
  (metric ? "/" + metric : "") +
  "?" +
  new URLSearchParams({
    d: encodeDiagnostic(config),
    ...(id ? { review: id } : {}),
  });
export const family = (config: DiagnosticConfig): Rate[] =>
  config.category in rateGroups
    ? [...rateGroups[config.category as keyof typeof rateGroups]]
    : [];
export const minimumFor = (config: DiagnosticConfig): Thresholds => ({
  opportunities: config.opportunities,
  sessions: config.sessions,
  coverage: config.coverageBp / 10000,
  material: config.materialBp / 10000,
});
export const conditioned = (sample: Sample) =>
  conditions(sample.filter).some(
    (n) =>
      n.field.startsWith("e:") ||
      [
        "net",
        "result",
        "showdown",
        "adjustment",
        "adjustment_status",
        "all_in_eligible",
        "reconciliation",
        "street_action",
        "checked_through_flop",
        "walk",
        "pot",
        "street",
        "cohort",
      ].includes(n.field),
  ) || JSON.stringify(sample.filter).includes('"sequence"');

export function relatedReport(
  config: DiagnosticConfig,
  metric: Metric,
  group: Dimension = config.breakdown,
): Config {
  return {
    ...defaultConfig,
    kind: "report",
    name: "Historical diagnostic · " + metric,
    groups: [group],
    metrics: [metric],
    cashOnly: true,
    sample: config.a,
    ...(config.b ? { compare: config.b } : {}),
  };
}
export function singleSampleReport(
  config: DiagnosticConfig,
  metric: Metric,
  side: Side,
  group?: Dimension,
): Config {
  const { compare, ...report } = relatedReport(config, metric, group);
  return {
    ...report,
    sample: side === "b" && compare ? compare : report.sample,
  };
}
export function reportWithCondition(
  config: DiagnosticConfig,
  field: string,
  op: "eq" | "unknown",
  values: string[],
) {
  const { compare: unused, ...report } = relatedReport(config, "hands");
  void unused;
  return analysisUrl({
    ...report,
    groups: [],
    sample: {
      ...report.sample,
      filter: {
        join: "and",
        nodes: [report.sample.filter, { field, op, values }],
      },
    },
  });
}
export function simpleFinanceScope(sample: Sample) {
  const clauses =
    sample.filter.join === "and" && !sample.filter.not
      ? sample.filter.nodes
      : [];
  const values: Record<string, string> = {
    mode: "cash",
    zone: "UTC",
    status: "complete",
  };
  const date = clauses.find(
    (n) => "field" in n && n.field === "occurred_at" && n.op === "range",
  );
  if (date && "values" in date) {
    values.start = date.values[0];
    values.end = new Date(Date.parse(date.values[1]) + 86400000)
      .toISOString()
      .slice(0, 10);
  }
  for (const n of clauses)
    if ("field" in n && n.op === "eq") {
      if (n.field === "session_id" && isUuid(n.values[0]))
        values.session = n.values[0];
      if (n.field === "currency") values.currency = n.values[0];
      if (n.field === "venue") values.venue = n.values[0];
      if (n.field === "source" && ["live", "import"].includes(n.values[0]))
        values.source = n.values[0];
    }
  return values.start || values.session ? values : null;
}
