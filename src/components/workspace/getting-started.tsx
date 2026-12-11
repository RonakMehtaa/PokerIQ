"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

const steps = [
  [
    "Start a live session",
    "Set your venue, cash blinds, and buy-in. Use Live Poker to resume an open session.",
    "/live-poker",
  ],
  [
    "Record a completed hand",
    "Choose your position and add remembered actions. Save the hand when you are done.",
    "/live-poker",
  ],
  [
    "Import completed histories",
    "See supported formats and the PokerCraft platform-use conditions before uploading.",
    "/import-data",
  ],
  [
    "Calculate and review",
    "Process pending evidence in Statistics, then open Reports or a replay queue.",
    "/statistics",
  ],
  [
    "Back up account data",
    "Prepare and download a portable archive from Settings.",
    "/settings",
  ],
] as const;
export function GettingStarted({ owner }: { owner: string }) {
  const key = "pokeriq:getting-started:" + owner;
  const [show, setShow] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        setShow(localStorage.getItem(key) !== "dismissed");
      } catch {
        setShow(true);
      }
    });
  }, [key]);
  if (!show) return null;
  return (
    <section
      aria-labelledby="getting-started"
      className="space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="getting-started" className="font-semibold">
          Get started with PokerIQ
        </h2>
        <button
          type="button"
          className="min-h-11 rounded px-2 text-sm text-primary underline"
          onClick={() => {
            try {
              localStorage.setItem(key, "dismissed");
            } catch {
              /* Dismiss for the current view if persistence is unavailable. */
            }
            setShow(false);
          }}
        >
          Dismiss getting started
        </button>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {steps.map(([label, description, path]) => (
          <div className="min-w-0 space-y-1" key={label}>
            <Link
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
              href={path}
            >
              {label}
            </Link>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
