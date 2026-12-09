"use client";

import { ChevronDown } from "lucide-react";
import { useId, type ReactNode } from "react";
import { overviewOptions } from "@/application/overview/demo-overview";
import type {
  DateRange,
  GameMode,
  OverviewFilters,
} from "@/application/overview/types";
import { cn } from "@/lib/utils";
import { formatStakes } from "./format";

const ranges = [7, 30, 90] as const;
const modes = [
  { value: "cash", label: "Cash games" },
  { value: "tournament", label: "Tournaments" },
] as const;

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();

  return (
    <div className="flex min-w-0 flex-col gap-1 sm:min-w-29">
      <label
        htmlFor={id}
        className="px-0.5 text-xs font-medium text-muted-foreground"
      >
        {label}
      </label>
      <span className="relative">
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-8.5 w-full appearance-none rounded-md border border-border bg-card py-0 pr-6 pl-2 text-xs sm:text-[13px] font-medium hover:border-muted-foreground"
        >
          {children}
        </select>
        <ChevronDown
          size={13}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground"
        />
      </span>
    </div>
  );
}

export function OverviewFilterBar({
  filters,
  onChange,
}: {
  filters: OverviewFilters;
  onChange: (filters: OverviewFilters) => void;
}) {
  const options = overviewOptions[filters.mode];

  function changeMode(mode: GameMode) {
    if (mode !== filters.mode)
      onChange({ ...filters, mode, stake: "all", format: "all" });
  }

  return (
    <div
      role="group"
      aria-label="Dashboard filters"
      className="flex flex-wrap items-end gap-2.5"
    >
      <div
        role="group"
        aria-label="Game type"
        className="flex h-8.5 items-center gap-0.5 rounded-md border border-border bg-muted p-0.5"
      >
        {modes.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={filters.mode === value}
            onClick={() => changeMode(value)}
            className={cn(
              "h-7 rounded px-2.5 text-xs font-semibold",
              filters.mode === value
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid w-full grid-cols-2 gap-2 min-[390px]:grid-cols-3 sm:w-auto sm:gap-2.5">
        <FilterSelect
          label="Date range"
          value={filters.days}
          onChange={(days) =>
            onChange({ ...filters, days: Number(days) as DateRange })
          }
        >
          {ranges.map((days) => (
            <option key={days} value={days}>
              Last {days} days
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label="Stakes"
          value={filters.stake}
          onChange={(stake) =>
            onChange({
              ...filters,
              stake: stake === "all" ? stake : Number(stake),
            })
          }
        >
          <option value="all">All stakes</option>
          {options.stakes.map((stake) => (
            <option key={stake} value={stake}>
              {formatStakes(filters.mode, stake)}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label="Game format"
          value={filters.format}
          onChange={(format) => onChange({ ...filters, format })}
        >
          <option value="all">All formats</option>
          {options.formats.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </FilterSelect>
      </div>
    </div>
  );
}
