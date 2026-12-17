"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { decimal } from "@/application/poker/statistics/format";
import type { CurvePoint } from "@/application/poker/analytics/model";
import { unitScale, unitText } from "@/application/poker/finance/report";

const lines = {
  actual: ["Actual", "var(--chart-1)", undefined],
  adjusted: ["All-in adjusted", "var(--chart-2)", "5 3"],
  showdown: ["Showdown", "var(--chart-3)", "4 2"],
  nonshowdown: ["Non-showdown", "var(--chart-4)", "7 3"],
  unclassified: ["Unclassified", "var(--chart-5)", "2 3"],
} as const;
type Series = keyof typeof lines;
const axisFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const compactAxisFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  notation: "compact",
});
// These coordinates encode wall clock components. Format them without a browser timezone shift.
const clockTick = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});
const dateTick = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
function label(value: string, unit: string, bb: boolean) {
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  const numerator =
    BigInt(whole + fraction) * (value.startsWith("-") ? -1n : 1n);
  const chips = unit.startsWith("chips:");
  const scale = bb ? 0 : unitScale(unit);
  return (
    decimal(
      { numerator, denominator: 10n ** BigInt(fraction.length) },
      chips && !bb ? 0 : 2,
      1n,
      scale,
    ) +
    " " +
    (bb ? "BB" : unitText(unit))
  );
}

export function PerformanceChart({
  points,
  unit,
  measure,
  adjusted,
  splits,
}: {
  points: CurvePoint[];
  unit: string;
  measure: "money" | "bb";
  adjusted: number;
  splits: Record<"showdown" | "nonshowdown" | "unclassified", boolean>;
}) {
  const [selected, setSelected] = useState<Series[]>(["actual"]);
  const series = (Object.keys(lines) as Series[]).filter(
    (key) =>
      key === "actual" || (key === "adjusted" ? adjusted > 0 : splits[key]),
  );
  const active = series.filter((key) => selected.includes(key));
  const values = points.map((point) => ({
    ...point,
    ...Object.fromEntries(
      series.map((key) => [
        key + "Value",
        Number(point[key]) / (measure === "bb" ? 1 : 10 ** unitScale(unit)),
      ]),
    ),
  }));
  if (!points.length)
    return (
      <p className="grid min-h-48 place-items-center rounded-md border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
        No reconciled hand in this scope has a usable recorded time.
      </p>
    );
  const first = points[0].time;
  const last = points[points.length - 1].time;
  const tickFormat = last - first < 2 * 86_400 ? clockTick : dateTick;
  return (
    <>
      <fieldset className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <legend className="sr-only">Chart series</legend>
        {series.map((key) => (
          <label
            key={key}
            className="flex cursor-pointer items-center gap-1.5 py-1"
          >
            <input
              type="checkbox"
              checked={active.includes(key)}
              disabled={key === "actual"}
              className="accent-primary"
              onChange={() =>
                setSelected(
                  active.includes(key)
                    ? selected.filter((x) => x !== key)
                    : [...selected, key],
                )
              }
            />
            <span
              className="inline-block w-3 border-t-2"
              style={{
                borderColor: lines[key][1],
                borderStyle: lines[key][2] ? "dashed" : "solid",
              }}
              aria-hidden="true"
            />
            {lines[key][0]}
          </label>
        ))}
      </fieldset>
      <div
        className="h-72 min-w-0 lg:h-[322px] [@media(max-height:850px)]:h-64"
        role="group"
        aria-label="Cumulative winnings chart"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={values}
            margin={{ top: 12, right: 22, left: 0, bottom: 16 }}
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey="time"
              type="number"
              domain={first === last ? [first - 60, last + 60] : [first, last]}
              ticks={first === last ? [first] : undefined}
              tickFormatter={(seconds: number) =>
                tickFormat.format(seconds * 1_000)
              }
              label={{
                value: "Recorded time",
                position: "bottom",
                offset: 4,
                fill: "var(--muted-foreground)",
                fontSize: 11,
              }}
              minTickGap={28}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              width={74}
              tickFormatter={(value: number) =>
                (Math.abs(value) >= 1_000
                  ? compactAxisFormat
                  : axisFormat
                ).format(value)
              }
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            />
            <ReferenceLine
              y={0}
              stroke="var(--muted-foreground)"
              strokeDasharray="3 3"
            />
            <Tooltip
              content={({ payload }) => {
                const point = payload?.[0]?.payload as CurvePoint | undefined;
                if (!point) return null;
                return (
                  <div className="rounded border border-border bg-card p-2.5 text-xs shadow-sm">
                    <p className="mb-1 font-medium">
                      {point.label} · {point.hands.toLocaleString("en-US")}{" "}
                      hands
                    </p>
                    {active.map((key) => (
                      <p key={key}>
                        {lines[key][0]} ·{" "}
                        {label(point[key], unit, measure === "bb")}
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            {active.map((key) => (
              <Line
                key={key}
                dataKey={key + "Value"}
                stroke={lines[key][1]}
                strokeDasharray={lines[key][2]}
                strokeWidth={2}
                isAnimationActive={false}
                dot={points.length === 1 ? { r: 3 } : false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer text-primary">Chart data</summary>
        <div className="max-h-52 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr>
                <th>Hands plotted</th>
                <th>Recorded time</th>
                {active.map((key) => (
                  <th key={key}>{lines[key][0]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr className="border-t border-border" key={point.time}>
                  <td className="py-1.5">{point.hands}</td>
                  <td>{point.label}</td>
                  {active.map((key) => (
                    <td key={key} className="py-1.5">
                      {label(point[key], unit, measure === "bb")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
