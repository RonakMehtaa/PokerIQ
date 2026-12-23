"use client";

import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import type { demoEvidence } from "@/application/poker/hand-review/demo";

type Result = {
  model: string;
  lesson: string;
  evidence: ReturnType<typeof demoEvidence>;
};

export function SyntheticDemo() {
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  async function run() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/hand-review/demo", {
        method: "POST",
        headers: { "x-pokeriq-demo-consent": "synthetic-only" },
      });
      const data = await response.json();
      if (!response.ok) setError(data.error);
      else setResult(data);
    } catch {
      setError(
        "Gemini is unavailable. Private hand review and chat are available.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <details className="rounded-xl border border-border bg-card p-4 text-sm">
      <summary className="min-h-9 cursor-pointer py-1 font-semibold">
        Optional Gemini demo · Synthetic hand
      </summary>
      <div className="space-y-3">
        <p className="text-muted-foreground">
          Google receives a built-in synthetic river example and its verified
          math. Your hand, chat, and account details stay in PokerIQ. Google may
          retain, review, and use unpaid API content to improve its products.{" "}
          <a
            className="text-primary underline"
            href="https://aistudio.google.com/docs/terms#data-use-unpaid"
            target="_blank"
            rel="noreferrer"
          >
            Google API terms
          </a>
        </p>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          I consent to sending the synthetic example to Google.
        </label>
        <button
          className={buttonVariants("outline", "min-h-11 disabled:opacity-60")}
          onClick={run}
          disabled={!consent || pending || Boolean(result)}
        >
          {pending ? "Requesting demo…" : "Run synthetic demo"}
        </button>
        {error && <p role="status">{error}</p>}
        {result && (
          <div role="status" className="space-y-1">
            <p className="text-muted-foreground">
              {result.model} · Synthetic river example
            </p>
            <p>
              Verified: {result.evidence.pot} chips in the pot,{" "}
              {result.evidence.call} to call, {result.evidence.required}{" "}
              required.{" "}
              {result.evidence.equityCases
                .map(
                  (item) =>
                    item.share + " assumed share → " + item.ev + " chips EV",
                )
                .join(" · ")}
              .
            </p>
            <p>{result.lesson}</p>
          </div>
        )}
      </div>
    </details>
  );
}
