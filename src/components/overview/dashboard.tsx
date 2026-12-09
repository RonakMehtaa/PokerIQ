"use client";

import { Upload } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  defaultFilters,
  getDemoOverview,
} from "@/application/overview/demo-overview";
import { buttonVariants } from "@/components/ui/button";
import { ChartPanel, PreflopChart, TrendChart } from "./charts";
import { OverviewFilterBar } from "./filters";
import {
  formatDate,
  formatHands,
  formatMoney,
  formatMoneyTick,
  formatPercent,
  formatRate,
} from "./format";
import { MetricCard } from "./metric-card";
import { SessionTable } from "./session-table";

const formatDollars = (value: number) => formatMoney(Math.round(value * 100));
const formatPercentTick = (value: number) => `${value}%`;

function chartRows(
  data: { label: string; value: number }[],
  formatValue: (value: number) => string,
) {
  return data.map(({ label, value }) => ({ label, value: formatValue(value) }));
}

export function OverviewDashboard() {
  const [filters, setFilters] = useState(defaultFilters);
  const view = getDemoOverview(filters);
  const [winRate, vpip, pfr, threeBet, aggression] = view.rates ?? [];
  const hasData = view.sessionCount > 0;
  const isCash = filters.mode === "cash";
  const profitSeries = view.series.map(({ date, dollars }) => ({
    label: formatDate(date),
    value: dollars,
  }));
  const handsSeries = view.series.map(({ date, hands }) => ({
    label: formatDate(date),
    value: hands,
  }));
  const positions = hasData
    ? view.positionTotals.map(({ label, total }) => ({
        label,
        value: total,
        fill: total < 0 ? "var(--destructive)" : "var(--chart-1)",
      }))
    : [];
  const preflop = view.rates
    ? [
        { label: "VPIP", value: view.rates[1] },
        { label: "PFR", value: view.rates[2] },
        { label: "3-bet", value: view.rates[3] },
      ]
    : [];
  const positionTick = isCash ? formatMoneyTick : formatHands;
  const positionValue = isCash
    ? formatDollars
    : (value: number) => `${formatHands(value)} chips`;

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">
              Overview
            </h1>
            <span className="rounded-md border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              Synthetic data
            </span>
          </div>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Performance across your completed sessions.
          </p>
        </div>
        <Link
          href="/import-data"
          className={buttonVariants("default", "min-h-8.5 text-xs")}
        >
          <Upload size={14} aria-hidden="true" /> Import Data
        </Link>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2.5 border-b border-border pb-3.5">
        <OverviewFilterBar filters={filters} onChange={setFilters} />
        <p role="status" className="text-xs text-muted-foreground tabular-nums">
          {formatDate(view.startDate)} – {formatDate(view.endDate)},{" "}
          {view.endDate.slice(0, 4)} · {view.sessionCount} sessions
        </p>
      </div>
      <div
        aria-label="Summary metrics"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 min-[1600px]:grid-cols-8"
      >
        <MetricCard label="Total hands" value={formatHands(view.hands)} />
        <MetricCard
          label="Net profit / loss"
          value={formatMoney(view.netCents)}
          result={view.netCents}
        />
        <MetricCard
          label="Win rate"
          value={winRate === undefined ? "—" : formatRate(winRate)}
          result={winRate}
        />
        <MetricCard
          label="Total sessions"
          value={formatHands(view.sessionCount)}
        />
        <MetricCard
          label="VPIP"
          value={vpip === undefined ? "—" : formatPercent(vpip)}
        />
        <MetricCard
          label="PFR"
          value={pfr === undefined ? "—" : formatPercent(pfr)}
        />
        <MetricCard
          label="3-bet"
          value={threeBet === undefined ? "—" : formatPercent(threeBet)}
        />
        <MetricCard
          label="Aggression factor"
          value={aggression === undefined ? "—" : aggression.toFixed(2)}
        />
      </div>
      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <ChartPanel
          title="Cumulative profit / loss"
          description="Net result during the selected range · USD"
          rows={chartRows(profitSeries, formatDollars)}
        >
          <TrendChart
            data={profitSeries}
            variant="area"
            label="Net result"
            formatTick={formatMoneyTick}
            formatValue={formatDollars}
          />
        </ChartPanel>
        <ChartPanel
          title="Positional performance"
          description={
            isCash
              ? "Net result by position · USD"
              : "Net result by position · chips"
          }
          rows={chartRows(positions, positionValue)}
        >
          <TrendChart
            data={positions}
            variant="bar"
            label="Net result"
            formatTick={positionTick}
            formatValue={positionValue}
          />
        </ChartPanel>
      </div>
      <SessionTable mode={filters.mode} sessions={view.recentSessions} />
      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <ChartPanel
          title="Hands played over time"
          description="Hands per recorded session date"
          rows={chartRows(handsSeries, formatHands)}
        >
          <TrendChart
            data={handsSeries}
            variant="bar"
            label="Hands played"
            formatTick={formatHands}
            formatValue={formatHands}
          />
        </ChartPanel>
        <ChartPanel
          title="Preflop statistics"
          description="Rates for the selected game and date range"
          rows={chartRows(preflop, formatPercent)}
        >
          <PreflopChart
            data={preflop}
            label="Rate"
            formatTick={formatPercentTick}
            formatValue={formatPercent}
          />
        </ChartPanel>
      </div>
    </div>
  );
}
