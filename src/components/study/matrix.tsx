"use client";

import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";

type Cell = {
  name: string;
  value: string;
  sample: string;
  style: string;
  href: string;
  spoken: string;
};
export function StartingMatrix({
  cells,
  selected,
  scrollOnSelect = false,
}: {
  cells: Cell[];
  selected?: string;
  scrollOnSelect?: boolean;
}) {
  const active = cells.findIndex((cell) => cell.name === selected);
  const [focus, setFocus] = useState(Math.max(0, active));
  const nodes = useRef<(HTMLAnchorElement | null)[]>([]);
  function move(event: KeyboardEvent<HTMLAnchorElement>, i: number) {
    const col = i % 13,
      row = Math.floor(i / 13);
    let next: number;
    if (event.key === "ArrowRight") next = row * 13 + Math.min(col + 1, 12);
    else if (event.key === "ArrowLeft") next = row * 13 + Math.max(col - 1, 0);
    else if (event.key === "ArrowDown") next = Math.min(row + 1, 12) * 13 + col;
    else if (event.key === "ArrowUp") next = Math.max(row - 1, 0) * 13 + col;
    else if (event.key === "Home") next = row * 13;
    else if (event.key === "End") next = row * 13 + 12;
    else return;
    event.preventDefault();
    setFocus(next);
    nodes.current[next]?.focus();
  }
  return (
    <div
      className="min-w-0 overflow-x-auto rounded-lg border border-border bg-card p-1.5"
      aria-label="Scrollable starting-hand matrix"
      tabIndex={0}
    >
      <div
        role="grid"
        aria-label="NLHE starting hands"
        className="grid min-w-[44rem] gap-1"
      >
        {Array.from({ length: 13 }, (_, row) => (
          <div key={row} role="row" className="grid grid-cols-13 gap-1">
            {cells.slice(row * 13, row * 13 + 13).map((c, col) => {
              const i = row * 13 + col;
              return (
                <div
                  role="gridcell"
                  key={c.name}
                  aria-selected={c.name === selected}
                >
                  <Link
                    href={c.href}
                    prefetch={false}
                    scroll={scrollOnSelect}
                    tabIndex={focus === i ? 0 : -1}
                    aria-label={c.spoken}
                    onKeyDown={(event) => move(event, i)}
                    onFocus={() => setFocus(i)}
                    ref={(node) => {
                      nodes.current[i] = node;
                    }}
                    className={`grid min-h-14 content-center lg:min-h-11 justify-items-center rounded border px-0.5 text-center leading-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary ${c.style} ${c.name === selected ? "border-primary ring-1 ring-primary" : "border-border"}`}
                  >
                    <span className="text-xs font-semibold">{c.name}</span>
                    <span className="mt-1 max-w-full truncate text-[10px] tabular-nums">
                      {c.value}
                    </span>
                    <span className="mt-1 text-[9px] tabular-nums">
                      {c.sample}
                    </span>
                  </Link>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
