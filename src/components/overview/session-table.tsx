import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { getDemoOverview } from "@/application/overview/demo-overview";
import { overviewOptions } from "@/application/overview/demo-overview";
import type { GameMode } from "@/application/overview/types";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  formatDate,
  formatDuration,
  formatHands,
  formatMoney,
  formatRate,
  formatStakes,
  resultTone,
} from "./format";

const columns = [
  { label: "Date" },
  { label: "Game type" },
  { label: "Stakes" },
  { label: "Duration", numeric: true },
  { label: "Hands played", numeric: true },
  { label: "Net result", numeric: true },
  { label: "Win rate", numeric: true },
];

export function SessionTable({
  mode,
  sessions,
}: {
  mode: GameMode;
  sessions: ReturnType<typeof getDemoOverview>["recentSessions"];
}) {
  return (
    <Card aria-labelledby="recent-sessions" className="min-w-0 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-3.5 py-3 sm:px-4">
        <h2 id="recent-sessions" className="text-sm font-semibold">
          Recent sessions
        </h2>
        <Link
          href="/sessions"
          className="inline-flex items-center gap-1 rounded text-xs font-semibold text-primary hover:underline"
        >
          All sessions <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </div>
      {sessions.length ? (
        <div
          className="overflow-x-auto focus-visible:outline-offset-[-2px]"
          role="region"
          aria-label="Scrollable recent sessions table"
          tabIndex={0}
        >
          <table className="w-full text-left text-[13px] whitespace-nowrap tabular-nums">
            <caption className="sr-only">Recent synthetic sessions</caption>
            <thead className="border-y border-border bg-muted/50 text-muted-foreground">
              <tr>
                {columns.map(({ label, numeric }) => (
                  <th
                    key={label}
                    scope="col"
                    className={cn(
                      "px-3.5 py-2 text-xs font-medium sm:px-4",
                      numeric && "text-right",
                    )}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sessions.map((session) => {
                const format = overviewOptions[mode].formats.find(
                  ({ value }) => value === session.format,
                )?.label;
                const game = mode === "cash" ? "Cash" : "Tournament";
                return (
                  <tr
                    key={session.date}
                    className="border-b border-border last:border-b-0 hover:bg-accent/50"
                  >
                    <th
                      scope="row"
                      className="px-3.5 py-2.5 font-medium sm:px-4"
                    >
                      <time dateTime={session.date}>
                        {formatDate(session.date)}
                      </time>
                    </th>
                    <td className="px-3.5 py-2.5 sm:px-4">
                      {game}{" "}
                      <span className="text-muted-foreground">· {format}</span>
                    </td>
                    <td className="px-3.5 py-2.5 text-muted-foreground sm:px-4">
                      {formatStakes(mode, session.stake)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-muted-foreground sm:px-4">
                      {formatDuration(session.minutes)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right sm:px-4">
                      {formatHands(session.hands)}
                    </td>
                    <td
                      className={cn(
                        "px-3.5 py-2.5 text-right font-semibold sm:px-4",
                        resultTone(session.netCents),
                      )}
                    >
                      {formatMoney(session.netCents)}
                    </td>
                    <td
                      className={cn(
                        "px-3.5 py-2.5 text-right sm:px-4",
                        resultTone(session.bbPer100),
                      )}
                    >
                      {formatRate(session.bbPer100)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">
          No sessions match these filters.
        </p>
      )}
    </Card>
  );
}
