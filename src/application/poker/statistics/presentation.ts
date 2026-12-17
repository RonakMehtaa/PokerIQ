import { decimal } from "./format";
import { positionNames, type Group } from "./study";
import type {
  MetricResult,
  StatisticsMetric,
} from "@/domain/poker/statistics/aggregate";

export type Frequency = {
  numerator: bigint;
  denominator: bigint;
};

export type StatisticalObservation = {
  metric: StatisticsMetric;
  label: string;
  value: Frequency;
  position?: string;
  comparison?: { position: string; label: string; value: Frequency };
};

export const countLabel = (value: bigint | string) =>
  BigInt(value).toLocaleString("en-US");

export const frequencyLabel = ({ numerator, denominator }: Frequency) =>
  `${countLabel(numerator)} / ${countLabel(denominator)}`;

export function netBigBlinds(result?: MetricResult) {
  if (!result?.value || result.metric !== "bb100") return undefined;
  return {
    numerator: result.value.numerator * result.denominator,
    denominator: result.value.denominator * 100n,
  };
}

export function percentWidth(value: Frequency) {
  if (value.denominator <= 0n) return 0;
  return Math.min(
    100,
    Number((10_000n * value.numerator) / value.denominator) / 100,
  );
}

export const percentLabel = (value: Frequency) => decimal(value, 1, 100n) + "%";

export const shortMetric: Partial<Record<StatisticsMetric, string>> = {
  vpip: "VPIP",
  pfr: "PFR",
  three_bet: "3-bet",
  cbet_flop: "Flop c-bet",
  af: "AF",
  rfi: "RFI",
  wtsd: "WTSD",
  wsd: "W$SD",
  wwsf: "WWSF",
};
export const plainMetric: Partial<Record<StatisticsMetric, string>> = {
  vpip: "Voluntarily entered pot",
  pfr: "Raised preflop",
  three_bet: "Reraised preflop",
  cbet_flop: "Flop continuation bet",
  af: "Postflop aggression factor",
  rfi: "Raised first in",
  wtsd: "Went to showdown",
  wsd: "Won a share at showdown",
  wwsf: "Won a share after seeing the flop",
};

export function historicalObservations(
  results: readonly MetricResult[],
  positions: ReadonlyMap<string, Group> | null,
): StatisticalObservation[] {
  const observations: StatisticalObservation[] = [];
  const candidates = [...(positions ?? [])]
    .filter(([position]) => position !== "unknown" && position !== "BTN_SB")
    .flatMap(([position, group]) => {
      const value = group.metrics.find((metric) => metric.metric === "vpip");
      return value && value.denominator > 0n ? [{ position, value }] : [];
    })
    .sort((a, b) => {
      const difference =
        a.value.numerator * b.value.denominator -
        b.value.numerator * a.value.denominator;
      return difference < 0n
        ? -1
        : difference > 0n
          ? 1
          : a.position.localeCompare(b.position);
    });
  const first = candidates[0],
    last = candidates.at(-1);
  if (
    first &&
    last &&
    last.value.numerator * first.value.denominator >
      first.value.numerator * last.value.denominator
  ) {
    observations.push({
      metric: "vpip",
      label: `Entered more often from ${positionNames[last.position] ?? last.position}`,
      position: last.position,
      value: last.value,
      comparison: {
        position: first.position,
        label: positionNames[first.position] ?? first.position,
        value: first.value,
      },
    });
  }
  for (const [metric, label] of [
    ["fold_to_three_bet", "Folded when facing a full 3-bet"],
    ["cold_call", "Cold-called an existing raise"],
    ["wtsd", "Reached showdown after seeing the flop"],
    ["cbet_flop", "Continuation bet on the flop"],
  ] as const) {
    const value = results.find((result) => result.metric === metric);
    if (value && value.denominator > 0n)
      observations.push({ metric, label, value });
    if (observations.length === 3) break;
  }
  return observations;
}
