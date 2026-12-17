"use client";
import Link from "next/link";
import { savedTopic } from "@/application/poker/diagnostics/opportunities";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { inputClass } from "@/components/study/shared";
import { buttonVariants } from "@/components/ui/button";
import {
  diagnosticUrl,
  validateDiagnostic,
  type DiagnosticConfig,
  type Study,
  type StudyReview,
  type Collection,
} from "@/application/poker/diagnostics/model";
import { metrics, type Metric } from "@/application/poker/analysis/model";

const button = buttonVariants("outline", "min-h-9 px-2");
export async function diagnosticRequest(
  fields: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const response = await fetch("/api/diagnostics", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
    signal,
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.message ?? "The study request could not be completed.",
    );
  return result;
}
export function ReviewEditor({
  review,
  collections,
  save,
  busy,
}: {
  review: StudyReview;
  collections: Collection[];
  save: (fields: Record<string, unknown>) => void;
  busy: boolean;
}) {
  const [notes, setNotes] = useState(review.notes);
  const [collection, setCollection] = useState(review.collection_id ?? "");
  const update = (status: StudyReview["status"]) =>
    save({
      action: "review",
      id: review.id,
      notes,
      collection: collection || null,
      status,
    });
  return (
    <div className="space-y-2">
      <label className="grid gap-1 text-xs">
        Personal study notes
        <textarea
          className={inputClass + " min-h-20 p-2"}
          value={notes}
          maxLength={4000}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      <label className="grid gap-1 text-xs">
        Study collection
        <select
          className={inputClass}
          aria-label="Study collection"
          value={collection}
          onChange={(e) => setCollection(e.target.value)}
        >
          <option value="">None</option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() => update(review.status)}
        >
          Save notes
        </button>
        {review.status === "open" ? (
          <>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => update("reviewed")}
            >
              Mark observation reviewed
            </button>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => update("dismissed")}
            >
              Dismiss observation
            </button>
          </>
        ) : (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => update("open")}
          >
            Reopen observation
          </button>
        )}
      </div>
    </div>
  );
}
export function StudyLibrary({ study }: { study: Study }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Collection | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<StudyReview["status"] | "all">("all");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function write(payload: Record<string, unknown>, label: string) {
    setBusy(true);
    setMessage("");
    try {
      await diagnosticRequest(payload);
      if (payload.action === "collection") {
        setEdit(null);
        setName("");
        setCategory("");
        setNotes("");
      }
      setMessage(label);
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "The collection could not be updated.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3">
      <summary className="cursor-pointer text-sm font-semibold">
        Study collections and saved observations
      </summary>
      <div className="grid gap-3 lg:grid-cols-2">
        <section className="min-w-0 space-y-2" aria-label="Study collections">
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void write(
                { action: "collection", id: edit?.id, name, category, notes },
                "Collection saved.",
              );
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-xs">
                Collection name
                <input
                  required
                  className={inputClass}
                  maxLength={90}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="grid gap-1 text-xs">
                Category label
                <input
                  className={inputClass}
                  maxLength={60}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </label>
            </div>
            <label className="grid gap-1 text-xs">
              Collection notes
              <textarea
                className={inputClass + " p-2"}
                maxLength={4000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <button type="submit" className={button} disabled={busy}>
              {edit ? "Save collection" : "Create study collection"}
            </button>
          </form>
          {study.collections.map((c) => (
            <details
              key={c.id}
              className="space-y-2 rounded border border-border p-2"
            >
              <summary className="cursor-pointer break-words text-sm">
                {c.name}
                {c.category ? " · " + c.category : ""}
              </summary>
              {c.notes && (
                <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
                  {c.notes}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() => {
                    setEdit(c);
                    setName(c.name);
                    setCategory(c.category);
                    setNotes(c.notes);
                  }}
                >
                  Edit collection
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Delete this collection and its hand links?",
                      )
                    )
                      void write(
                        { action: "delete_collection", id: c.id },
                        "Collection deleted.",
                      );
                  }}
                >
                  Delete collection
                </button>
              </div>
              <ul className="space-y-1">
                {study.attachments
                  .filter((a) => a.collection_id === c.id)
                  .map((a) => (
                    <li
                      className="flex flex-wrap items-center gap-2 text-xs"
                      key={a.id}
                    >
                      <Link
                        className="text-primary underline"
                        href={"/hand-replayer?hand=" + a.hand_id}
                      >
                        {a.native ?? a.hand_id.slice(0, 8)}
                      </Link>
                      <button
                        type="button"
                        className={button}
                        disabled={busy}
                        onClick={() =>
                          void write(
                            { action: "detach", id: a.id },
                            "Hand removed from collection.",
                          )
                        }
                      >
                        Remove link
                      </button>
                    </li>
                  ))}
              </ul>
            </details>
          ))}
        </section>
        <section className="min-w-0 space-y-2" aria-label="Saved observations">
          <label className="grid gap-1 text-xs">
            Saved review status
            <select
              className={inputClass}
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
            >
              <option value="all">All statuses</option>
              <option value="open">Open</option>
              <option value="reviewed">Reviewed</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </label>
          {study.reviews
            .filter(
              (r) =>
                !savedTopic(r.configuration) &&
                (status === "all" || r.status === status),
            )
            .map((r) => {
              let url: string | undefined;
              try {
                url = diagnosticUrl(
                  validateDiagnostic(r.configuration),
                  r.metric,
                  r.id,
                );
              } catch {
                url = undefined;
              }
              return (
                <article
                  key={r.id}
                  className="space-y-1 rounded border border-border p-2 text-xs"
                >
                  {url ? (
                    <Link
                      href={url}
                      className="font-semibold text-primary underline"
                    >
                      {metrics[r.metric]?.title ?? r.metric}
                    </Link>
                  ) : (
                    <span className="font-medium">
                      {r.metric} · older configuration
                    </span>
                  )}
                  <p>
                    {r.status} · {r.updated_at.slice(0, 10)}
                  </p>
                  {r.notes && (
                    <p className="break-words text-muted-foreground">
                      {r.notes}
                    </p>
                  )}
                </article>
              );
            })}
          {!study.reviews.length && (
            <p className="text-xs text-muted-foreground">
              No saved observations.
            </p>
          )}
        </section>
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </details>
  );
}

