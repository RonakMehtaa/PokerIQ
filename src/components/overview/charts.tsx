"use client";

import { useId, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/ui/card";

const tick = { fill: "var(--muted-foreground)", fontSize: 11 };
const tooltipStyle = {
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--foreground)",
  fontSize: 12,
};
const horizontalGrid = (
  <CartesianGrid
    stroke="var(--border)"
    vertical={false}
    strokeDasharray="3 4"
  />
);

export function ChartPanel({
  title,
  description,
  rows,
  children,
}: {
  title: string;
  description: string;
  rows: readonly { label: string; value: string }[];
  children: ReactNode;
}) {
  const id = useId();

  return (
    <Card aria-labelledby={id} className="min-w-0 px-3.5 py-3 sm:px-4">
      <h2 id={id} className="text-sm font-semibold">
        {title}
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      {rows.length ? (
        <>
          <div className="mt-3 h-44 min-w-0 xl:h-47">{children}</div>
          <details className="mt-1.5">
            <summary className="w-fit cursor-pointer rounded text-xs text-muted-foreground hover:text-foreground">
              View {title.toLowerCase()} data
            </summary>
            <table className="mt-2 w-full text-left text-xs tabular-nums">
              <caption className="sr-only">{title} data</caption>
              <thead className="text-muted-foreground">
                <tr>
                  <th scope="col" className="py-1.5">
                    Group
                  </th>
                  <th scope="col" className="py-1.5 text-right">
                    Value
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ label, value }) => (
                  <tr key={label} className="border-t border-border">
                    <th scope="row" className="py-1.5 font-normal">
                      {label}
                    </th>
                    <td className="py-1.5 text-right">{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : (
        <p className="grid h-44 place-items-center text-center text-sm text-muted-foreground">
          No sessions match these filters.
        </p>
      )}
    </Card>
  );
}

type ChartPoint = { label: string; value: number; fill?: string };
type ChartProps = {
  data: ChartPoint[];
  formatTick: (value: number) => string;
  formatValue: (value: number) => string;
  label: string;
};

export function TrendChart({
  data,
  formatTick,
  formatValue,
  label,
  variant,
}: ChartProps & { variant: "area" | "bar" }) {
  const chartId = useId();
  const xAxis = (
    <XAxis
      dataKey="label"
      axisLine={false}
      tickLine={false}
      minTickGap={24}
      tick={tick}
    />
  );
  const yAxis = (
    <YAxis
      width={46}
      tickCount={5}
      axisLine={false}
      tickLine={false}
      tickFormatter={formatTick}
      tick={tick}
    />
  );
  const tooltip = (
    <Tooltip
      contentStyle={tooltipStyle}
      labelStyle={{ color: "var(--foreground)" }}
      formatter={(value) =>
        typeof value === "number" ? formatValue(value) : ""
      }
    />
  );
  const margin = { top: 8, right: 12, bottom: 0, left: 0 };

  return (
    <ResponsiveContainer width="100%" height="100%">
      {variant === "area" ? (
        <AreaChart data={data} margin={margin}>
          <defs>
            <linearGradient id={chartId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.18} />
              <stop
                offset="100%"
                stopColor="var(--chart-1)"
                stopOpacity={0.015}
              />
            </linearGradient>
          </defs>
          {horizontalGrid}
          {xAxis}
          {yAxis}
          {tooltip}
          <ReferenceLine y={0} stroke="var(--border)" />
          <Area
            dataKey="value"
            name={label}
            stroke="var(--chart-1)"
            strokeWidth={2}
            fill={`url(#${chartId})`}
            type="linear"
            dot={data.length === 1}
            isAnimationActive={false}
          />
        </AreaChart>
      ) : (
        <BarChart data={data} margin={margin}>
          {horizontalGrid}
          {xAxis}
          {yAxis}
          {tooltip}
          <ReferenceLine y={0} stroke="var(--border)" />
          <Bar
            dataKey="value"
            name={label}
            fill="var(--chart-2)"
            maxBarSize={28}
            radius={2}
            isAnimationActive={false}
          />
        </BarChart>
      )}
    </ResponsiveContainer>
  );
}

export function PreflopChart({
  data,
  formatTick,
  formatValue,
  label,
}: ChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 12, bottom: 0, left: 2 }}
      >
        <CartesianGrid
          stroke="var(--border)"
          horizontal={false}
          strokeDasharray="3 4"
        />
        <XAxis
          type="number"
          domain={[0, 40]}
          ticks={[0, 10, 20, 30, 40]}
          axisLine={false}
          tickLine={false}
          tickFormatter={formatTick}
          tick={tick}
        />
        <YAxis
          type="category"
          dataKey="label"
          width={48}
          axisLine={false}
          tickLine={false}
          tick={tick}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color: "var(--foreground)" }}
          formatter={(value) =>
            typeof value === "number" ? formatValue(value) : ""
          }
        />
        <Bar
          dataKey="value"
          name={label}
          fill="var(--chart-2)"
          maxBarSize={19}
          radius={2}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
