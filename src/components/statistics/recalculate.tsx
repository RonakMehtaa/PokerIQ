"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";

export function Recalculate({ advanced = false }: { advanced?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  async function run() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        advanced ? "/api/statistics?version=advanced" : "/api/statistics",
        { method: "POST" },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message ?? "Recalculation was interrupted.");
      setMessage(
        `${data.saved} revisions calculated${data.failed ? ` · ${data.failed} failed and can be retried` : ""}.`,
      );
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry recalculation.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        className={buttonVariants("default", "min-h-11 disabled:opacity-60")}
        onClick={() => void run()}
      >
        {busy
          ? "Calculating…"
          : advanced
            ? "Calculate advanced batch"
            : "Calculate next batch"}
      </button>
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
