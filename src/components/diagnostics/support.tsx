"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { inputClass, tableClass } from "@/components/study/shared";
import { ReviewFlag } from "@/components/analysis/review";
import { analysisUrl, type Drill } from "@/application/poker/analysis/report";
import {
  relatedReport,
  encodeDiagnostic,
  type DiagnosticConfig,
  type Study,
} from "@/application/poker/diagnostics/model";
import type { Metric } from "@/application/poker/analysis/model";
import { diagnosticRequest } from "./study";

const button = buttonVariants("outline", "min-h-9 px-2");
export function replayDiagnostic(
  config: DiagnosticConfig,
  metric: Metric,
  side: string,
  bucket?: string,
  row?: { id: string; idx: number },
  review?: string,
  unit?: string,
) {
  const params = new URLSearchParams({
    queue: "diagnostic",
    d: encodeDiagnostic(config),
    metric,
    side,
    ...(bucket ? { bucket } : {}),
    ...(unit ? { unit } : {}),
    ...(row ? { select: "1", target: row.id, index: String(row.idx) } : {}),
    ...(review ? { review } : {}),
  });
  return "/hand-replayer?" + params;
}
type Row = {
  id: string;
  name: string;
  time: string | null;
  reviewed: boolean;
  revision: string;
  anchor: number | null;
  idx: number;
};
const buckets = {
  denominator: "Eligible opportunities",
  numerator: "Positive observations",
  negative: "Negative observations",
  excluded: "Excluded observations",
  pending: "Pending evidence",
  all: "Matching hands",
} as const;
export function SupportingHands({
  config,
  metric,
  study,
  review,
  rate = false,
  unit,
}: {
  config: DiagnosticConfig;
  metric: Metric;
  study: Study;
  review?: string;
  rate?: boolean;
  unit?: string;
}) {
  const router = useRouter();
  const [side, setSide] = useState<"a" | "b">("a");
  const [bucket, setBucket] = useState<keyof typeof buckets>(
    rate ? "denominator" : "all",
  );
  const [page, setPage] = useState<{ rows: Row[]; total: number } | null>(null);
  const [collection, setCollection] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const drill: Drill = {
    sample: side === "b" ? "b" : undefined,
    ...(bucket !== "all"
      ? { metric, bucket, unit: unit ?? (rate ? "rate" : undefined) }
      : {}),
  };
  async function run(attach?: string) {
    setBusy(true);
    setMessage("");
    try {
      if (attach) {
        await diagnosticRequest({ action: "attach", hand: attach, collection });
        setMessage("Hand added to the study collection.");
        router.refresh();
      } else
        setPage(
          await diagnosticRequest({
            action: "support",
            config,
            metric,
            side,
            bucket,
            unit: drill.unit,
          }),
        );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Supporting hands are unavailable.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-3">
      <h3 className="text-sm font-semibold">Supporting hands</h3>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="grid gap-1 text-xs">
          Supporting sample
          <select
            className={inputClass}
            value={side}
            onChange={(e) => {
              setSide(e.target.value as typeof side);
              setPage(null);
            }}
          >
            <option value="a">Historical sample</option>
            {config.b && <option value="b">Reference sample</option>}
          </select>
        </label>
        <label className="grid gap-1 text-xs">
          Supporting observations
          <select
            className={inputClass}
            value={bucket}
            onChange={(e) => {
              setBucket(e.target.value as typeof bucket);
              setPage(null);
            }}
          >
            {Object.entries(buckets)
              .filter(
                ([k]) =>
                  rate ||
                  ["all", "denominator", "excluded", "pending"].includes(k),
              )
              .map(([k, title]) => (
                <option key={k} value={k}>
                  {title}
                </option>
              ))}
          </select>
        </label>
        {study.collections.length > 0 && (
          <label className="grid gap-1 text-xs">
            Attach to collection
            <select
              className={inputClass}
              aria-label="Attach to collection"
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
            >
              <option value="">Choose collection</option>
              {study.collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() => void run()}
        >
          Load supporting hands
        </button>
        <Link
          className={button}
          prefetch={false}
          href={replayDiagnostic(
            config,
            metric,
            side,
            drill.bucket,
            undefined,
            review,
            drill.unit,
          )}
        >
          Open replay queue
        </Link>
        <Link
          className={button}
          prefetch={false}
          href={analysisUrl(relatedReport(config, metric), drill)}
        >
          Open supporting report
        </Link>
      </div>
      {page && (
        <>
          <p className="text-xs text-muted-foreground">
            {page.total.toLocaleString()} supporting hands
          </p>
          {page.rows.length > 0 && (
            <div
              tabIndex={0}
              aria-label="Scrollable supporting hands"
              className="overflow-x-auto"
            >
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th>Hand</th>
                    <th>Date UTC</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((row) => (
                    <tr key={row.id}>
                      <th scope="row" className="max-w-48 truncate">
                        {row.name}
                      </th>
                      <td className="whitespace-nowrap">
                        {row.time?.slice(0, 10) ?? "Unknown"}
                      </td>
                      <td>
                        <div className="flex gap-1 whitespace-nowrap">
                          <Link
                            className={button}
                            prefetch={false}
                            href={replayDiagnostic(
                              config,
                              metric,
                              side,
                              drill.bucket,
                              row,
                              review,
                              drill.unit,
                            )}
                          >
                            Replay
                          </Link>
                          <ReviewFlag
                            hand={row.id}
                            revision={row.revision}
                            reviewed={row.reviewed}
                            onChange={(reviewed) =>
                              setPage((previous) =>
                                previous
                                  ? {
                                      ...previous,
                                      rows: previous.rows.map((r) =>
                                        r.id === row.id
                                          ? { ...r, reviewed }
                                          : r,
                                      ),
                                    }
                                  : null,
                              )
                            }
                          />
                          <button
                            type="button"
                            className={button}
                            disabled={!collection || busy}
                            onClick={() => void run(row.id)}
                          >
                            Attach hand
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
