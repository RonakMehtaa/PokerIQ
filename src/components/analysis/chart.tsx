"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Point = { label: string; a: number | null; b?: number | null };
export function AnalysisChart({
  points,
  lines,
  label,
  secondary,
}: {
  points: Point[];
  lines: boolean;
  label: string;
  secondary?: string;
}) {
  const axes = (
    <>
      <CartesianGrid stroke="var(--border)" vertical={false} />
      <XAxis
        dataKey="label"
        tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
        minTickGap={24}
      />
      <YAxis
        width={52}
        tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
      />
      <Tooltip
        contentStyle={{
          background: "var(--card)",
          color: "var(--foreground)",
          borderColor: "var(--border)",
        }}
      />
      <Legend />
    </>
  );
  return (
    <div
      role="region"
      aria-label={label + " chart"}
      className="h-60 min-w-0 text-xs"
    >
      <ResponsiveContainer
        width="100%"
        height="100%"
        initialDimension={{ width: 480, height: 240 }}
      >
        {lines ? (
          <LineChart data={points}>
            {axes}
            <Line
              dataKey="a"
              name={label}
              stroke="var(--chart-1)"
              dot={points.length <= 20}
              isAnimationActive={false}
            />
            {secondary && (
              <Line
                dataKey="b"
                name={secondary}
                stroke="var(--chart-2)"
                isAnimationActive={false}
              />
            )}
          </LineChart>
        ) : (
          <BarChart data={points}>
            {axes}
            <Bar
              dataKey="a"
              name={label}
              fill="var(--chart-1)"
              isAnimationActive={false}
            />
            {secondary && (
              <Bar
                dataKey="b"
                name={secondary}
                fill="var(--chart-2)"
                isAnimationActive={false}
              />
            )}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
