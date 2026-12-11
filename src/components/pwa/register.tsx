"use client";
import { useEffect, useState } from "react";

export function RegisterWorker() {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (
      !("serviceWorker" in navigator) ||
      process.env.NODE_ENV !== "production"
    )
      return;
    let active = true;
    let watched: ServiceWorkerRegistration | undefined;
    let installing: ServiceWorker | null = null;
    const state = () => {
      if (active && navigator.serviceWorker.controller && watched?.waiting)
        setWaiting(true);
    };
    const update = () => {
      installing?.removeEventListener("statechange", state);
      installing = watched?.installing ?? null;
      installing?.addEventListener("statechange", state);
      state();
    };
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        if (!active) return;
        watched = reg;
        reg.addEventListener("updatefound", update);
        update();
      })
      .catch(() => {
        /* The online workspace remains available. */
      });
    return () => {
      active = false;
      watched?.removeEventListener("updatefound", update);
      installing?.removeEventListener("statechange", state);
    };
  }, []);
  return waiting ? (
    <div
      role="status"
      className="border-b border-border bg-card px-4 py-2 text-xs"
    >
      A PokerIQ update is ready. Finish your draft and close open PokerIQ tabs
      to apply it.
    </div>
  ) : null;
}
