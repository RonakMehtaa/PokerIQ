"use client";
import Link from "next/link";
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

type Point = {
  day: string;
  delta: number;
  total: number;
  shownDelta: string;
  shownTotal: string;
  shownSpan: string;
  spanCount: number;
  count: number;
  href: string;
};
export function ProfitChart({
  points,
  basis,
  unit,
  style,
}: {
  points: Point[];
  basis: string;
  unit: string;
  style: string;
}) {
  const body = (
    <>
      <CartesianGrid
        stroke="var(--border)"
        vertical={false}
        strokeDasharray="3 4"
      />
      <XAxis
        dataKey="day"
        minTickGap={32}
        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
      />
      <YAxis
        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
        width={70}
      />
      <ReferenceLine y={0} stroke="var(--muted-foreground)" />
      <Tooltip
        content={({ active, payload }) => {
          const p = payload?.[0]?.payload as Point | undefined;
          return active && p ? (
            <div className="rounded border border-border bg-card p-2 text-xs">
              <p className="font-semibold">
                {p.day} · {p.count} records
              </p>
              <p>{basis}</p>
              <p>Increment {p.shownDelta}</p>
              <p>Cumulative {p.shownTotal}</p>
              {p.spanCount > 1 && (
                <p>Change since previous displayed point {p.shownSpan}</p>
              )}
            </div>
          ) : null;
        }}
      />
    </>
  );
  return (
    <Card className="min-w-0 space-y-2 p-3">
      <div>
        <h2 className="font-semibold">
          {style === "period"
            ? "Profit by interval"
            : "Cumulative profit / loss"}
        </h2>
        <p className="text-xs text-muted-foreground">
          {basis} · {unit}. Missing results are excluded. Large series retain
          endpoints and cumulative extrema.
        </p>
      </div>
      {points.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          No eligible results for this chart and filter selection.
        </p>
      ) : (
        <>
          <div className="h-60 min-w-0" aria-label={basis + " chart"}>
            <ResponsiveContainer width="100%" height="100%">
              {style === "period" ? (
                <BarChart data={points}>
                  {body}
                  <Bar
                    dataKey="delta"
                    fill="var(--chart-1)"
                    isAnimationActive={false}
                  />
                </BarChart>
              ) : (
                <AreaChart data={points}>
                  {body}
                  <Area
                    type="linear"
                    dataKey="total"
                    stroke="var(--chart-1)"
                    fill="var(--chart-1)"
                    fillOpacity={0.16}
                    isAnimationActive={false}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer">
              View chart data and source records
            </summary>
            <div className="max-h-56 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Interval result</th>
                    <th>Cumulative</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((p, i) => (
                    <tr
                      key={p.day + "-" + i}
                      className="border-t border-border"
                    >
                      <td className="py-1">
                        <Link href={p.href} className="text-primary underline">
                          {p.day}
                        </Link>
                      </td>
                      <td>{p.shownDelta}</td>
                      <td>{p.shownTotal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </Card>
  );
}
