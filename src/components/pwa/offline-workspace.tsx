"use client";
import { useEffect, useRef, useState } from "react";
import { Logger } from "@/components/live/logger";
import { Field, Tap, primary } from "@/components/live/controls";
import { emptyDraft, type LiveDraft } from "@/application/poker/live/model";
import {
  forgetVault,
  persistVault,
  unlockVault,
  visibleOwner,
  type Unlocked,
} from "@/application/poker/offline/vault";
import {
  offlineOwnerKey,
  phaseFor,
  phaseLabel,
  prepareSubmission,
  sendable,
  type Submission,
  type Vault,
  type Working,
} from "@/application/poker/offline/model";

function download(row: Submission) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(row, null, 2)], { type: "application/json" }),
  );
  const save = document.createElement("a");
  save.download = "PokerIQ-offline-hand.json";
  save.href = url;
  save.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function publish(row: Submission, owner: string) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch("/api/live-poker", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      signal: controller.signal,
      body: JSON.stringify({
        action: "save",
        offlineOwner: owner,
        offlineAt: row.occurred,
        offlineGeneration: row.generation,
        session: row.session,
        version: row.version,
        request: row.request,
        hand: row.hand,
        expected: null,
        values: row.draft,
      }),
    });
    if (
      response.ok &&
      response.headers.get("content-type")?.includes("application/json")
    ) {
      const result: unknown = await response.json();
      if (
        result &&
        typeof result === "object" &&
        "count" in result &&
        typeof result.count === "number"
      )
        return null;
    }
    const message =
      response.status === 401 || response.status === 403
        ? "Sign back in to the account that owns this vault."
        : response.status === 404 || response.status === 409
          ? "The original session was closed, removed, or changed, or the account was reset. Export this pending hand for manual recovery."
          : response.status === 400
            ? "The server could not validate this draft. Export it for review."
            : "The server did not confirm the save. Retry with the same submission.";
    return { ...row, phase: phaseFor(response.status), message };
  } catch {
    return {
      ...row,
      phase: "failed" as const,
      message:
        "The connection was interrupted. The same request can be retried safely.",
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export function OfflineWorkspace() {
  const [data, setData] = useState<Vault | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [owner, setOwner] = useState<string | null>(null);
  const [isOnline, setOnline] = useState(false);
  const saving = useRef(false);
  const [detailed, setDetailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Submission | null>(null);
  const [work, setWork] = useState<Working | null>(null);
  const [persistence, setPersistence] = useState<"none" | "writing" | "saved">(
    "none",
  );
  const draftWrite = useRef(0);
  const completedWrite = useRef(0);
  const unlocked = useRef<Unlocked | null>(null);
  const serial = useRef<Promise<unknown>>(Promise.resolve());
  const syncActive = useRef(false);
  const writeFailure = useRef(false);
  const latestWork = useRef<typeof work>(null);

  function lock() {
    unlocked.current = null;
    latestWork.current = null;
    serial.current = Promise.resolve();
    syncActive.current = false;
    writeFailure.current = false;
    completedWrite.current = draftWrite.current;
    setPersistence("none");
    setData(null);
    setEdit(null);
    setWork(null);
    setPassphrase("");
    setBusy(false);
    setNotice("");
  }

  function commit(change: (state: Vault) => Vault) {
    const action = serial.current.then(async () => {
      const current = unlocked.current;
      if (!current || visibleOwner() !== current.row.owner)
        throw new Error(
          "The offline account changed. Unlock the matching account again.",
        );
      const update = await persistVault(current, change(current.value));
      if (unlocked.current !== current || visibleOwner() !== current.row.owner)
        return;
      unlocked.current = update;
      setData(update.value);
    });
    serial.current = action.catch(() => {});
    return action;
  }

  function failure(problem: unknown) {
    setError(
      problem instanceof Error
        ? problem.message
        : "The offline vault is unavailable.",
    );
  }

  async function sync(retry = false) {
    const current = unlocked.current;
    if (
      !current ||
      syncActive.current ||
      !navigator.onLine ||
      visibleOwner() !== current.row.owner
    )
      return;
    syncActive.current = true;
    setBusy(true);
    setError("");
    try {
      await serial.current;
      const candidates = (unlocked.current?.value.queue ?? []).filter(
        (row) =>
          sendable(row, retry) &&
          row.request !== unlocked.current?.value.working?.editing,
      );
      for (const candidate of candidates) {
        if (
          !navigator.onLine ||
          unlocked.current?.row.owner !== current.row.owner ||
          visibleOwner() !== current.row.owner
        )
          break;
        const row = {
          ...candidate,
          phase: "synchronizing" as const,
          attempts: candidate.attempts + 1,
          message: undefined,
        };
        await commit((value) => ({
          ...value,
          queue: value.queue.map((x) => (x.request === row.request ? row : x)),
        }));
        const result = await publish(row, current.row.owner);
        if (
          unlocked.current?.row.owner !== current.row.owner ||
          visibleOwner() !== current.row.owner
        )
          break;
        await commit((value) => ({
          ...value,
          queue: result
            ? value.queue.map((x) => (x.request === row.request ? result : x))
            : value.queue.filter((x) => x.request !== row.request),
          lastSynchronized: result
            ? value.lastSynchronized
            : new Date().toISOString(),
        }));
        if (result?.phase === "authentication" || result?.phase === "failed")
          break;
      }
    } catch (problem) {
      failure(problem);
    } finally {
      syncActive.current = false;
      setBusy(false);
    }
  }

  const syncRef = useRef(sync);
  useEffect(() => {
    syncRef.current = sync;
  });
  useEffect(() => {
    const initial = () => {
      setOwner(visibleOwner());
      setOnline(navigator.onLine);
    };
    queueMicrotask(initial);
    const connected = () => {
      setOnline(true);
      void syncRef.current();
    };
    const disconnected = () => setOnline(false);
    const accountChanged = (event: StorageEvent) => {
      if (event.key === offlineOwnerKey || event.key === null) {
        lock();
        setOwner(visibleOwner());
      }
    };
    addEventListener("online", connected);
    addEventListener("offline", disconnected);
    addEventListener("storage", accountChanged);
    const unfinished = (event: BeforeUnloadEvent) => {
      if (
        completedWrite.current !== draftWrite.current ||
        writeFailure.current
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    addEventListener("beforeunload", unfinished);
    return () => {
      removeEventListener("beforeunload", unfinished);
      removeEventListener("online", connected);
      removeEventListener("offline", disconnected);
      removeEventListener("storage", accountChanged);
    };
  }, []);

  async function unlock() {
    if (!owner) return;
    setBusy(true);
    setError("");
    try {
      const current = await unlockVault(owner, passphrase);
      if (visibleOwner() !== owner)
        throw new Error("The offline account changed while unlocking.");
      unlocked.current = current;
      setData(current.value);
      setPassphrase("");
      await sync();
    } catch (problem) {
      failure(problem);
    } finally {
      setBusy(false);
    }
  }

  function remember(next: Working) {
    latestWork.current = next;
    setWork(next);
    setPersistence("writing");
    const version = ++draftWrite.current;
    void commit((state) => ({ ...state, working: next }))
      .then(() => {
        if (version === draftWrite.current && unlocked.current) {
          completedWrite.current = version;
          writeFailure.current = false;
          setPersistence("saved");
        }
      })
      .catch((problem) => {
        if (version === draftWrite.current && unlocked.current) {
          completedWrite.current = version;
          writeFailure.current = true;
          setPersistence("none");
          failure(problem);
        }
      });
  }
  function change(draft: LiveDraft) {
    if (latestWork.current) remember({ ...latestWork.current, draft });
  }

  function start() {
    setError("");
    const next = data?.working ?? {
      hand: crypto.randomUUID(),
      draft: emptyDraft(),
    };
    setEdit(data?.queue.find((row) => row.request === next.editing) ?? null);
    latestWork.current = next;
    setWork(next);
    setPersistence(data?.working ? "saved" : "none");
  }

  async function save(next: boolean, incomplete: boolean) {
    const entry = latestWork.current;
    if (!entry || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const follow = next
        ? { hand: crypto.randomUUID(), draft: emptyDraft() }
        : null;
      await commit((state) => {
        if (edit) {
          const row = state.queue.find((x) => x.request === edit.request);
          if (!row || row.attempts)
            throw new Error(
              "This hand has already been sent. Export it for manual review.",
            );
          return {
            ...state,
            working: null,
            queue: state.queue.map((x) =>
              x === row
                ? {
                    ...row,
                    draft: {
                      ...entry.draft,
                      coverage: incomplete
                        ? "partial_live_note"
                        : row.draft.coverage,
                    },
                  }
                : x,
            ),
          };
        }
        return {
          ...state,
          working: follow,
          queue: [
            ...state.queue,
            prepareSubmission(
              state,
              entry,
              incomplete,
              crypto.randomUUID(),
              new Date().toISOString(),
            ),
          ],
        };
      });
      writeFailure.current = false;
      latestWork.current = follow;
      setWork(follow);
      setPersistence("none");
      setEdit(null);
      setNotice("Hand saved on this device · pending synchronization.");
      if (navigator.onLine) await sync();
    } catch (problem) {
      failure(problem);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function closeEditor() {
    if (
      writeFailure.current &&
      !window.confirm(
        "The latest draft change could not be written. Close this editor and keep the last stored version?",
      )
    )
      return;
    setWork(null);
    latestWork.current = null;
    setEdit(null);
  }

  async function remove(request: string) {
    if (
      !window.confirm(
        "Remove this pending hand from this device? Export it first if you need to keep a copy.",
      )
    )
      return;
    try {
      await commit((state) => ({
        ...state,
        queue: state.queue.filter((row) => row.request !== request),
      }));
    } catch (problem) {
      failure(problem);
    }
  }

  return (
    <main className="mx-auto min-w-0 max-w-3xl space-y-4 px-[max(1rem,env(safe-area-inset-left))] pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Offline Logger
        </h1>
        <p className="text-sm text-muted-foreground">
          Record completed cash hands using the session settings saved on this
          device.
        </p>
        <p role="status" className="text-sm">
          {isOnline ? "Online" : "Offline"}
          {data ? " · " + data.queue.length + " pending on this device" : ""}
        </p>
      </header>
      {error && (
        <p
          role="alert"
          className="rounded border border-destructive/50 p-2 text-sm"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded border border-border p-2 text-sm">
          {notice}
        </p>
      )}
      {!data ? (
        owner ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void unlock();
            }}
          >
            <Field
              label="Offline passphrase"
              type="password"
              required
              value={passphrase}
              maxLength={128}
              onChange={(e) => setPassphrase(e.target.value)}
            />
            <Tap type="submit" className={primary} disabled={busy}>
              {busy ? "Unlocking…" : "Unlock offline logger"}
            </Tap>
            <p className="text-xs text-muted-foreground">
              Unlocking gives access to this browser’s encrypted drafts. Server
              sign-in is checked separately when you sync.
            </p>
          </form>
        ) : (
          <p className="text-sm">
            Open Live Poker while signed in and prepare an active cash session
            for offline logging.
          </p>
        )
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {!work && (
              <Tap className={primary} disabled={busy} onClick={start}>
                {data.working ? "Resume offline draft" : "New offline hand"}
              </Tap>
            )}
            {!work && data.working && (
              <Tap
                disabled={busy}
                onClick={async () => {
                  if (
                    !window.confirm(
                      "Clear this working draft? Already queued submissions keep their last saved versions.",
                    )
                  )
                    return;
                  try {
                    await commit((state) => ({ ...state, working: null }));
                  } catch (problem) {
                    failure(problem);
                  }
                }}
              >
                Clear working draft
              </Tap>
            )}
            <Tap
              disabled={busy}
              onClick={async () => {
                await serial.current;
                if (
                  !writeFailure.current ||
                  window.confirm(
                    "Lock and keep the last stored draft? The latest change could not be saved.",
                  )
                )
                  lock();
              }}
            >
              Lock offline logger
            </Tap>
            {!work && (
              <Tap
                disabled={
                  busy ||
                  !isOnline ||
                  !data.queue.some((row) => sendable(row, true))
                }
                onClick={() => void sync(true)}
              >
                Sync pending hands
              </Tap>
            )}
          </div>
          {work && persistence !== "none" && (
            <p role="status" className="text-xs text-muted-foreground">
              {persistence === "writing"
                ? "Writing offline draft…"
                : "Offline draft saved on this device"}
            </p>
          )}
          {work && (
            <fieldset disabled={busy} className="min-w-0">
              <Logger
                key={work.hand}
                draft={work.draft}
                change={change}
                defaults={edit?.defaults ?? data.session.defaults}
                mode="cash"
                recent={[]}
                recentStacks={[]}
                busy={busy}
                save={(next, incomplete) => void save(next, incomplete)}
                editing={Boolean(edit)}
                cancel={closeEditor}
                offline
                initialDetail={detailed}
                onModeChange={setDetailed}
              />
            </fieldset>
          )}
          {!work && (
            <section className="space-y-2">
              <h2 className="font-semibold">Synchronization queue</h2>
              {data.lastSynchronized && (
                <p className="text-xs text-muted-foreground">
                  Last server-confirmed save{" "}
                  {new Date(data.lastSynchronized).toLocaleString()}
                </p>
              )}
              {!data.queue.length && (
                <p className="text-sm text-muted-foreground">
                  No hands awaiting synchronization.
                </p>
              )}
              {data.queue.map((row, index) => (
                <article
                  key={row.request}
                  className="space-y-2 rounded-lg border border-border bg-card p-3"
                >
                  <p className="text-sm font-semibold">
                    Saved hand {index + 1} · {phaseLabel[row.phase]}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(row.occurred).toLocaleString()} ·{" "}
                    {row.draft.actions.length} recorded actions
                  </p>
                  {row.message && <p className="text-sm">{row.message}</p>}
                  <div className="flex flex-wrap gap-2">
                    {row.attempts === 0 && !data.working && (
                      <Tap
                        disabled={busy}
                        onClick={() => {
                          setEdit(row);
                          remember({
                            hand: row.hand,
                            draft: row.draft,
                            editing: row.request,
                          });
                        }}
                      >
                        Edit queued hand
                      </Tap>
                    )}
                    <Tap onClick={() => download(row)}>
                      Export hand for recovery
                    </Tap>
                    <Tap
                      disabled={busy}
                      onClick={() => void remove(row.request)}
                    >
                      Remove pending hand
                    </Tap>
                  </div>
                </article>
              ))}
              {!data.working && !data.queue.length && (
                <Tap
                  disabled={busy}
                  onClick={async () => {
                    const current = unlocked.current;
                    if (
                      !current ||
                      !window.confirm(
                        "Forget this offline setup? You can prepare a new session while signed in.",
                      )
                    )
                      return;
                    try {
                      await forgetVault(current);
                      lock();
                      setNotice("Offline setup removed from this device.");
                    } catch (problem) {
                      failure(problem);
                    }
                  }}
                >
                  Forget offline setup
                </Tap>
              )}
            </section>
          )}
        </>
      )}
      <a
        href="/live-poker"
        className="inline-flex min-h-11 items-center text-sm text-primary underline"
      >
        Return to Live Poker online
      </a>
    </main>
  );
}
