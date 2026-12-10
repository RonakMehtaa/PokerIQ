import {
  addFraction,
  coreVersion,
  definitions as coreDefinitions,
  fraction,
  metricKeys,
  type Coverage,
  type Evidence,
  type Fraction,
  type Metric,
} from "./model";

import { advancedDefinitions, type AdvancedMetric } from "./advanced-model";
export type StatisticsMetric = Metric | AdvancedMetric;
export const statisticsDefinitions = {
  ...coreDefinitions,
  ...advancedDefinitions,
};

export type Tally = {
  metric: StatisticsMetric;
  unit: string | null;
  reason: string | null;
  coverage: Coverage;
  blind: string | null;
  selected: string;
  qualified: string;
  n: string;
  d: string;
  opp: string;
};
export type ReportInput = {
  recorded: string;
  selected: string;
  pending: string;
  failed: string;
  coverage: { coverage: Coverage; count: string }[];
  units: { unit: string; selected: string; pending: string; failed: string }[];
  tallies: Tally[];
};
export type MetricResult = {
  metric: StatisticsMetric;
  version: string;
  unit: string | null;
  selected: bigint;
  qualified: bigint;
  opportunities: bigint;
  opportunityUnit: "player-hand" | "decision";
  numerator: bigint;
  denominator: bigint;
  denominatorUnit: "player-hand" | "decision" | "call";
  value: Fraction | null;
  coverage: Partial<Record<Coverage, bigint>>;
  exclusions: Record<string, bigint>;
  incomplete: boolean;
};

function merge(
  metric: StatisticsMetric,
  unit: string | null,
  rows: Tally[],
  sample: { selected: string; pending: string; failed: string },
  version: string,
): MetricResult {
  const definition = statisticsDefinitions[metric];
  let qualified = 0n,
    numerator = 0n,
    denominator = 0n,
    opportunities = 0n;
  let bb = fraction(0n, 1n);
  const exclusions: Record<string, bigint> = {};
  const coverage: Partial<Record<Coverage, bigint>> = {};
  if (BigInt(sample.pending))
    exclusions.awaiting_calculation = BigInt(sample.pending);
  if (BigInt(sample.failed))
    exclusions.calculation_failed = BigInt(sample.failed);
  for (const r of rows) {
    const count = BigInt(r.selected),
      q = BigInt(r.qualified),
      n = BigInt(r.n);
    coverage[r.coverage] = (coverage[r.coverage] ?? 0n) + count;
    if (r.reason) exclusions[r.reason] = (exclusions[r.reason] ?? 0n) + count;
    qualified += q;
    numerator += n;
    denominator += BigInt(r.d);
    opportunities += BigInt(r.opp);
    if (
      definition.kind === "bb100" &&
      q > 0n &&
      r.blind &&
      BigInt(r.blind) > 0n
    )
      bb = addFraction(bb, fraction(n, BigInt(r.blind)));
  }
  const value =
    denominator === 0n
      ? null
      : definition.kind === "bb100"
        ? fraction(100n * bb.numerator, bb.denominator * denominator)
        : definition.kind === "sum"
          ? fraction(numerator, 1n)
          : fraction(numerator, denominator);
  return {
    metric,
    version,
    unit,
    selected: BigInt(sample.selected),
    qualified,
    opportunities,
    numerator,
    denominator,
    opportunityUnit: definition.opportunityUnit,
    denominatorUnit: definition.denominatorUnit,
    value,
    coverage,
    exclusions,
    incomplete: BigInt(sample.pending) + BigInt(sample.failed) > 0n,
  };
}

export function aggregateReport(
  input: ReportInput,
  keys: readonly StatisticsMetric[] = metricKeys,
  version = coreVersion,
): MetricResult[] {
  const grouped = new Map<string, Tally[]>();
  for (const tally of input.tallies) {
    const key = tally.metric + "/" + (tally.unit ?? "");
    const group = grouped.get(key) ?? [];
    group.push(tally);
    grouped.set(key, group);
  }
  return keys.flatMap((metric) => {
    if (!statisticsDefinitions[metric].financial)
      return [
        merge(metric, null, grouped.get(metric + "/") ?? [], input, version),
      ];
    return input.units.map((sample) =>
      merge(
        metric,
        sample.unit,
        grouped.get(metric + "/" + sample.unit) ?? [],
        sample,
        version,
      ),
    );
  });
}

export function tallyEvidence(
  row: Omit<Evidence, "metric"> & { metric: StatisticsMetric },
  unit: string,
  blind: bigint | null,
): Tally {
  return {
    metric: row.metric,
    unit: statisticsDefinitions[row.metric].financial ? unit : null,
    reason: row.reason,
    coverage: row.coverage,
    blind: row.metric === "bb100" ? (blind?.toString() ?? null) : null,
    selected: "1",
    qualified: row.qualified ? "1" : "0",
    n: row.numerator.toString(),
    d: row.denominator.toString(),
    opp: row.opportunities.toString(),
  };
}
