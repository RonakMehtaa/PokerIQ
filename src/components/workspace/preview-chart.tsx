"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const samples = [
  { day: "Nov 2", total: 0 },
  { day: "Nov 4", total: 120 },
  { day: "Nov 6", total: 65 },
  { day: "Nov 8", total: 220 },
  { day: "Nov 10", total: 175 },
  { day: "Nov 12", total: 275 },
  { day: "Nov 14", total: 205 },
  { day: "Nov 16", total: 360 },
  { day: "Nov 18", total: 345 },
  { day: "Nov 20", total: 470 },
  { day: "Nov 22", total: 410 },
  { day: "Nov 24", total: 540 },
  { day: "Nov 26", total: 525 },
  { day: "Nov 28", total: 610 },
  { day: "Nov 30", total: 640 },
];

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function PreviewChart() {
  return (
    <>
      <div className="h-64 min-w-0 sm:h-76">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={samples}
            margin={{ top: 10, right: 12, bottom: 0, left: 0 }}
          >
            <defs>
              <linearGradient id="preview-fill" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--chart-1)"
                  stopOpacity={0.24}
                />
                <stop
                  offset="100%"
                  stopColor="var(--chart-1)"
                  stopOpacity={0.02}
                />
              </linearGradient>
            </defs>
            <CartesianGrid
              stroke="var(--border)"
              vertical={false}
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey="day"
              axisLine={false}
              tickLine={false}
              minTickGap={24}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            />
            <YAxis
              width={52}
              domain={[0, 800]}
              ticks={[0, 200, 400, 600, 800]}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value: number) => dollars.format(value)}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            />
            <Tooltip
              formatter={(value) =>
                typeof value === "number" ? dollars.format(value) : ""
              }
              contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                color: "var(--foreground)",
              }}
              labelStyle={{ color: "var(--foreground)" }}
            />
            <Area
              type="monotone"
              dataKey="total"
              name="Net result"
              stroke="var(--chart-1)"
              fill="url(#preview-fill)"
              strokeWidth={2}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3">
        <summary className="w-fit cursor-pointer rounded text-sm text-muted-foreground hover:text-foreground">
          View example data
        </summary>
        <table className="mt-3 w-full text-left text-sm tabular-nums">
          <caption className="sr-only">Example cumulative cash results</caption>
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="py-2">
                Date
              </th>
              <th scope="col" className="py-2 text-right">
                Net result (USD)
              </th>
            </tr>
          </thead>
          <tbody>
            {samples.map(({ day, total }) => (
              <tr key={day} className="border-t border-border">
                <td className="py-2">{day}</td>
                <td className="py-2 text-right">{dollars.format(total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
