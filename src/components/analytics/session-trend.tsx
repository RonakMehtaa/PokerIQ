"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SessionTrendPoint } from "@/application/poker/analytics/session";
import {
  money,
  rate,
  unitScale,
  unitText,
} from "@/application/poker/finance/report";
import { inputClass } from "@/components/study/shared";

const views = {
  net: "Individual session net",
  cumulative: "Cumulative net",
  rolling_vpip: "Rolling VPIP",
} as const;

export function SessionTrend({ points }: { points: SessionTrendPoint[] }) {
  const seriesKey = (point: SessionTrendPoint) =>
    point.unit + (point.source_clock ? "/source" : "");
  const units = [
    ...new Map(points.map((point) => [seriesKey(point), point])).values(),
  ];
  const keys = units.map(seriesKey);
  const [unitPreference, setUnit] = useState<string>();
  const unit =
    unitPreference && keys.includes(unitPreference) ? unitPreference : keys[0];
  const [measure, setMeasure] = useState<keyof typeof views>("net");
  const values = points
    .filter((point) => seriesKey(point) === unit)
    .map((point) => ({
      ...point,
      day: point.moment.slice(0, 10),
      value:
        point[measure] === null
          ? null
          : Number(point[measure]) /
            (measure === "rolling_vpip" ? 1 : 10 ** unitScale(point.unit)),
    }));
  if (!values.length) return null;
  return (
    <section
      className="space-y-2 rounded-lg border border-border bg-card p-3.5"
      aria-label="Session trends"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="font-semibold">Historical trends</h2>
        <div className="flex flex-wrap gap-2">
          <label className="grid gap-1 text-xs">
            Trend measure{" "}
            <select
              className={inputClass}
              value={measure}
              onChange={(e) => setMeasure(e.target.value as keyof typeof views)}
            >
              {Object.entries(views).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Financial unit and play clock{" "}
            <select
              className={inputClass}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            >
              {units.map((point) => (
                <option key={seriesKey(point)} value={seriesKey(point)}>
                  {unitText(point.unit)} ·{" "}
                  {point.source_clock ? "Source time" : "UTC"}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Dated sessions in play order. Source-clock sessions have no verified
        timezone. Rolling VPIP sums eligible decisions across the current and
        four preceding sessions in the same financial unit and play clock.
      </p>
      {values.some((point) => point.value !== null) ? (
        <div className="h-52 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={values}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="day" tick={{ fontSize: 11 }} />
              <YAxis width={54} tick={{ fontSize: 11 }} />
              <Tooltip
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as
                    (typeof values)[number] | undefined;
                  return active && point ? (
                    <div className="rounded border border-border bg-card p-2 text-xs">
                      <p>
                        {point.day} · {point.label ?? "Session"}
                      </p>
                      <p>
                        {point.hands} hands · {point.reconciled} reconciled
                      </p>
                      <p>
                        {measure === "rolling_vpip"
                          ? `${point.rolling_vpip == null ? "Unavailable" : Number(point.rolling_vpip).toFixed(1) + "%"} rolling · ${rate(point.vpip_n, point.vpip_d)} this session (${point.vpip_d ?? 0} eligible)`
                          : money(point[measure], point.unit)}
                      </p>
                    </div>
                  ) : null;
                }}
              />
              <Line
                type="linear"
                dataKey="value"
                stroke="var(--chart-1)"
                strokeWidth={2}
                dot={values.length <= 24}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="p-4 text-sm text-muted-foreground">
          No eligible values for this trend.
        </p>
      )}
    </section>
  );
}
