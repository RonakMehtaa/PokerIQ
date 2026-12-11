"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Configuration } from "./config";
import { DiagnosticResults } from "./results";
import { diagnosticRequest, StudyLibrary } from "./study";
import {
  diagnosticUrl,
  validateDiagnostic,
  type DiagnosticConfig,
  type Snapshot,
  type Study,
  type StudyReview,
} from "@/application/poker/diagnostics/model";
import type { FilterOptions, Metric } from "@/application/poker/analysis/model";
import type { CompletedDiagnostics } from "@/application/poker/diagnostics/compute";
import type { DiagnosticsRepository } from "@/data/supabase/diagnostics-repository";

type Requested = {
  snapshot: Snapshot;
  fingerprint: string;
  finances: Awaited<ReturnType<DiagnosticsRepository["finances"]>>;
};
type Completed = Requested & {
  computed: CompletedDiagnostics;
  config: DiagnosticConfig;
};
export function DiagnosticsWorkspace({
  initial,
  options,
  study,
  metric,
  review,
  auto,
  message,
}: {
  initial: DiagnosticConfig;
  options: FilterOptions;
  study: Study;
  metric?: Metric;
  review?: StudyReview;
  auto: boolean;
  message: string;
}) {
  const [draft, setDraft] = useState(initial);
  const initialConfig = useRef(initial);
  const [completed, setCompleted] = useState<Completed | null>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState(message);
  const active = useRef<{
    controller: AbortController;
    worker?: Worker;
  } | null>(null);
  const stop = useCallback(() => {
    active.current?.controller.abort();
    active.current?.worker?.terminate();
    active.current = null;
  }, []);
  const run = useCallback(
    async (input: DiagnosticConfig) => {
      stop();
      let config;
      try {
        config = validateDiagnostic(input);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Check the samples.");
        return;
      }
      const job: { controller: AbortController; worker?: Worker } = {
        controller: new AbortController(),
      };
      active.current = job;
      setError("");
      setProgress("Collecting current historical evidence…");
      try {
        const response: Requested = await diagnosticRequest(
          { action: "run", config },
          job.controller.signal,
        );
        if (active.current !== job) return;
        setProgress("Checking opportunity support and session uncertainty…");
        const worker = new Worker(
          new URL(
            "../../application/poker/diagnostics/worker.ts",
            import.meta.url,
          ),
        );
        job.worker = worker;
        worker.onmessage = (
          event: MessageEvent<{
            result?: CompletedDiagnostics;
            error?: string;
          }>,
        ) => {
          if (active.current !== job) return;
          worker.terminate();
          active.current = null;
          setProgress("");
          if (event.data.result)
            setCompleted({ ...response, computed: event.data.result, config });
          else setError(event.data.error ?? "The calculation was interrupted.");
        };
        worker.onerror = () => {
          if (active.current !== job) return;
          stop();
          setProgress("");
          setError("The browser could not run the statistical worker.");
        };
        worker.postMessage({ snapshot: response.snapshot, config });
      } catch (e) {
        if (active.current !== job) return;
        active.current = null;
        setProgress("");
        setError(
          e instanceof Error
            ? e.message
            : "The diagnostic run could not finish.",
        );
      }
    },
    [stop],
  );
  useEffect(() => {
    let mounted = true;
    if (auto)
      queueMicrotask(() => {
        if (mounted) void run(initialConfig.current);
      });
    return () => {
      mounted = false;
      stop();
    };
  }, [auto, run, stop]);
  const selected =
    completed?.config.category === initial.category ? metric : undefined;
  return (
    <div className="min-w-0 space-y-4">
      {metric && (
        <Link
          className="text-sm text-primary underline"
          href={diagnosticUrl(draft)}
        >
          Back to diagnostic observations
        </Link>
      )}
      <Configuration
        config={draft}
        options={options}
        update={setDraft}
        run={() => void run(draft)}
        loading={Boolean(progress)}
        cancel={() => {
          stop();
          setProgress("");
          setError("Diagnostic run cancelled.");
        }}
      />
      {progress && (
        <p className="rounded border border-border p-2 text-sm" role="status">
          {progress}
        </p>
      )}
      {error && (
        <p className="rounded border border-border p-2 text-sm" role="alert">
          {error}
        </p>
      )}
      <StudyLibrary study={study} />
      {completed && (
        <DiagnosticResults
          {...completed}
          selected={selected}
          study={study}
          review={selected ? review : undefined}
        />
      )}
    </div>
  );
}
