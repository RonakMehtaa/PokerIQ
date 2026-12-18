"use client";

import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { inputClass } from "@/components/study/shared";
import type { Config } from "@/application/poker/analysis/model";

export function SaveTemplate({ config }: { config: Config }) {
  const [name, setName] = useState(config.name);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <details className="rounded-lg border border-border bg-card p-2.5">
      <summary className="cursor-pointer text-sm font-medium">
        Save report
      </summary>
      <form
        className="flex flex-wrap items-end gap-2 pt-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMessage("");
          try {
            const response = await fetch("/api/analysis", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "save",
                config: { ...config, name },
              }),
            });
            const value = await response.json();
            if (!response.ok) throw new Error(value.message);
            setMessage("Saved to the report library.");
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "Unable to save this report.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="grid gap-1 text-xs">
          Report name
          <input
            className={inputClass}
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button
          className={buttonVariants("outline", "min-h-9")}
          disabled={busy}
          type="submit"
        >
          {busy ? "Saving…" : "Save configuration"}
        </button>
        <p role="status" className="text-xs">
          {message}
        </p>
      </form>
    </details>
  );
}
