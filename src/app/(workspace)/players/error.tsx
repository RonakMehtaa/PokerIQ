"use client";
import { buttonVariants } from "@/components/ui/button";
export default function StudyError({ reset }: { reset: () => void }) {
  return (
    <section className="space-y-3">
      <h1 className="text-xl font-semibold">Study report unavailable</h1>
      <p className="text-sm text-muted-foreground">
        The report could not be loaded. Retry to refresh the selected sample.
      </p>
      <button className={buttonVariants("outline")} onClick={reset}>
        Retry report
      </button>
    </section>
  );
}
