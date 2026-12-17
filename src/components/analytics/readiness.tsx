"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AnalyticalOverview } from "@/application/poker/analytics/model";

export function ContinueEvidence({ batch }: { batch?: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  async function run() {
    if (job.current) return;
    const task = new AbortController();
    job.current = task;
    setBusy(true);
    setMessage("Starting calculations…");
    let count = 0;
    async function post(url: string) {
      const response = await fetch(url, {
        method: "POST",
        signal: task.signal,
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message ?? "Calculations were interrupted.");
      return data;
    }
    try {
      if (batch) {
        const path = "/api/hand-imports/" + batch;
        let state = await post(path + "?action=recover");
        while (state.derivation && state.derivation !== "ready") {
          if (
            state.files.some(
              (file: { status: string }) =>
                file.status === "pending" || file.status === "processing",
            )
          )
            throw new Error(
              "Finish importing this batch from Import Data first.",
            );
          const result = await post(path + "?action=derive");
          state = result.batch;
          count += result.saved;
          setMessage(
            `${count} calculations saved · ${state.derivation === "all-in" ? "All-in adjustments" : state.derivation}`,
          );
        }
      } else {
        for (const advanced of [false, true]) {
          for (;;) {
            const state = await post(
              advanced ? "/api/statistics?version=advanced" : "/api/statistics",
            );
            count += state.saved;
            setMessage(
              `${count} calculations saved · ${advanced ? "advanced" : "core"}`,
            );
            if (!state.pending) break;
            if (state.failed && !state.saved)
              throw new Error(
                "A calculation needs review. Open Import Data and check the affected batch.",
              );
          }
        }
      }
      setMessage(`${count} calculations saved.`);
    } catch (error) {
      setMessage(
        task.signal.aborted
          ? "Paused. Saved work is retained."
          : error instanceof Error
            ? error.message
            : "Calculations were interrupted.",
      );
    } finally {
      job.current = null;
      setBusy(false);
      router.refresh();
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <button
        type="button"
        className="rounded border border-border px-2 py-1.5 font-medium text-primary"
        onClick={() => (busy ? job.current?.abort() : void run())}
      >
        {busy ? "Pause calculations" : "Continue calculations"}
      </button>
      {busy && (
        <span className="text-muted-foreground">Keep this page open.</span>
      )}
      <span role="status">{message}</span>
    </div>
  );
}

export function DataReadiness({
  totals,
  financial,
  issues,
  batch,
  showContinuation = true,
}: {
  totals: AnalyticalOverview["totals"];
  financial: AnalyticalOverview["financial"];
  issues: number;
  batch?: string;
  showContinuation?: boolean;
}) {
  return (
    <section
      className="rounded-lg border border-border bg-card px-3.5 py-2.5"
      aria-label="Data readiness"
    >
      <details>
        <summary className="cursor-pointer text-sm font-medium">
          Data readiness{" "}
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            {totals.pending
              ? `${totals.pending.toLocaleString()} awaiting calculation`
              : totals.failed
                ? `${totals.failed} need attention`
                : `${totals.core_ready.toLocaleString()} core ready`}
            {totals.undated > 0 &&
              ` · ${totals.undated.toLocaleString()} undated`}
          </span>
        </summary>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          {[
            ["Observed", totals.observed],
            ["Complete", totals.complete],
            ["Partial / selective", totals.partial],
            ["Reconciled in selected unit", financial.reconciled],
            ["Core ready", totals.core_ready],
            ["Advanced ready", totals.advanced_ready],
            ["Pending", totals.pending],
            ["Need attention", totals.failed],
            ["Undated", totals.undated],
            ...(batch
              ? [["Rejected or unsupported in import", issues] as const]
              : []),
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <Link
          href={batch ? "/import-data?batch=" + batch : "/import-data"}
          className="mt-2 inline-block text-xs text-primary underline"
        >
          Import details and recovery
        </Link>
      </details>
      {showContinuation && (totals.pending > 0 || totals.failed > 0) && (
        <div className="mt-2">
          <ContinueEvidence batch={batch} />
        </div>
      )}
    </section>
  );
}
