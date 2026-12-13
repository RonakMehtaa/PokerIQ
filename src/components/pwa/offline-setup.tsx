"use client";
import { useState } from "react";
import { Field, Tap, primary } from "@/components/live/controls";
import {
  bindOwner,
  createVault,
  envelope,
  persistVault,
  unlockVault,
  visibleOwner,
} from "@/application/poker/offline/vault";
import { sessionSnapshot } from "@/application/poker/offline/model";
import type { LiveSession } from "@/application/poker/live/model";

export function OfflineSetup({
  owner,
  session,
}: {
  owner: string;
  session: LiveSession;
}) {
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  async function prepare() {
    setBusy(true);
    setNotice("");
    setFailed(false);
    try {
      if (!navigator.serviceWorker?.controller)
        throw new Error(
          "The offline shell is still being installed. Stay connected, reload Live Poker, and try again.",
        );
      const prior = await envelope(owner);
      const response = await fetch("/api/live-poker?offline=1", {
        cache: "no-store",
      });
      if (!response.ok)
        throw new Error(
          "Sign in to prepare the current account for offline logging.",
        );
      const { generation } = (await response.json()) as {
        generation: string | null;
      };
      const snapshot = { ...sessionSnapshot(session), generation };
      if (prior) {
        const open = await unlockVault(owner, passphrase);
        if (
          open.value.working &&
          (open.value.session.id !== session.id ||
            (open.value.session.generation ?? null) !== generation)
        )
          throw new Error(
            "Finish or clear the working draft in the offline logger before switching its session.",
          );
        if (
          open.value.working &&
          open.value.session.version !== session.version
        )
          throw new Error(
            "Finish or export the working draft before replacing its original session settings.",
          );
        await persistVault(open, { ...open.value, session: snapshot });
      } else
        await createVault(owner, passphrase, {
          schema: 1,
          session: snapshot,
          working: null,
          queue: [],
          lastSynchronized: null,
        });
      bindOwner(owner);
      if (visibleOwner() !== owner)
        throw new Error("The browser blocked offline account storage.");
      setPassphrase("");
      setNotice("This cash session is ready in the offline logger.");
    } catch (error) {
      setFailed(true);
      setNotice(
        error instanceof Error
          ? error.message
          : "Offline logging could not be prepared.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="space-y-2 rounded-lg border border-border bg-card p-3">
      <summary className="cursor-pointer py-2 text-sm font-semibold">
        Offline logging
      </summary>
      <p className="text-sm text-muted-foreground">
        Prepare this cash session before going offline. A separate passphrase
        unlocks drafts on this device.
      </p>
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          void prepare();
        }}
      >
        <Field
          label="Offline passphrase"
          type="password"
          minLength={10}
          maxLength={128}
          required
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Tap type="submit" className={primary} disabled={busy}>
            {busy ? "Preparing…" : "Prepare offline logger"}
          </Tap>
          <a
            className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm text-primary"
            href="/offline-logger"
          >
            Open offline logger
          </a>
        </div>
      </form>
      {notice && (
        <p role={failed ? "alert" : "status"} className="text-sm">
          {notice}
        </p>
      )}
    </details>
  );
}
