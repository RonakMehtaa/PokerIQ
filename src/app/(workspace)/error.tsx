"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return (
    <section className="mx-auto max-w-xl space-y-3 rounded-lg border border-border bg-card p-4">
      <h1 className="text-xl font-semibold">This workspace could not load</h1>
      <p role="alert" className="text-sm text-muted-foreground">
        Retry the request when your connection is available. Saved hands and
        local drafts remain available through their usual views.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonVariants("default", "min-h-11")}
          onClick={reset}
        >
          Try again
        </button>
        <Link href="/" className={buttonVariants("outline", "min-h-11")}>
          Overview
        </Link>
      </div>
    </section>
  );
}
