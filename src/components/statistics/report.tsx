import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { decimal } from "@/application/poker/statistics/format";
import {
  frequencyLabel,
  percentLabel,
  percentWidth,
  type Frequency,
  type StatisticalObservation,
} from "@/application/poker/statistics/presentation";
import {
  positionNames,
  type Group,
} from "@/application/poker/statistics/study";
import type { StatisticsMetric } from "@/domain/poker/statistics/aggregate";

export const reportLink =
  "font-medium text-primary underline-offset-4 hover:underline";
export const reportTable =
  "w-full border-collapse text-left text-sm tabular-nums [&_td]:border-t [&_td]:border-border [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_thead]:bg-muted/35 [&_thead]:text-xs [&_thead]:font-medium [&_thead]:text-muted-foreground";

export const tabStyle = (active: boolean) =>
  `rounded-md border px-3 py-1.5 text-sm ${active ? "border-primary/35 bg-primary/10 font-semibold text-primary" : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"}`;

export function ReportPanel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="min-w-0 overflow-hidden">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3.5 py-2.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </header>
      {children}
    </Card>
  );
}

export function FrequencyBar({
  value,
  accent = false,
}: {
  value?: Frequency;
  accent?: boolean;
}) {
  return (
    <span
      className="grid min-w-0 grid-cols-[minmax(1.7rem,1fr)_3.5rem] items-center gap-2"
      title={
        value?.denominator ? frequencyLabel(value) : "No eligible opportunities"
      }
    >
      <span
        className="h-1.5 overflow-hidden rounded-full bg-muted"
        aria-hidden="true"
      >
        <span
          className={`block h-full rounded-full ${accent ? "bg-sky-600 dark:bg-sky-400" : "bg-primary"}`}
          style={{ width: `${value ? percentWidth(value) : 0}%` }}
        />
      </span>
      <span className="text-right text-xs font-medium text-foreground tabular-nums">
        {value?.denominator ? percentLabel(value) : "—"}
      </span>
    </span>
  );
}

export function PositionChart({
  rows,
  href,
}: {
  rows: ReadonlyArray<readonly [string, Group]>;
  href: (key: StatisticsMetric, position: string) => string;
}) {
  return (
    <ReportPanel
      title="VPIP / PFR by position"
      action={
        <span className="text-xs text-muted-foreground">
          Weighted by eligible hands
        </span>
      }
    >
      {rows.length === 0 ? (
        <p className="px-3.5 pb-3 text-sm text-muted-foreground">
          No recorded positions in this scope.
        </p>
      ) : (
        <div className="px-3.5 pb-3">
          <div className="grid grid-cols-[minmax(4.5rem,1fr)_1fr_1fr] gap-3 border-b border-border pb-1.5 text-xs text-muted-foreground">
            <span>Position</span>
            <span>
              <i className="mr-1 inline-block size-2 rounded-full bg-primary" />{" "}
              VPIP
            </span>
            <span>
              <i className="mr-1 inline-block size-2 rounded-full bg-sky-600 dark:bg-sky-400" />{" "}
              PFR
            </span>
          </div>
          <ul className="divide-y divide-border">
            {rows.map(([position, group]) => (
              <li
                key={position}
                className="grid grid-cols-[minmax(4.5rem,1fr)_1fr_1fr] items-center gap-3 py-1.5 text-xs"
              >
                <span className="truncate" title={positionNames[position]}>
                  {positionNames[position] ?? position}
                </span>
                {(["vpip", "pfr"] as const).map((key) => {
                  const value = group.metrics.find(
                    (metric) => metric.metric === key,
                  );
                  return (
                    <Link
                      key={key}
                      href={href(key, position)}
                      aria-label={`${positionNames[position]} ${key.toUpperCase()}, ${value?.denominator ? percentLabel(value) + ", " + frequencyLabel(value) : "unavailable"}`}
                    >
                      <FrequencyBar value={value} accent={key === "pfr"} />
                    </Link>
                  );
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </ReportPanel>
  );
}

export function Observations({
  observations,
  href,
}: {
  observations: StatisticalObservation[];
  href: (key: StatisticsMetric, position?: string) => string;
}) {
  return (
    <ReportPanel
      title="Notable observations"
      action={
        <span className="text-xs text-muted-foreground">Historical sample</span>
      }
    >
      {observations.length === 0 && (
        <p className="px-3.5 pb-3 text-sm text-muted-foreground">
          No eligible decisions for these observations yet.
        </p>
      )}
      <ul className="divide-y divide-border px-3.5">
        {observations.map(({ metric, label, value, position, comparison }) => (
          <li key={metric} className="py-2.5">
            <p className="text-sm font-medium">{label}</p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
              <Link className={reportLink} href={href(metric, position)}>
                {percentLabel(value)}{" "}
                <span className="text-muted-foreground">
                  ({frequencyLabel(value)})
                </span>
              </Link>
              {comparison && (
                <>
                  <span className="text-muted-foreground">
                    vs {comparison.label}
                  </span>
                  <Link
                    className={reportLink}
                    href={href(metric, comparison.position)}
                  >
                    {percentLabel(comparison.value)}{" "}
                    <span className="text-muted-foreground">
                      ({frequencyLabel(comparison.value)})
                    </span>
                  </Link>
                </>
              )}
              {value.denominator < 20n ||
              (comparison && comparison.value.denominator < 20n) ? (
                <span className="text-muted-foreground">Small sample</span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </ReportPanel>
  );
}

export function MoneyBars({
  rows,
  format,
}: {
  rows: { label: string; value: string | null; href?: string }[];
  format: (value: string | null) => string;
}) {
  const magnitude = (value: string | null) => {
    const amount = BigInt(value ?? "0");
    return amount < 0n ? -amount : amount;
  };
  const max = rows.reduce(
    (largest, row) =>
      magnitude(row.value) > largest ? magnitude(row.value) : largest,
    0n,
  );
  return (
    <div className="grid gap-3 px-3.5 pb-3 sm:grid-cols-3">
      {rows.map(({ label, value, href }) => (
        <div
          key={label}
          className="min-w-0 space-y-1.5 rounded-md border border-border px-3 py-2"
        >
          <p className="text-xs text-muted-foreground">{label}</p>
          {href ? (
            <Link className={reportLink + " text-lg tabular-nums"} href={href}>
              {format(value)}
            </Link>
          ) : (
            <p className="text-lg font-semibold tabular-nums">
              {format(value)}
            </p>
          )}
          <div
            aria-hidden="true"
            className="h-1 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={`h-full ${BigInt(value ?? "0") < 0n ? "bg-destructive" : "bg-primary"}`}
              style={{
                width: max
                  ? decimal(
                      { numerator: magnitude(value), denominator: max },
                      1,
                      100n,
                    ) + "%"
                  : "0%",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function OpportunityCount({ result }: { result: Frequency }) {
  return (
    <>
      {result.denominator > 0n ? (
        <>
          {frequencyLabel(result)}
          {result.denominator < 20n && (
            <span className="ml-1.5 text-muted-foreground">· Small sample</span>
          )}
        </>
      ) : (
        <>0 eligible</>
      )}
    </>
  );
}
