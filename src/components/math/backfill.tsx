"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";

export function AdjustmentBackfill() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const controller = useRef<AbortController | null>(null);
  const router = useRouter();
  useEffect(() => () => controller.current?.abort(), []);

  async function process(all: boolean, retry = false) {
    if (controller.current) return;
    const run = new AbortController();
    controller.current = run;
    setBusy(true);
    setStatus("Checking the next batch…");
    let saved = 0,
      excluded = 0,
      failed = 0;
    try {
      do {
        const response = await fetch(
          "/api/variance" + (retry ? "?retry=1" : ""),
          { method: "POST", signal: run.signal },
        );
        const batch = await response.json();
        if (!response.ok) throw new Error(batch.message);
        if (!batch.configured)
          throw new Error(
            "Adjustment processing is unavailable in this environment.",
          );
        saved += batch.saved;
        excluded += batch.excluded;
        failed += batch.failed;
        setStatus(
          `${saved} adjusted · ${excluded} excluded · ${failed} failed${batch.more ? " · More work is queued" : ""}`,
        );
        if (
          !all ||
          !batch.more ||
          batch.saved + batch.excluded + batch.failed === 0
        )
          break;
      } while (!run.signal.aborted);
    } catch (error) {
      if (!run.signal.aborted)
        setStatus(
          error instanceof Error ? error.message : "Backfill was interrupted.",
        );
    } finally {
      if (controller.current === run) {
        controller.current = null;
        setBusy(false);
        router.refresh();
      }
    }
  }
  return (
    <section className="space-y-2" aria-label="Adjustment backfill">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonVariants("default", "min-h-11")}
          disabled={busy}
          onClick={() => void process(false)}
        >
          Calculate next batch
        </button>
        <button
          type="button"
          className={buttonVariants("outline", "min-h-11")}
          disabled={busy}
          onClick={() => void process(true)}
        >
          Process queued hands
        </button>
        <button
          type="button"
          className={buttonVariants("outline", "min-h-11")}
          disabled={busy}
          onClick={() => void process(false, true)}
        >
          Retry failed batch
        </button>
        {busy && (
          <button
            type="button"
            className={buttonVariants("outline", "min-h-11")}
            onClick={() => {
              controller.current?.abort();
              setStatus("Paused. Completed derivations are saved.");
            }}
          >
            Pause
          </button>
        )}
      </div>
      <p className="text-sm text-muted-foreground" role="status">
        {status}
      </p>
    </section>
  );
}
