"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

const scopes = {
  import: "Delete an import batch",
  hand: "Delete an imported hand",
  session: "Delete a session",
  imported: "Delete all imported hands",
  manual: "Delete all manually recorded hands",
  reset: "Reset all poker data",
} as const;
type Scope = keyof typeof scopes;
type Counts = Record<string, number>;
type Operation = {
  id: string;
  phase: "database" | "storage" | "complete";
  removed_hands: number;
};
type Target = { id: string; label?: string; created_at: string };
type Workspace = {
  counts?: Counts;
  imports?: Target[];
  sessions?: Target[];
  operation?: Operation;
};

async function request<T>(body?: object) {
  const response = await fetch("/api/poker-data", {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.message ?? "Data Management is unavailable.");
  return result as T;
}

function CountList({ counts }: { counts: Counts }) {
  return (
    <dl className="grid gap-2 text-sm sm:grid-cols-2">
      {Object.entries(counts).map(([name, count]) => (
        <div
          key={name}
          className="flex justify-between gap-3 rounded border border-border px-2 py-1"
        >
          <dt>{name}</dt>
          <dd className="tabular-nums">{count.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}

const descriptions: Record<Scope, string> = {
  import:
    "Removes the batch and hands exclusive to it, including their revisions, notes and evidence. Shared hands and their necessary source originals remain.",
  hand: "Removes the hand, revisions, notes and evidence. Import provenance and independent session finances remain.",
  session:
    "Removes the session, money movements and session links. Recorded hands remain in Hand History.",
  imported:
    "Removes imported hands, revisions, notes and evidence. Import records, originals and independent cash accounting remain.",
  manual:
    "Removes recorded and manually reconstructed hands, revisions, notes and evidence. Sessions and their finances remain.",
  reset:
    "Removes all poker data including originals, sessions and money movements, tournaments, saved reports, notes, collections and derived evidence. Your sign-in, profile and browser preferences stay. Old offline drafts may remain on your devices and cannot sync to deleted sessions.",
};

export function PokerDataManagement() {
  const [data, setData] = useState<Workspace>({});
  const [scope, setScope] = useState<Scope>("import");
  const [target, setTarget] = useState("");
  const [preview, setPreview] = useState<Counts | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [operation, setOperation] = useState<Operation | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    void request<Workspace>()
      .then((result) => {
        setData(result);
        setOperation(result.operation ?? null);
      })
      .catch((failure: Error) => setError(failure.message));
  }, []);

  async function process(id?: string) {
    setBusy(true);
    setError("");
    try {
      const jobId =
        id ??
        (
          await request<{ id: string }>({
            action: "start",
            scope,
            target: target || null,
            confirmation,
            impact: preview,
          })
        ).id;
      setPreview(null);
      setConfirmation("");
      for (;;) {
        const result = await request<{ operation: Operation }>({
          action: "step",
          id: jobId,
        });
        setOperation(result.operation);
        if (result.operation.phase === "complete") break;
      }
      setOperation(null);
      setMessage("Cleanup complete.");
      setData(await request<Workspace>());
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Return here to resume cleanup.",
      );
      try {
        const latest = await request<Workspace>();
        setOperation(latest.operation ?? null);
      } catch {
        /* The next page reload can resume the durable operation. */
      }
    } finally {
      setBusy(false);
    }
  }

  const options = scope === "import" ? data.imports : data.sessions;
  const phrase =
    scope === "reset" ? "RESET MY POKER DATA" : "DELETE POKER DATA";

  return (
    <Card
      className="mt-5 max-w-3xl space-y-4 p-5"
      aria-labelledby="manage-records"
    >
      <h2 id="manage-records" className="font-semibold">
        Manage poker records
      </h2>
      {data.counts && <CountList counts={data.counts} />}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {operation && (
        <div className="space-y-2">
          <p role="status" className="text-sm">
            {operation.phase === "storage"
              ? "Removing private files."
              : "Removing poker records."}{" "}
            {operation.removed_hands.toLocaleString()} hands removed. Reports
            and edits are paused while cleanup is in progress.
          </p>
          <button
            className={buttonVariants("outline")}
            disabled={busy}
            onClick={() => void process(operation.id)}
          >
            Resume cleanup
          </button>
        </div>
      )}
      {!operation && (
        <section className="space-y-3 border-t border-border pt-4">
          <h3 className="font-medium">Delete data</h3>
          <p className="text-sm text-muted-foreground">
            Prepare and download a portable backup below before deleting records
            you may need later.
          </p>
          <label className="grid gap-1 text-sm">
            Deletion scope
            <select
              className="min-h-11 rounded border bg-background px-2"
              value={scope}
              disabled={busy}
              onChange={(event) => {
                setScope(event.target.value as Scope);
                setTarget("");
                setPreview(null);
                setConfirmation("");
              }}
            >
              {Object.entries(scopes).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {(scope === "import" || scope === "session") && (
            <label className="grid gap-1 text-sm">
              {scope === "import" ? "Import batch" : "Session"}
              <select
                className="min-h-11 rounded border bg-background px-2"
                value={target}
                disabled={busy}
                onChange={(event) => {
                  setTarget(event.target.value);
                  setPreview(null);
                }}
              >
                <option value="">Choose from recent records</option>
                {options?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label || item.id} · {item.created_at.slice(0, 10)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {scope === "hand" && (
            <label className="grid gap-1 text-sm">
              Imported hand ID from the Hand History URL
              <input
                className="min-h-11 rounded border bg-background px-2"
                autoComplete="off"
                value={target}
                disabled={busy}
                onChange={(event) => {
                  setTarget(event.target.value.trim());
                  setPreview(null);
                }}
              />
            </label>
          )}
          <button
            className={buttonVariants("outline")}
            disabled={busy || !data.counts}
            onClick={async () => {
              setError("");
              setMessage("");
              setBusy(true);
              try {
                const result = await request<{ preview: Counts }>({
                  action: "preview",
                  scope,
                  target: target || null,
                });
                setPreview(result.preview);
              } catch (failure) {
                setError(
                  failure instanceof Error
                    ? failure.message
                    : "Preview unavailable.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            Preview affected records
          </button>
          {preview && (
            <div className="space-y-3 rounded border border-destructive/40 p-3">
              <p className="text-sm">{descriptions[scope]}</p>
              <CountList counts={preview} />
              <label className="grid gap-1 text-sm">
                Type {phrase} to confirm
                <input
                  className="min-h-11 rounded border bg-background px-2"
                  value={confirmation}
                  autoComplete="off"
                  onChange={(event) => setConfirmation(event.target.value)}
                />
              </label>
              <button
                className={buttonVariants("default")}
                disabled={busy || confirmation !== phrase}
                onClick={() => void process()}
              >
                {scope === "reset" ? "Reset my poker data" : "Confirm deletion"}
              </button>
            </div>
          )}
        </section>
      )}
    </Card>
  );
}
