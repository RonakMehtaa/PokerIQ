import { groupLabel } from "@/application/poker/analysis/report";
import { reportedLabels } from "@/application/poker/analysis/templates";
import type {
  Dimension,
  Metric,
  Sample,
} from "@/application/poker/analysis/model";
import type { ScopeParams } from "@/application/poker/analytics/scope";

export const assessmentVersion = "game-assessment-1";
export type Side = "a" | "b";
export type Claim =
  | "descriptive"
  | "financial"
  | "recurring"
  | "supported_difference"
  | "potential_weakness"
  | "mathematical"
  | "insufficient"
  | "pending"
  | "unavailable";

export type Support = { hand: string; revision: string; sequence?: number };
export type Scope = {
  params: ScopeParams;
  current: Sample;
  baseline?: Sample;
  baselineParams?: ScopeParams;
};
export type Readiness = {
  selected: number;
  selective: number;
  core_ready: number;
  advanced_ready: number;
  pending: number;
  failed: number;
  completed_sessions: number;
};
export type Rate = {
  side: Side;
  dimension: "overall" | "position" | "opener" | "pot";
  context: string | null;
  metric: Metric;
  selected: number;
  n: string | null;
  d: string | null;
  recurring: number;
  pending: number;
  success: string | null;
  other: string | null;
};
export type Finance = {
  side: Side;
  unit: string;
  dimension: "overall" | "position" | "pot" | "preflop_action" | "showdown";
  context: string | null;
  covered: number;
  net: string;
  net_bb: string | null;
  bb_hands: number;
  losses: number;
  gross_losses: string | null;
  largest_loss: string | null;
  adjustment: string | null;
  adjusted_hands: number;
  loss_hand: string | null;
  win_hand: string | null;
};
export type Aggregate = {
  overlap: number;
  samples: Partial<Record<Side, Readiness>>;
  rates: Rate[];
  financial: Finance[];
  mix: {
    side: Side;
    dimension: string;
    context: string | null;
    hands: number;
  }[];
};
export type MetricEvidence = {
  metric: Metric;
  selected: number;
  numerator: string;
  denominator: string;
  eligible: string;
  side: Side;
  context: string | null;
};
export type Finding = {
  id: string;
  rule: string;
  version: typeof assessmentVersion;
  category:
    | "participation"
    | "position"
    | "defense"
    | "showdown"
    | "results"
    | "change";
  title: string;
  summary: string;
  claim: Claim;
  evidence: MetricEvidence[];
  context: Readonly<Record<string, string>>;
  results: Finance[];
  confidence: string;
  coverage: Readiness;
  limitations: string[];
  priority: { opportunities: number; sessions: number; reason: string };
  study?: string;
  positive?: boolean;
  scope: Scope;
  support: Support[];
  report?: {
    metric: Metric;
    dimension?: Dimension;
    value?: string;
    side?: Side;
    unit?: string;
  };
};

export type Assessment = {
  status: "ready" | "empty" | "pending" | "insufficient";
  executive: string;
  readiness?: Readiness;
  priorities: Finding[];
  findings: Finding[];
  comparison?: string;
  finance: Finance[];
};

export function evidenceLabel(value: string) {
  return reportedLabels[value] ?? groupLabel(value).replaceAll("_", " ");
}