export function StudyActions({
  config,
  metric,
  fingerprint,
  study,
  review,
}: {
  config: DiagnosticConfig;
  metric: Metric;
  fingerprint: string;
  study: Study;
  review?: StudyReview;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [name, setName] = useState(metrics[metric].title + " study");
  async function write(fields: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const result = await diagnosticRequest({
        ...fields,
        config,
        metric,
        fingerprint,
      });
      if (fields.action === "save") {
        router.replace(diagnosticUrl(config, metric, result.id), {
          scroll: false,
        });
        setMessage("Observation saved.");
      } else if (fields.action === "report") {
        setMessage("Report configuration saved in Advanced Analysis.");
      } else setMessage("Study notes and review state saved.");
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "The observation could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="space-y-2 rounded-lg border border-border bg-card p-3"
      aria-label="Review this observation"
    >
      <h3 className="text-sm font-semibold">Study notes and review state</h3>
      {review?.basis_fingerprint &&
        review.basis_fingerprint !== fingerprint && (
          <p className="text-xs font-medium text-muted-foreground">
            The current evidence differs from the saved review context. Changes
            can reflect a revision, coverage update, or additional hands. Your
            notes remain attached.
          </p>
        )}
      {review ? (
        <ReviewEditor
          key={review.id}
          review={review}
          collections={study.collections}
          busy={busy}
          save={(fields) => void write(fields)}
        />
      ) : (
        <button
          className={button}
          type="button"
          disabled={busy}
          onClick={() => void write({ action: "save" })}
        >
          Save observation
        </button>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void write({ action: "report", name });
        }}
      >
        <label className="grid min-w-0 flex-1 gap-1 text-xs">
          Report configuration name
          <input
            className={inputClass}
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button type="submit" className={button} disabled={busy}>
          Save report configuration
        </button>
      </form>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
